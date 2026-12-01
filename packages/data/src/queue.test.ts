import { toStudyDay } from '@kioku/core'
import { describe, expect, it } from 'vitest'
import type { Ctx } from './ctx'
import { LOCAL_USER_ID } from './ctx'
import { createDeck, deleteDeck } from './decks'
import { DataError } from './errors'
import { createNote, deleteNote } from './notes'
import { getCardView, getQueue, newBudgetLeft, previewCardIntervals } from './queue'
import { saveSettings } from './settings'
import { createTestCtx } from './test-utils'

const TZ = 'UTC'

async function setup(newPerDay = 20) {
  const ctx = createTestCtx()
  await saveSettings(ctx, { timezone: TZ, dayRolloverHour: 4, newPerDay })
  const deck = await createDeck(ctx, 'Bio')
  const add = async (front = 'f', over: Partial<Parameters<typeof createNote>[1]> = {}) => {
    ctx.advance(1000)
    return createNote(ctx, {
      deckId: deck.id,
      type: 'basico',
      front,
      back: 'v',
      tags: [],
      ...over,
    })
  }
  return { ctx, deck, add }
}

async function logReview(ctx: Ctx, cardId: string, reviewedAt: number, id: string) {
  await ctx.db.reviewLogs.add({
    id,
    userId: LOCAL_USER_ID,
    cardId,
    rating: 3,
    reviewedAt,
    durationMs: 1000,
    studyDay: toStudyDay(reviewedAt, TZ, 4),
  })
}

describe('getQueue', () => {
  it('fila vazia devolve [] sem Ajustes salvas', async () => {
    const ctx = createTestCtx()
    expect(await getQueue(ctx)).toEqual([])
  })

  it('limita novos por newPerDay, na ordem de criação', async () => {
    const { ctx, add } = await setup(2)
    const a = await add('a')
    const b = await add('b')
    await add('c')
    const q = await getQueue(ctx)
    expect(q).toHaveLength(2)
    expect(q.every((i) => i.isNew)).toBe(true)
    expect(q.map((i) => i.noteId)).toEqual([a.id, b.id])
  })

  it('vencido vem antes dos novos', async () => {
    const { ctx, add } = await setup()
    await add('a')
    const b = await add('b')
    await add('c')
    await ctx.db.cardState.update(`${b.id}:0`, { isNew: false, due: ctx.now() - 5000 })
    const q = await getQueue(ctx)
    expect(q).toHaveLength(3)
    expect(q[0]).toMatchObject({ cardId: `${b.id}:0`, isNew: false })
    expect(q.slice(1).every((i) => i.isNew)).toBe(true)
  })

  it('vencidos ordenados por due e depois por cardId', async () => {
    const { ctx, add } = await setup()
    const a = await add('a')
    const b = await add('b')
    const c = await add('c')
    await ctx.db.cardState.update(`${a.id}:0`, { isNew: false, due: ctx.now() - 1000 })
    await ctx.db.cardState.update(`${b.id}:0`, { isNew: false, due: ctx.now() - 9000 })
    await ctx.db.cardState.update(`${c.id}:0`, { isNew: false, due: ctx.now() - 1000 })
    const ids = (await getQueue(ctx)).map((i) => i.cardId)
    const tie = [`${a.id}:0`, `${c.id}:0`].sort()
    expect(ids).toEqual([`${b.id}:0`, ...tie])
  })

  it('cartão com due no futuro não aparece', async () => {
    const { ctx, add } = await setup()
    const a = await add('a')
    await ctx.db.cardState.update(`${a.id}:0`, { isNew: false, due: ctx.now() + 60_000 })
    expect(await getQueue(ctx)).toEqual([])
  })

  it('deckId filtra, mas o orçamento de novos continua global', async () => {
    const { ctx, deck, add } = await setup(2)
    const other = await createDeck(ctx, 'Outro')
    const a = await add('a')
    const b = await add('b')
    // estudado hoje em outro baralho: consome 1 do orçamento global
    ctx.advance(1000)
    const o = await createNote(ctx, {
      deckId: other.id,
      type: 'basico',
      front: 'o',
      back: 'v',
      tags: [],
    })
    await logReview(ctx, `${o.id}:0`, ctx.now(), 'l1')
    await ctx.db.cardState.update(`${o.id}:0`, { isNew: false, due: ctx.now() + 86_400_000 })
    expect(await newBudgetLeft(ctx)).toBe(1)
    const q = await getQueue(ctx, { deckId: deck.id })
    expect(q.map((i) => i.noteId)).toEqual([a.id])
    expect(q.every((i) => i.deckId === deck.id)).toBe(true)
    expect(b.id).toBeDefined()
  })

  it('cartões inativos e de baralho apagado não aparecem', async () => {
    const { ctx, deck, add } = await setup()
    const other = await createDeck(ctx, 'Outro')
    const a = await add('a')
    await add('b')
    await deleteNote(ctx, a.id)
    ctx.advance(1000)
    await createNote(ctx, { deckId: other.id, type: 'basico', front: 'x', back: 'y', tags: [] })
    await deleteDeck(ctx, other.id)
    const q = await getQueue(ctx)
    expect(q).toHaveLength(1)
    expect(q[0]?.deckId).toBe(deck.id)
  })
})

