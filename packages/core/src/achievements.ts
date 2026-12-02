export type AchievementId =
  | 'streak-7'
  | 'streak-30'
  | 'streak-100'
  | 'streak-365'
  | 'reviews-1000'
  | 'reviews-10000'

export interface AchievementInput {
  longestStreak: number
  totalReviews: number
}

export const ACHIEVEMENT_CATALOG: readonly {
  id: AchievementId
  kind: 'streak' | 'reviews'
  threshold: number
}[] = [
  { id: 'streak-7', kind: 'streak', threshold: 7 },
  { id: 'streak-30', kind: 'streak', threshold: 30 },
  { id: 'streak-100', kind: 'streak', threshold: 100 },
  { id: 'streak-365', kind: 'streak', threshold: 365 },
  { id: 'reviews-1000', kind: 'reviews', threshold: 1000 },
  { id: 'reviews-10000', kind: 'reviews', threshold: 10_000 },
]

/** Conquistas desbloqueadas (limiares inclusivos), em ordem fixa. */
export function evaluateAchievements(input: AchievementInput): AchievementId[] {
  return ACHIEVEMENT_CATALOG.filter(({ kind, threshold }) =>
    kind === 'streak' ? input.longestStreak >= threshold : input.totalReviews >= threshold,
  ).map(({ id }) => id)
}
