import { expect, test } from 'vitest'
import { mergeAppendOnly, mergeRecord } from './sync-merge'
import type { Deck, Note, Settings } from './types'
import { DEFAULT_SETTINGS } from './types'

const note = (o: Partial<Note> = {}): Note => ({
  id: 'n1',
  userId: 'u',
  deckId: 'd1',
  type: 'basico',
  front: 'f',
  back: 'b',
  tags: [],
  createdAt: 1,
  updatedAt: 1,
  deletedAt: null,
  ...o,
})
const deck = (o: Partial<Deck> = {}): Deck => ({
  id: 'd1',
  userId: 'u',
  name: 'Bio',
  updatedAt: 1,
  deletedAt: null,
  ...o,
})
const a = note({ front: 'A', updatedAt: 5 })
const b = note({ back: 'B', updatedAt: 7 })
const c = note({ front: 'C', updatedAt: 6 })

test('LWW por registro: vence a edição mais nova inteira, sem misturar campos', () => {
  expect(mergeRecord(a, b)).toEqual(b)
})
test('merge é comutativo, idempotente e associativo', () => {
  expect(mergeRecord(a, b)).toEqual(mergeRecord(b, a))
  expect(mergeRecord(a, a)).toEqual(a)
  expect(mergeRecord(mergeRecord(a, b), c)).toEqual(mergeRecord(a, mergeRecord(b, c)))
})
test('empate de timestamp é determinístico', () => {
  const x = note({ front: 'x' })
  const y = note({ front: 'y' })
  expect(mergeRecord(x, y).front).toBe('y')
  expect(mergeRecord(y, x).front).toBe('y')
})
test('exclusão vence edição posterior', () => {
  const apagada = note({ deletedAt: 3, updatedAt: 3 })
  const editada = note({ front: 'novo', updatedAt: 9 })
  expect(mergeRecord(apagada, editada)).toEqual(apagada)
  expect(mergeRecord(editada, apagada)).toEqual(apagada)
})
test('ambos apagados: LWW normal', () => {
  const p = note({ deletedAt: 3, updatedAt: 3 })
  const q = note({ deletedAt: 8, updatedAt: 8 })
  expect(mergeRecord(p, q)).toEqual(q)
})
test('deck: renomeio mais novo vence e tombstone vence', () => {
  expect(
    mergeRecord(deck({ name: 'A', updatedAt: 2 }), deck({ name: 'B', updatedAt: 4 })).name,
  ).toBe('B')
  expect(
    mergeRecord(deck({ deletedAt: 2, updatedAt: 2 }), deck({ name: 'B', updatedAt: 4 })).deletedAt,
  ).toBe(2)
})
test('settings (sem deletedAt): LWW por updatedAt', () => {
  const s1: Settings = {
    ...DEFAULT_SETTINGS,
    timezone: 'America/Sao_Paulo',
    userId: 'u',
    reminderAt: null,
    updatedAt: 1,
  }
  const s2: Settings = { ...s1, dailyGoal: { target: 30, orClearDue: true }, updatedAt: 2 }
  expect(mergeRecord(s1, s2)).toEqual(s2)
  expect(mergeRecord(s2, s1)).toEqual(s2)
})
test('append-only: união sem duplicar, ordenada por id', () => {
  expect(
    mergeAppendOnly([{ id: '1' }, { id: '2' }], [{ id: '3' }, { id: '2' }]).map((x) => x.id),
  ).toEqual(['1', '2', '3'])
})
test('append-only: mesmo id com conteúdo diferente é comutativo', () => {
  const p = [{ id: '1', v: 'a' }]
  const q = [{ id: '1', v: 'b' }]
  expect(mergeAppendOnly(p, q)).toEqual(mergeAppendOnly(q, p))
})
test('empate: conteúdos diferentes com chaves em ordens diferentes dão o mesmo vencedor nos dois sentidos', () => {
  const p = { id: 'n1', updatedAt: 1, front: 'a' }
  const q = { front: 'b', updatedAt: 1, id: 'n1' }
  expect(mergeRecord(p, q)).toBe(mergeRecord(q, p))
  expect(mergeRecord(p, q).front).toBe('b')
})
test('append-only: mesmo id, conteúdos diferentes e chaves em ordens diferentes: vence o maior canônico', () => {
  const p = [{ id: '1', v: 'b' }]
  const q = [{ v: 'a', id: '1' }]
  const r1 = mergeAppendOnly(p, q)
  const r2 = mergeAppendOnly(q, p)
  expect(r1).toEqual(r2)
  expect(r1[0]?.v).toBe('b')
  expect(r1[0]).toBe(r2[0])
})
test('associatividade com um registro vivo e dois tombstones, em todos os agrupamentos', () => {
  const vivo = note({ front: 'vivo', updatedAt: 9 })
  const t3 = note({ deletedAt: 3, updatedAt: 3 })
  const t8 = note({ deletedAt: 8, updatedAt: 8 })
  const trios = [
    [vivo, t3, t8],
    [vivo, t8, t3],
    [t3, vivo, t8],
    [t3, t8, vivo],
    [t8, vivo, t3],
    [t8, t3, vivo],
  ] as const
  for (const [x, y, z] of trios) {
    expect(mergeRecord(mergeRecord(x, y), z)).toEqual(t8)
    expect(mergeRecord(x, mergeRecord(y, z))).toEqual(t8)
  }
})