describe('newBudgetLeft', () => {
  it('log de hoje de cartão novo consome 1; segundo log do mesmo cartão não', async () => {
    const { ctx, add } = await setup(5)
    const a = await add('a')
    expect(await newBudgetLeft(ctx)).toBe(5)
    await logReview(ctx, `${a.id}:0`, ctx.now(), 'l1')
    expect(await newBudgetLeft(ctx)).toBe(4)
    ctx.advance(60_000)
    await logReview(ctx, `${a.id}:0`, ctx.now(), 'l2')
    expect(await newBudgetLeft(ctx)).toBe(4)
  })

  it('log de ontem de cartão já estudado não consome orçamento', async () => {
    const { ctx, add } = await setup(5)
    const a = await add('a')
    const day = 86_400_000
    await logReview(ctx, `${a.id}:0`, ctx.now() - day, 'l1')
    await logReview(ctx, `${a.id}:0`, ctx.now(), 'l2')
    expect(await newBudgetLeft(ctx)).toBe(5)
  })

  it('nunca fica negativo', async () => {
    const { ctx, add } = await setup(1)
    const a = await add('a')
    const b = await add('b')
    await logReview(ctx, `${a.id}:0`, ctx.now(), 'l1')
    await logReview(ctx, `${b.id}:0`, ctx.now(), 'l2')
    expect(await newBudgetLeft(ctx)).toBe(0)
  })
})

describe('getCardView', () => {
  it('lacuna: front de cada cartão esconde o seu cN', async () => {
    const { ctx, deck, add } = await setup()
    const n = await add('{{c1::a}} {{c2::b}}', { type: 'lacuna' })
    const v2 = await getCardView(ctx, `${n.id}:2`)
    expect(v2.front).toBe('a [...]')
    expect(v2.deckId).toBe(deck.id)
    expect(v2.isNew).toBe(true)
    expect((await getCardView(ctx, `${n.id}:1`)).front).toBe('[...] b')
  })

  it('erros: inexistente e inativo', async () => {
    const { ctx, add } = await setup()
    const n = await add('a')
    await deleteNote(ctx, n.id)
    await expect(getCardView(ctx, 'nada:0')).rejects.toMatchObject({
      name: 'KiokuDataError',
      code: 'card_not_found',
    })
    await expect(getCardView(ctx, `${n.id}:0`)).rejects.toMatchObject({ code: 'card_inactive' })
    await expect(getCardView(ctx, `${n.id}:0`)).rejects.toBeInstanceOf(DataError)
  })
})

describe('previewCardIntervals', () => {
  it('devolve 4 chaves com ms > 0 e rótulo; Errei <= Fácil', async () => {
    const { ctx, add } = await setup()
    const n = await add('a')
    const p = await previewCardIntervals(ctx, `${n.id}:0`)
    expect(Object.keys(p).sort()).toEqual(['1', '2', '3', '4'])
    for (const r of [1, 2, 3, 4] as const) {
      expect(p[r].ms).toBeGreaterThan(0)
      expect(p[r].label.length).toBeGreaterThan(0)
    }
    expect(p[1].ms).toBeLessThanOrEqual(p[4].ms)
  })

  it('erros: inexistente e inativo', async () => {
    const { ctx, add } = await setup()
    const n = await add('a')
    await deleteNote(ctx, n.id)
    await expect(previewCardIntervals(ctx, 'nada:0')).rejects.toMatchObject({
      code: 'card_not_found',
    })
    await expect(previewCardIntervals(ctx, `${n.id}:0`)).rejects.toMatchObject({
      code: 'card_inactive',
    })
  })
})
