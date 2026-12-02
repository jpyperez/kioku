import { canonicalStringify, computeStreak, metDaysFromMarks } from '@kioku/core'
import {
  createDeck,
  createNote,
  deleteDeck,
  getTodaySummary,
  listNotes,
  reviewCard,
  saveSettings,
  updateNote,
} from '@kioku/data'
import { afterEach, describe, expect, it } from 'vitest'
import { closeDevices, createDevice, type Device } from './device'
import { createTestApp } from './harness'

const HOUR = 3_600_000

afterEach(closeDevices)

async function setup() {
  const { app } = await createTestApp()
  const a = await createDevice(app, 'u1', 'A')
  const b = await createDevice(app, 'u1', 'B')
  return { app, a, b }
}

const canon = (rows: unknown[]) => rows.map((r) => canonicalStringify(r)).sort()

async function snapshot(d: Device) {
  const { db } = d.ctx
  const cards = (await db.cardState.toArray()).map((r) => ({
    id: r.id,
    noteId: r.noteId,
    deckId: r.deckId,
    due: r.due,
    isNew: r.isNew,
    active: r.active,
    state: r.memory.state,
    reps: r.memory.reps,
    stability: r.memory.stability,
  }))
  return {
    decks: canon(await db.decks.toArray()),
    notes: canon(await db.notes.toArray()),
    reviewLogs: canon(await db.reviewLogs.toArray()),
    dayMarks: canon(await db.dayMarks.toArray()),
    cardState: canon(cards),
  }
}

async function expectConverged(a: Device, b: Device) {
  expect(await snapshot(a)).toEqual(await snapshot(b))
}

const basic = (deckId: string, front: string) => ({
  deckId,
  type: 'basico' as const,
  front,
  back: 'resposta',
  tags: [],
})

