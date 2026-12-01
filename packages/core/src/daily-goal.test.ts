import { expect, test } from 'vitest'
import { countReviews, isGoalMet, metDaysFromMarks } from './daily-goal'
import type { DailyGoal, DayMark, ReviewLog, StudyDay } from './types'

const goal: DailyGoal = { target: 20, orClearDue: true }

test('20 cartões cumpre', () => {
  expect(isGoalMet({ reviewCount: 20, dueCleared: false }, goal)).toBe(true)
})
test('19 não cumpre', () => {
  expect(isGoalMet({ reviewCount: 19, dueCleared: false }, goal)).toBe(false)
})
test('zerar vencidos com 5 revisões cumpre', () => {
  expect(isGoalMet({ reviewCount: 5, dueCleared: true }, goal)).toBe(true)
})
test('zerar vencidos sem revisar nada não cumpre', () => {
  expect(isGoalMet({ reviewCount: 0, dueCleared: true }, goal)).toBe(false)
})
test('com orClearDue desligado, zerar vencidos não basta', () => {
  expect(isGoalMet({ reviewCount: 5, dueCleared: true }, { target: 20, orClearDue: false })).toBe(
    false,
  )
})
test('countReviews deduplica e filtra pelo dia', () => {
  const l: ReviewLog = {
    id: 'r1',
    userId: 'u',
    cardId: 'n:0',
    rating: 3,
    reviewedAt: 1,
    durationMs: 4000,
    studyDay: '2026-12-01',
  }
  const outro: ReviewLog = { ...l, id: 'r2', studyDay: '2026-12-02' }
  expect(countReviews([l, l, outro], '2026-12-01')).toBe(1)
})
test('metDaysFromMarks junta marcas do mesmo dia vindas de dois aparelhos', () => {
  const m = (id: string, studyDay: StudyDay): DayMark => ({
    id,
    userId: 'u',
    studyDay,
    goalMetAt: 1,
  })
  expect(
    metDaysFromMarks([m('a', '2026-12-01'), m('b', '2026-12-01'), m('c', '2026-12-02')]),
  ).toEqual(new Set(['2026-12-01', '2026-12-02']))
})
