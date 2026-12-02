import type { Observable } from 'dexie'
import { describe, expect, it } from 'vitest'
import { createDeck } from './decks'
import { createNote } from './notes'
import { observeDeckCounts, observeDecks, observeTodaySummary } from './observe'
import { saveSettings } from './settings'
import { createTestCtx } from './test-utils'

/** Assina e devolve `next(n)`: aguarda a n-ésima emissão (timeout de 2 s). */
function collect<T>(obs: Observable<T>) {
  const values: T[] = []
  const waiters: Array<() => void> = []
  const sub = obs.subscribe({
    next: (v) => {
      values.push(v)
      for (const w of waiters.splice(0)) w()
    },
  })
  const until = (n: number) =>
    new Promise<T[]>((resolve, reject) => {
      const check = () => {
        if (values.length >= n) {
          clearTimeout(timer)
          resolve(values)
        } else waiters.push(check)
      }
      const timer = setTimeout(() => reject(new Error('timeout aguardando emissão')), 2000)
      check()
    })
  return { until, unsubscribe: () => sub.unsubscribe() }
}

describe('observação com liveQuery', () => {
  it('observeDeckCounts emite o valor inicial e um novo após createNote', async () => {
    const ctx = createTestCtx()
    await saveSettings(ctx, { timezone: 'UTC', dayRolloverHour: 4 })
    const deck = await createDeck(ctx, 'A')
    const c = collect(observeDeckCounts(ctx))
    try {
      const first = await c.until(1)
      expect(first[0]).toEqual([
        {
          deckId: deck.id,
          name: 'A',
          due: 0,
          newCards: 0,
          total: 0,
          learning: 0,
          learned: 0,
          nextDue: null,
        },
      ])
      await createNote(ctx, { deckId: deck.id, type: 'basico', front: 'f', back: 'v', tags: [] })
      const all = await c.until(2)
      expect(all.at(-1)).toEqual([
        {
          deckId: deck.id,
          name: 'A',
          due: 0,
          newCards: 1,
          total: 1,
          learning: 0,
          learned: 0,
          nextDue: null,
        },
      ])
    } finally {
      c.unsubscribe()
    }
  })

  it('observeDecks e observeTodaySummary emitem o valor inicial', async () => {
    const ctx = createTestCtx()
    await createDeck(ctx, 'A')
    const d = collect(observeDecks(ctx))
    const t = collect(observeTodaySummary(ctx))
    try {
      expect((await d.until(1))[0]?.map((x) => x.name)).toEqual(['A'])
      expect((await t.until(1))[0]?.dueTotal).toBe(0)
    } finally {
      d.unsubscribe()
      t.unsubscribe()
    }
  })
})
