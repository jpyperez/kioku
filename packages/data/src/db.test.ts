import { newCardMemory } from '@kioku/core'
import { describe, expect, it } from 'vitest'
import { LOCAL_USER_ID } from './ctx'
import type { CardStateRow } from './db'
import { createTestCtx } from './test-utils'

const row = (id: string, noteId: string, over: Partial<CardStateRow> = {}): CardStateRow => ({
  id,
  noteId,
  deckId: 'd1',
  ordinal: 0,
  memory: newCardMemory(0),
  due: 0,
  isNew: true,
  active: true,
  ...over,
})

describe('KiokuDb', () => {
  it('grava e lê um registro de cada tabela', async () => {
    const { db } = createTestCtx()
    const u = LOCAL_USER_ID
    await db.decks.put({ id: 'd1', userId: u, name: 'D', updatedAt: 1, deletedAt: null })
    await db.notes.put({
      id: 'n1',
      userId: u,
      deckId: 'd1',
      type: 'basico',
      front: 'f',
      back: 'b',
      tags: [],
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
    })
    await db.reviewLogs.put({
      id: 'r1',
      userId: u,
      cardId: 'n1:0',
      rating: 3,
      reviewedAt: 1,
      durationMs: 5,
      studyDay: '2026-01-05',
    })
    await db.dayMarks.put({ id: 'm1', userId: u, studyDay: '2026-01-05', goalMetAt: 1 })
    await db.settings.put({
      userId: u,
      timezone: 'UTC',
      dayRolloverHour: 4,
      dailyGoal: { target: 20, orClearDue: true },
      targetRetention: 0.9,
      newPerDay: 20,
      fsrsParams: null,
      reminderAt: null,
      updatedAt: 1,
    })
    await db.cardState.put(row('n1:0', 'n1'))
    await db.meta.put({ key: 'k', value: 1 })
    expect((await db.decks.get('d1'))?.name).toBe('D')
    expect((await db.notes.get('n1'))?.front).toBe('f')
    expect((await db.reviewLogs.get('r1'))?.rating).toBe(3)
    expect((await db.dayMarks.get('m1'))?.goalMetAt).toBe(1)
    expect((await db.settings.get(u))?.timezone).toBe('UTC')
    expect((await db.cardState.get('n1:0'))?.noteId).toBe('n1')
    expect((await db.meta.get('k'))?.value).toBe(1)
  })

  it('consulta cardState por noteId', async () => {
    const { db } = createTestCtx()
    await db.cardState.bulkPut([
      row('n1:0', 'n1'),
      row('n1:1', 'n1', { ordinal: 1 }),
      row('n2:0', 'n2'),
    ])
    const rows = await db.cardState.where('noteId').equals('n1').toArray()
    expect(rows.map((r) => r.id).sort()).toEqual(['n1:0', 'n1:1'])
  })

  it('consulta cardState por due e filtra active/isNew', async () => {
    const { db } = createTestCtx()
    await db.cardState.bulkPut([
      row('a:0', 'a', { due: 5 }),
      row('b:0', 'b', { due: 9 }),
      row('c:0', 'c', { due: 6, active: false }),
    ])
    const rows = await db.cardState
      .where('due')
      .belowOrEqual(8)
      .filter((r) => r.active && r.isNew)
      .toArray()
    expect(rows.map((r) => r.id)).toEqual(['a:0'])
  })

  it('consulta reviewLogs por cardId e studyDay', async () => {
    const { db } = createTestCtx()
    const log = (id: string, cardId: string, studyDay: string) => ({
      id,
      userId: LOCAL_USER_ID,
      cardId,
      rating: 3 as const,
      reviewedAt: 1,
      durationMs: 1,
      studyDay,
    })
    await db.reviewLogs.bulkPut([log('1', 'n1:0', '2026-01-05'), log('2', 'n2:0', '2026-01-06')])
    expect((await db.reviewLogs.where('cardId').equals('n1:0').toArray()).map((l) => l.id)).toEqual(
      ['1'],
    )
    expect(
      (await db.reviewLogs.where('studyDay').equals('2026-01-06').toArray()).map((l) => l.id),
    ).toEqual(['2'])
  })

  it('memory com Date sobrevive à ida e volta', async () => {
    const { db } = createTestCtx()
    const memory = newCardMemory(Date.UTC(2026, 0, 5))
    await db.cardState.put(row('n1:0', 'n1', { memory }))
    const back = await db.cardState.get('n1:0')
    expect(back?.memory.due).toBeInstanceOf(Date)
    expect(back?.memory).toEqual(memory)
  })

  it('dois contextos de teste não compartilham dados', async () => {
    const a = createTestCtx()
    const b = createTestCtx()
    await a.db.meta.put({ key: 'x', value: 1 })
    expect(await b.db.meta.get('x')).toBeUndefined()
  })

  it('relógio avança e é ajustável', () => {
    const c = createTestCtx(100)
    c.advance(50)
    expect(c.now()).toBe(150)
    c.set(7)
    expect(c.now()).toBe(7)
  })
})
