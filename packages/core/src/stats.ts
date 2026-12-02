import { addDays } from './study-day'
import type { Rating, StudyDay } from './types'

/** Revisões mínimas na janela para mostrar uma taxa (abaixo disso o número engana). */
export const MIN_RETENTION_REVIEWS = 20

export interface RetentionLog {
  cardId: string
  rating: Rating
  reviewedAt: number
  studyDay: StudyDay
}

export interface Retention {
  /** Fração de 0 a 1 de revisões em que o cartão foi lembrado; `null` se há poucas revisões. */
  rate: number | null
  reviews: number
}

/**
 * Retenção real dos últimos `days` dias de estudo (hoje incluído): revisões que não foram "Errei".
 * A primeira revisão de cada cartão (vista no histórico inteiro) não conta, pois não houve
 * lembrança a testar.
 */
export function computeRetention(
  logs: RetentionLog[],
  today: StudyDay,
  days = 30,
  minReviews = MIN_RETENTION_REVIEWS,
): Retention {
  const since = addDays(today, -(days - 1))
  const sorted = [...logs].sort((a, b) => a.reviewedAt - b.reviewedAt)
  const seen = new Set<string>()
  let reviews = 0
  let recalled = 0
  for (const l of sorted) {
    const first = !seen.has(l.cardId)
    seen.add(l.cardId)
    if (first || l.studyDay < since || l.studyDay > today) continue
    reviews++
    if (l.rating !== 1) recalled++
  }
  return { rate: reviews >= minReviews ? recalled / reviews : null, reviews }
}

export interface Upcoming {
  next7: number
  next30: number
}

/** Cartões já agendados que vencem em até 7 e 30 dias de estudo (atrasados contam em ambos). */
export function countUpcoming(dueDays: StudyDay[], today: StudyDay): Upcoming {
  const last7 = addDays(today, 6)
  const last30 = addDays(today, 29)
  return {
    next7: dueDays.filter((d) => d <= last7).length,
    next30: dueDays.filter((d) => d <= last30).length,
  }
}
