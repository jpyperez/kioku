import { type Ctx, KiokuDb, observe } from '@kioku/data'
import { useEffect, useRef, useState } from 'react'

/** Único ponto do app que cria o banco; o resto da UI usa só a API de `@kioku/data`. */
export let ctx: Ctx = { db: new KiokuDb('kioku'), now: () => Date.now() }

/** Troca o ctx. Só os testes usam. */
export function setCtxForTests(c: Ctx): void {
  ctx = c
}

/**
 * Assina `query` reativamente. Devolve `undefined` até a primeira leitura. Reassina quando a aba
 * volta a ficar visível, para recalcular o que depende do relógio (virada do dia). A query é lida
 * por ref: se ela depende de props (ex.: id da rota), dê `key` ao componente para reassinar.
 */
export function useLiveData<T>(query: (ctx: Ctx) => Promise<T>): T | undefined {
  const [data, setData] = useState<T | undefined>(undefined)
  const [tick, setTick] = useState(0)
  const queryRef = useRef(query)
  queryRef.current = query

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setTick((n) => n + 1)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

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
