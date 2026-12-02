import { defaultFsrs6Params, type FsrsItem, validateFsrs6Params } from '@kioku/core'

type Binding = typeof import('@open-spaced-repetition/binding')

// Importado só quando o cron roda: se o binário nativo não carregar, só a otimização falha,
// nunca a API inteira na importação.
const loadBinding = (): Promise<Binding> => import('@open-spaced-repetition/binding')

export interface OptimizeResult {
  params: number[]
  lossBefore: number
  lossAfter: number
}

/** Calcula pesos novos e o erro (log-loss) com os pesos atuais e com os novos, no mesmo conjunto. */
export type OptimizeFn = (
  items: FsrsItem[],
  currentParams: number[] | null,
) => Promise<OptimizeResult>

const HOLDOUT_EVERY = 5

const toBinding = (b: Binding, items: FsrsItem[]) =>
  items.map(
    (it) => new b.FSRSBindingItem(it.map((s) => new b.FSRSBindingReview(s.rating, s.deltaT))),
  )

/**
 * Os itens de um cartão são prefixos consecutivos de tamanhos 2..n: o item de tamanho 2 abre um
 * cartão. Todo 5º cartão fica de fora do treino e mede o erro dos dois conjuntos de pesos, para a
 * comparação não ser dentro da amostra de treino.
 */
function splitByCard(items: FsrsItem[]): { train: FsrsItem[]; holdout: FsrsItem[] } {
  const train: FsrsItem[] = []
  const holdout: FsrsItem[] = []
  let card = -1
  for (const it of items) {
    if (it.length === 2) card++
    ;(card % HOLDOUT_EVERY === HOLDOUT_EVERY - 1 ? holdout : train).push(it)
  }
  return holdout.length > 0 ? { train, holdout } : { train: items, holdout: items }
}

const logLoss = (b: Binding, params: number[], items: FsrsItem[]): number =>
  new b.FSRSBinding(params).evaluate(toBinding(b, items)).logLoss

export const bindingOptimize: OptimizeFn = async (items, currentParams) => {
  const b = await loadBinding()
  const { train, holdout } = splitByCard(items)
  const params = await b.computeParameters(toBinding(b, train), {
    modelVersion: 'FSRS-6',
    enableShortTerm: true,
  })
  if (!validateFsrs6Params(params)) throw new Error('otimizador devolveu pesos inválidos')
  const lossBefore = logLoss(b, currentParams ?? defaultFsrs6Params(), holdout)
  const lossAfter = logLoss(b, params, holdout)
  if (!Number.isFinite(lossBefore) || !Number.isFinite(lossAfter)) {
    throw new Error('otimizador devolveu perda não finita')
  }
  return { params, lossBefore, lossAfter }
}
