import { expect, test } from 'vitest'
import { computeStreak, freezeRequirement } from './streak'
import { addDays } from './study-day'
import type { StudyDay } from './types'

const days = (start: StudyDay, n: number): StudyDay[] =>
  Array.from({ length: n }, (_, i) => addDays(start, i))

test('dias no futuro são ignorados', () => {
  const s = computeStreak(new Set([...days('2026-11-01', 3), '2026-12-25']), '2026-11-04')
  expect(s).toMatchObject({ current: 3 })
  expect(s.days.has('2026-12-25')).toBe(false)
})
test('escalada ×3', () => expect([1, 2, 3, 4].map(freezeRequirement)).toEqual([7, 21, 63, 189]))
test('metDays vazio zera tudo', () => {
  const s = computeStreak(new Set(), '2026-11-04')
  expect(s).toMatchObject({ current: 0, longest: 0, freezes: 0, nextFreezeAt: 7 })
  expect(s.days.size).toBe(0)
})
test('7 dias cumpridos ganham 1 proteção', () => {
  const s = computeStreak(new Set(days('2026-11-01', 7)), '2026-11-08')
  expect(s).toMatchObject({
    current: 7,
    freezes: 1,
    earnedSinceBreak: 1,
    progressToNext: 0,
    nextFreezeAt: 21,
  })
})
test('hoje pendente não quebra nem consome proteção', () => {
  const s = computeStreak(new Set(days('2026-11-01', 7)), '2026-11-08')
  expect(s.days.get('2026-11-08')).toBe('pending')
  expect(s.freezes).toBe(1)
})
test('falta com proteção: dia protegido não incrementa nem progride a escalada', () => {
  const met = new Set([...days('2026-11-01', 7), ...days('2026-11-09', 2)]) // falta em 11-08
  const s = computeStreak(met, '2026-11-11')
  expect(s.days.get('2026-11-08')).toBe('frozen')
  expect(s).toMatchObject({ current: 9, freezes: 0, earnedSinceBreak: 1, progressToNext: 2 })
})
test('usar proteção não reinicia a escalada (2ª exige 21 após a 1ª)', () => {
  const met = new Set([...days('2026-11-01', 7), ...days('2026-11-09', 21)])
  expect(computeStreak(met, '2026-11-30')).toMatchObject({
    freezes: 1,
    earnedSinceBreak: 2,
    nextFreezeAt: 63,
  })
})
test('quebra real zera tudo e escalada volta a 7', () => {
  const met = new Set([...days('2026-11-01', 3), ...days('2026-11-05', 2)]) // falta 11-04 sem proteção
  const s = computeStreak(met, '2026-11-07')
  expect(s.days.get('2026-11-04')).toBe('missed')
  expect(s).toMatchObject({ current: 2, longest: 3, freezes: 0, nextFreezeAt: 7 })
})
test('estoque acumula sem limite', () => {
  const s = computeStreak(new Set(days('2026-01-01', 91)), addDays('2026-01-01', 91)) // 7+21+63
  expect(s).toMatchObject({ current: 91, freezes: 3, nextFreezeAt: 189, progressToNext: 0 })
})
test('hoje cumprido conta como met e entra no current', () => {
  const s = computeStreak(new Set(days('2026-11-01', 4)), '2026-11-04')
  expect(s.days.get('2026-11-04')).toBe('met')
  expect(s).toMatchObject({ current: 4, longest: 4 })
})
test('todos os dias no futuro: estado zerado', () => {
  const s = computeStreak(new Set(days('2026-12-10', 3)), '2026-11-04')
  expect(s).toMatchObject({
    current: 0,
    longest: 0,
    freezes: 0,
    earnedSinceBreak: 0,
    progressToNext: 0,
    nextFreezeAt: 7,
  })
  expect(s.days.size).toBe(0)
})
