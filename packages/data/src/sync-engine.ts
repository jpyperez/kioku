import type { SyncRequest, SyncResponse } from '@kioku/core'
import { rebuildCardState } from './cards'
import type { Ctx } from './ctx'
import { ackOutbox, enqueueAll, listOutbox } from './outbox'
import { applyPull, clearRejected, collectPush, getSyncState, quarantineOutboxRow } from './sync'
import { SyncError } from './sync-error'

export type { SyncErrorCode } from './sync-error'
export { SyncError } from './sync-error'

export interface SyncTransport {
  me(): Promise<{ accountId: string }>
  sync(req: SyncRequest): Promise<SyncResponse>
}

const DEFAULT_BATCH_SIZE = 500

const running = new WeakMap<Ctx, Promise<{ pushed: number; pulled: number }>>()

/**
 * Um ciclo de sincronização: vincula a conta (adotando o banco local na primeira vez), empurra a
 * fila em lotes e puxa as mudanças do servidor até esgotar.
 *
 * **Single-flight por `Ctx`:** se já há um `syncOnce` em andamento nesta `ctx`, a nova chamada não
 * inicia outro ciclo; devolve a mesma promessa (o mesmo resultado). Ciclos sobrepostos poderiam
 * reaproveitar o contador `n` da fila depois de esvaziada e confundir o `ackOutbox`. A exclusão
 * entre abas fica a cargo da camada web.
 *
 * **Fila:** o laço só empurra o backlog existente ao começar (linhas com `n` até o maior `n` de
 * então). Uma linha recapturada durante o voo ganha `n` maior, fica na fila e sobe no próximo
 * `syncOnce`. Um lote só de órfãos não esvazia `sent`, por isso o critério de parada olha a fila,
 * não `sent`.
 *
 * **Registro recusado (400 → `rejected`):** o lote é dividido ao meio, como no 413, até isolar o
 * registro; recusado sozinho, ele sai da fila para `meta.rejected` (fica na tabela, não se perde)
 * e o ciclo segue com os demais no tamanho de lote de antes. Um 400 sem nada a empurrar (só pull)
 * é erro do servidor (`server`).
 *
 * **`cardState`:** as páginas do pull são aplicadas sem reconstruir; a reconstrução roda uma vez,
 * no fim do ciclo (também se ele falhar no meio), se alguma página mudou registros.
 */
export function syncOnce(
  ctx: Ctx,
  transport: SyncTransport,
  opts: { batchSize?: number } = {},
): Promise<{ pushed: number; pulled: number }> {
  const current = running.get(ctx)
  if (current) return current
  const p = run(ctx, transport, opts.batchSize ?? DEFAULT_BATCH_SIZE).finally(() => {
    running.delete(ctx)
  })
  running.set(ctx, p)
  return p
}

async function run(
  ctx: Ctx,
  transport: SyncTransport,
  batchSize: number,
): Promise<{ pushed: number; pulled: number }> {
  const { accountId: me } = await transport.me()
  const { accountId: linked } = await getSyncState(ctx)
  if (linked === null) {
    // Primeiro enfileira, depois vincula: se parar no meio, a adoção se repete sem prejuízo.
    await enqueueAll(ctx)
    await ctx.db.meta.put({ key: 'accountId', value: me })
  } else if (linked !== me) {
    throw new SyncError('account_mismatch')
  }

  const backlogEnd = (await ctx.db.outbox.orderBy('n').last())?.n ?? 0
  let pushed = 0
  let pulled = 0
  let hasMore = false
  let limit = batchSize
  // Tamanho do lote antes de começar a dividir por causa de um 400; volta a valer após o isolamento.
  let beforeReject: number | null = null
  try {
    do {
      const { changes, sent } = await collectPush(ctx, limit)
      const { cursor } = await getSyncState(ctx)
      let res: SyncResponse
      try {
        res = await transport.sync({ accountId: me, cursor, changes })
      } catch (e) {
        if (!(e instanceof SyncError)) throw e
        if (e.code === 'too_large') {
          // Corpo grande demais: nada foi aplicado nem confirmado; repete o ciclo com metade do
          // lote, que vale até o fim deste `syncOnce`. Um registro sozinho que não cabe não tem saída.
          if (limit <= 1) throw new SyncError('server', 'registro maior que o limite do servidor')
          limit = Math.max(1, Math.floor(limit / 2))
          hasMore = true
          continue
        }
        if (e.code === 'rejected') {
          const [only] = sent
          if (sent.length === 0) throw new SyncError('server', 'pedido sem push recusado')
          if (sent.length === 1 && only) {
            await quarantineOutboxRow(ctx, only)
            limit = beforeReject ?? limit
            beforeReject = null
          } else {
            beforeReject ??= limit
            limit = Math.max(1, Math.floor(sent.length / 2))
          }
          hasMore = true
          continue
        }
        throw e
      }
      if (res.accountId !== me) throw new SyncError('account_mismatch')
      // Um servidor que diz "tem mais" sem avançar o cursor nos prenderia aqui para sempre.
      if (res.hasMore && res.nextCursor <= cursor) {
        throw new SyncError('server', 'cursor sem avanço com hasMore')
      }
      pulled += (await applyPull(ctx, res, { rebuild: false })).changed
      await ackOutbox(ctx, sent)
      await clearRejected(ctx, sent)
      pushed += sent.length
      hasMore = res.hasMore
    } while (
      hasMore ||
      ((await listOutbox(ctx, 1))[0]?.n ?? Number.POSITIVE_INFINITY) <= backlogEnd
    )
  } finally {
    if (pulled > 0) await rebuildCardState(ctx)
  }

  await ctx.db.meta.put({ key: 'lastSyncAt', value: ctx.now() })
  return { pushed, pulled }
}
