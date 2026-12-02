import { expect, test } from 'vitest'
import { ACHIEVEMENT_CATALOG, evaluateAchievements } from './achievements'

test('nada no início', () =>
  expect(evaluateAchievements({ longestStreak: 6, totalReviews: 999 })).toEqual([]))

test('limiares inclusivos', () =>
  expect(evaluateAchievements({ longestStreak: 30, totalReviews: 1000 })).toEqual([
    'streak-7',
    'streak-30',
    'reviews-1000',
  ]))

test('todas no topo', () =>
  expect(evaluateAchievements({ longestStreak: 365, totalReviews: 10_000 })).toEqual([
    'streak-7',
    'streak-30',
    'streak-100',
    'streak-365',
    'reviews-1000',
    'reviews-10000',
  ]))

test('catálogo exportado com ids e limiares em ordem fixa', () => {
  expect(ACHIEVEMENT_CATALOG.map((a) => a.id)).toEqual([
    'streak-7',
    'streak-30',
    'streak-100',
    'streak-365',
    'reviews-1000',
    'reviews-10000',
  ])
  expect(ACHIEVEMENT_CATALOG.map((a) => a.threshold)).toEqual([7, 30, 100, 365, 1000, 10_000])
})
