import { daysBetween } from './study-day'
import type { Rating, StudyDay } from './types'

export const FSRS_MIN_REVIEWS = 1000
export const FSRS_MIN_NEW_REVIEWS = 500
const FSRS6_PARAM_COUNT = 21

/** Histórico de um cartão: cada passo traz a nota e os dias de estudo desde o passo anterior. */
export type FsrsItem = { rating: Rating; deltaT: number }[]

export interface FsrsLog {
  id: string
  cardId: string
  rating: Rating
  reviewedAt: number
  studyDay: StudyDay
}

/**
 * Entrada do otimizador: por cartão, um item por prefixo do histórico de comprimento 2..n.
 * Deduplica por `id`; `deltaT` é a diferença em dias de estudo (0 no 1º passo e no mesmo dia).
 */
export function buildFsrsItems(logs: FsrsLog[]): FsrsItem[] {
  const byId = new Map<string, FsrsLog>()
  for (const l of logs) if (!byId.has(l.id)) byId.set(l.id, l)
  const sorted = [...byId.values()].sort(
    (a, b) => a.reviewedAt - b.reviewedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )
  const byCard = new Map<string, FsrsLog[]>()
  for (const l of sorted) {
    const list = byCard.get(l.cardId)
    if (list) list.push(l)
    else byCard.set(l.cardId, [l])
  }
  const items: FsrsItem[] = []
  for (const list of byCard.values()) {
    const steps = list.map((l, i) => ({
      rating: l.rating,
      deltaT:
        i === 0 ? 0 : Math.max(0, daysBetween(list[i - 1]?.studyDay ?? l.studyDay, l.studyDay)),
    }))
    for (let len = 2; len <= steps.length; len++) items.push(steps.slice(0, len))
  }
  return items
}

export function validateFsrs6Params(p: unknown): p is number[] {
  return (
    Array.isArray(p) &&
    p.length === FSRS6_PARAM_COUNT &&
    p.every((v) => typeof v === 'number' && Number.isFinite(v))
  )
}

export function isEligibleForOptimization(
  totalReviews: number,
  reviewsSinceLastApplied: number,
): boolean {
  return totalReviews >= FSRS_MIN_REVIEWS && reviewsSinceLastApplied >= FSRS_MIN_NEW_REVIEWS
}
