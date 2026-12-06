import { expect, test } from 'vitest'
import {
  cardStage,
  createScheduler,
  isDue,
  isLeech,
  LEECH_THRESHOLD,
  newCardMemory,
  previewIntervals,
  rebuildCardMemory,
} from './scheduler'
import type { Rating, ReviewLog } from './types'

const s = createScheduler({ targetRetention: 0.9, params: null })
const t0 = Date.parse('2026-12-01T12:00:00Z')
const DAY = 86_400_000
const log = (id: string, rating: Rating, at: number): ReviewLog => ({
  id,
  userId: 'u',
  cardId: 'n:0',
  rating,
  reviewedAt: at,
  durationMs: 5000,
  studyDay: '2026-12-01',
})
const logs: [ReviewLog, ReviewLog, ReviewLog, ReviewLog] = [
  log('a', 3, t0),
  log('b', 3, t0 + 10 * 60_000),
  log('c', 3, t0 + 3 * DAY),
  log('d', 1, t0 + 12 * DAY),
]

test('previewIntervals cresce com a avaliação', () => {
  const p = previewIntervals(s, rebuildCardMemory(s, t0, logs.slice(0, 3)), t0 + 10 * DAY)
  expect(p[1]).toBeLessThan(p[2])
  expect(p[2]).toBeLessThan(p[3])
  expect(p[3]).toBeLessThan(p[4])
})

test('reconstrução é determinística mesmo com logs fora de ordem e duplicados', () => {
  const a = rebuildCardMemory(s, t0, logs)
  const b = rebuildCardMemory(s, t0, [logs[3], logs[0], logs[2], logs[1], logs[0]])
  expect(b).toEqual(a)
})

test('Errei numa revisão conta um lapso', () => {
  expect(rebuildCardMemory(s, t0, logs).lapses).toBe(1)
})

test('isDue: cartão novo nunca vence; estudado vence quando due <= agora', () => {
  expect(isDue(newCardMemory(t0), t0 + 100 * DAY)).toBe(false)
  const mem = rebuildCardMemory(s, t0, logs.slice(0, 3))
  expect(isDue(mem, mem.due.getTime() - 1)).toBe(false)
  expect(isDue(mem, mem.due.getTime())).toBe(true)
})

test('cartão novo: só Errei e Difícil ficam em aprendizado (1 e 2 min); Bom e Fácil já vão para dias', () => {
  const p = previewIntervals(s, newCardMemory(t0), t0)
  expect(p[1]).toBe(60_000)
  expect(p[2]).toBe(2 * 60_000)
  expect(p[3]).toBeGreaterThanOrEqual(DAY)
  expect(p[4]).toBeGreaterThan(p[3])
  for (const r of [1, 2] as const) {
    expect(cardStage(rebuildCardMemory(s, t0, [log('x', r, t0)]))).toBe('learning')
  }
  for (const r of [3, 4] as const) {
    expect(cardStage(rebuildCardMemory(s, t0, [log('x', r, t0)]))).toBe('learned')
  }
})

test('cardStage: novo, aprendendo (inclui reaprendizado) e aprendido', () => {
  expect(cardStage(newCardMemory(t0))).toBe('new')
  expect(cardStage(rebuildCardMemory(s, t0, [log('x', 1, t0)]))).toBe('learning')
  expect(cardStage(rebuildCardMemory(s, t0, logs.slice(0, 3)))).toBe('learned')
  // errar um cartão já aprendido manda de volta para o reaprendizado
  expect(cardStage(rebuildCardMemory(s, t0, logs))).toBe('learning')
})

test('isLeech detecta cartões no limiar padrão e com limiar customizado', () => {
  expect(isLeech({ lapses: LEECH_THRESHOLD - 1 })).toBe(false)
  expect(isLeech({ lapses: LEECH_THRESHOLD })).toBe(true)
  expect(isLeech({ lapses: LEECH_THRESHOLD + 2 })).toBe(true)
  expect(isLeech({ lapses: 3 }, 4)).toBe(false)
  expect(isLeech({ lapses: 4 }, 4)).toBe(true)
})