describe('convergência de dois aparelhos', () => {
  it('(a) marco: trabalho offline nos dois, sync A,B,A converge', async () => {
    const { a, b } = await setup()
    const deckA = await createDeck(a.ctx, 'Baralho A')
    await createNote(a.ctx, basic(deckA.id, 'a1'))
    await createNote(a.ctx, basic(deckA.id, 'a2'))
    const deckB = await createDeck(b.ctx, 'Baralho B')
    await createNote(b.ctx, basic(deckB.id, 'b1'))
    await createNote(b.ctx, basic(deckB.id, 'b2'))

    const cardsA = await a.ctx.db.cardState.toArray()
    const cardsB = await b.ctx.db.cardState.toArray()
    for (const c of cardsA.slice(0, 2)) await reviewCard(a.ctx, c.id, 3, 3000)
    for (const c of cardsB.slice(0, 1)) await reviewCard(b.ctx, c.id, 4, 2000)

    await a.sync()
    await b.sync()
    await a.sync()

    await expectConverged(a, b)
    const snap = await snapshot(a)
    expect(snap.decks).toHaveLength(2)
    expect(snap.notes).toHaveLength(4)
    expect(snap.cardState).toHaveLength(4)
    expect(snap.reviewLogs).toHaveLength(3)
    // O cartão revisado em A não está mais "novo" em B.
    const reviewedId = cardsA[0]?.id as string
    expect((await b.ctx.db.cardState.get(reviewedId))?.isNew).toBe(false)
  })

  it('(b) edição concorrente da mesma nota: vence o maior updatedAt', async () => {
    const { a, b } = await setup()
    const deck = await createDeck(a.ctx, 'D')
    const note = await createNote(a.ctx, basic(deck.id, 'original'))
    await a.sync()
    await b.sync()

    a.clock.advance(HOUR)
    await updateNote(a.ctx, note.id, { front: 'edição de A' })
    b.clock.advance(2 * HOUR)
    await updateNote(b.ctx, note.id, { front: 'edição de B' })

    await a.sync()
    await b.sync()
    await a.sync()

    await expectConverged(a, b)
    expect((await a.ctx.db.notes.get(note.id))?.front).toBe('edição de B')
    expect((await b.ctx.db.notes.get(note.id))?.front).toBe('edição de B')
  })

  it.each([
    ['edição de B anterior à exclusão', -1000],
    ['edição de B posterior à exclusão', 1000],
  ])(
    '(c) A apaga o baralho enquanto B edita uma nota (%s): fica apagado nos dois',
    async (_n, skew) => {
      const { a, b } = await setup()
      const deck = await createDeck(a.ctx, 'D')
      const n1 = await createNote(a.ctx, basic(deck.id, 'um'))
      await createNote(a.ctx, basic(deck.id, 'dois'))
      await a.sync()
      await b.sync()

      a.clock.advance(HOUR)
      await deleteDeck(a.ctx, deck.id)
      b.clock.set(a.ctx.now() + skew)
      await updateNote(b.ctx, n1.id, { front: 'editada em B' })

      await a.sync()
      await b.sync()
      await a.sync()

      await expectConverged(a, b)
      for (const d of [a, b]) {
        expect((await d.ctx.db.decks.get(deck.id))?.deletedAt).not.toBeNull()
        expect(await listNotes(d.ctx, deck.id)).toHaveLength(0)
        expect((await d.ctx.db.cardState.toArray()).every((c) => !c.active)).toBe(true)
      }
    },
  )

  it('(d) mesmo cartão revisado offline nos dois: dois logs e mesmo estado', async () => {
    const { a, b } = await setup()
    const deck = await createDeck(a.ctx, 'D')
    await createNote(a.ctx, basic(deck.id, 'x'))
    await a.sync()
    await b.sync()
    const cardId = (await a.ctx.db.cardState.toArray())[0]?.id as string

    a.clock.advance(HOUR)
    await reviewCard(a.ctx, cardId, 3, 3000)
    b.clock.advance(2 * HOUR)
    await reviewCard(b.ctx, cardId, 1, 5000)

    await a.sync()
    await b.sync()
    await a.sync()

    await expectConverged(a, b)
    expect(await a.ctx.db.reviewLogs.where('cardId').equals(cardId).count()).toBe(2)
    expect(await b.ctx.db.reviewLogs.where('cardId').equals(cardId).count()).toBe(2)
    expect((await a.ctx.db.cardState.get(cardId))?.memory.reps).toBe(
      (await b.ctx.db.cardState.get(cardId))?.memory.reps,
    )
  })

  it('(e) meta cumprida nos dois no mesmo dia: dois DayMarks, um dia só', async () => {
    const { a, b } = await setup()
    const deck = await createDeck(a.ctx, 'D')
    await createNote(a.ctx, basic(deck.id, 'x'))
    await createNote(a.ctx, basic(deck.id, 'y'))
    await a.sync()
    await b.sync()
    for (const d of [a, b])
      await saveSettings(d.ctx, { dailyGoal: { target: 1, orClearDue: false } })
    const [c1, c2] = (await a.ctx.db.cardState.toArray()).map((c) => c.id)

    await reviewCard(a.ctx, c1 as string, 3, 1000)
    b.clock.advance(1000)
    await reviewCard(b.ctx, c2 as string, 3, 1000)
    expect(await a.ctx.db.dayMarks.count()).toBe(1)
    expect(await b.ctx.db.dayMarks.count()).toBe(1)

    await a.sync()
    await b.sync()
    await a.sync()

    await expectConverged(a, b)
    for (const d of [a, b]) {
      const marks = await d.ctx.db.dayMarks.toArray()
      expect(marks).toHaveLength(2)
      const met = metDaysFromMarks(marks)
      expect(met.size).toBe(1)
      const today = (await getTodaySummary(d.ctx)).studyDay
      expect(computeStreak(met, today).current).toBe(1)
      expect((await getTodaySummary(d.ctx)).goalMet).toBe(true)
    }
  })

  it('(f) segundo usuário não recebe nada do primeiro', async () => {
    const { app, a } = await setup()
    const deck = await createDeck(a.ctx, 'Privado')
    await createNote(a.ctx, basic(deck.id, 'segredo'))
    await a.sync()

    const other = await createDevice(app, 'u2', 'C')
    await other.sync()
    expect(await other.ctx.db.decks.count()).toBe(0)
    expect(await other.ctx.db.notes.count()).toBe(0)
    expect(await other.ctx.db.cardState.count()).toBe(0)
  })
})
