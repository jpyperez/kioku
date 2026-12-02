import { type Ctx, KiokuDb, observe } from '@kioku/data'
import { useEffect, useRef, useState } from 'react'

/** Único ponto do app que cria o banco; o resto da UI usa só a API de `@kioku/data`. */
export let ctx: Ctx = { db: new KiokuDb('kioku'), now: () => Date.now() }

/** Troca o ctx. Só os testes usam. */
export function setCtxForTests(c: Ctx): void {
  ctx = c
}

const REFRESH_EVENT = 'kioku:refresh-live'

/** Pede a todas as telas que releiam seus dados (puxar para atualizar). */
export function refreshLiveData(): void {
  window.dispatchEvent(new Event(REFRESH_EVENT))
}

/**
 * Assina `query` reativamente. Devolve `undefined` até a primeira leitura. Reassina quando a aba
 * volta a ficar visível, para recalcular o que depende do relógio (virada do dia). A query é lida
 * por ref: se ela depende de props (ex.: id da rota), dê `key` ao componente para reassinar.
 * `refreshMs` reassina também de tempos em tempos: para telas que mostram o que vence "agora",
 * que muda com o relógio sem nenhuma escrita no banco.
 */
export function useLiveData<T>(
  query: (ctx: Ctx) => Promise<T>,
  opts: { refreshMs?: number } = {},
): T | undefined {
  const [data, setData] = useState<T | undefined>(undefined)
  const [tick, setTick] = useState(0)
  const refreshMs = opts.refreshMs
  const queryRef = useRef(query)
  queryRef.current = query

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setTick((n) => n + 1)
    }
    const onRefresh = () => setTick((n) => n + 1)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener(REFRESH_EVENT, onRefresh)
    const timer = refreshMs ? setInterval(onRefresh, refreshMs) : undefined
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener(REFRESH_EVENT, onRefresh)
      if (timer) clearInterval(timer)
    }
  }, [refreshMs])

  // biome-ignore lint/correctness/useExhaustiveDependencies: `tick` força a reassinatura
  useEffect(() => {
    const sub = observe(ctx, (c) => queryRef.current(c)).subscribe({
      next: setData,
      error: (e) => console.error('useLiveData', e),
    })
    return () => sub.unsubscribe()
  }, [tick])

  return data
}
