import type { Deck } from '@kioku/core'
import { liveQuery, type Observable } from 'dexie'
import type { Ctx } from './ctx'
import { listDecks } from './decks'
import { type DeckCounts, getDeckCounts, getTodaySummary, type TodaySummary } from './summary'

/** Reexecuta `query` sempre que as tabelas Dexie lidas por ela mudarem. */
export function observe<T>(ctx: Ctx, query: (ctx: Ctx) => Promise<T>): Observable<T> {
  return liveQuery(() => query(ctx))
}

export const observeDecks = (ctx: Ctx): Observable<Deck[]> => observe(ctx, listDecks)
export const observeDeckCounts = (ctx: Ctx): Observable<DeckCounts[]> => observe(ctx, getDeckCounts)
export const observeTodaySummary = (ctx: Ctx): Observable<TodaySummary> =>
  observe(ctx, getTodaySummary)
