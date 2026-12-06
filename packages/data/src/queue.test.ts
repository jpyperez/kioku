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

  it('limita novos por newPerDay', async () => {
    const { ctx, add } = await setup(2)
    await add('a')
    await add('b')
    await add('c')
    const q = await getQueue(ctx)
    expect(q).toHaveLength(2)
    expect(q.every((i) => i.isNew)).toBe(true)
  })

  it('more: soma newPerDay novos além do orçamento que sobra', async () => {
    const { ctx, add } = await setup(2)
    for (const f of ['a', 'b', 'c', 'd', 'e']) await add(f)
    expect(await getQueue(ctx)).toHaveLength(2)
    expect(await getQueue(ctx, { more: true })).toHaveLength(4)
    // orçamento esgotado: ainda assim vêm newPerDay novos
    const first = await getQueue(ctx)
    for (const [i, item] of first.entries()) await logReview(ctx, item.cardId, ctx.now(), `l${i}`)
    expect(await getQueue(ctx)).toHaveLength(0)
    expect(await getQueue(ctx, { more: true })).toHaveLength(2)
  })

  it('novos vêm em ordem aleatória e o sorteio escolhe quais entram no orçamento', async () => {
    const { ctx, add } = await setup(2)
    const a = await add('a')
    const b = await add('b')
    const c = await add('c')
    const ids = [a.id, b.id, c.id]
    // random() sempre 0: Fisher-Yates leva o 1º para o fim -> [b, c, a]; orçamento 2 -> [b, c]
    const first = await getQueue(ctx, { random: () => 0 })
    expect(first.map((i) => i.noteId)).toEqual([b.id, c.id])
    // random() quase 1: ninguém sai do lugar -> [a, b, c]; orçamento 2 -> [a, b]
    const second = await getQueue(ctx, { random: () => 0.999 })
    expect(second.map((i) => i.noteId)).toEqual([a.id, b.id])
    // sem injeção usa Math.random: sempre 2 dos 3 existentes, sem repetir
    const q = await getQueue(ctx)
    expect(new Set(q.map((i) => i.noteId)).size).toBe(2)
    expect(q.every((i) => ids.includes(i.noteId))).toBe(true)
  })

  it('o sorteio não mexe nos vencidos, que vêm antes e na ordem do espaçamento', async () => {
    const { ctx, add } = await setup(5)
    const a = await add('a')
    const b = await add('b')
    await add('c')
    await ctx.db.cardState.update(`${a.id}:0`, { isNew: false, due: ctx.now() - 1000 })
    await ctx.db.cardState.update(`${b.id}:0`, { isNew: false, due: ctx.now() - 9000 })
    const q = await getQueue(ctx, { random: () => 0 })
    expect(q.map((i) => i.isNew)).toEqual([false, false, true])
    expect(q.slice(0, 2).map((i) => i.cardId)).toEqual([`${b.id}:0`, `${a.id}:0`])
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
    // sobra 1 no orçamento: entra um dos dois novos do baralho, sorteado
    expect(q).toHaveLength(1)
    expect([a.id, b.id]).toContain(q[0]?.noteId)
    expect(q.every((i) => i.deckId === deck.id)).toBe(true)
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

  it('sibling burying: ida_e_volta e lacuna só colocam 1 irmão na fila e enterram o outro no dia', async () => {
    const { ctx, add } = await setup(10)
    const n1 = await add('あ', { type: 'ida_e_volta', back: 'a' })
    const n2 = await add('{{c1::x}} {{c2::y}}', { type: 'lacuna' })
    const q1 = await getQueue(ctx, { random: () => 0.999 })
    expect(q1.filter((i) => i.noteId === n1.id)).toHaveLength(1)
    expect(q1.filter((i) => i.noteId === n2.id)).toHaveLength(1)

    // Revisa o 1º cartão de n1 hoje: o irmão fica enterrado hoje (mesmo com more: true)
    const firstN1 = q1.find((i) => i.noteId === n1.id)
    expect(firstN1).toBeDefined()
    await logReview(ctx, firstN1?.cardId ?? '', ctx.now(), 'log-n1')
    await ctx.db.cardState.update(firstN1?.cardId ?? '', {
      isNew: false,
      due: ctx.now() + 86_400_000,
    })
    const q2 = await getQueue(ctx, { more: true, random: () => 0.999 })
    expect(q2.some((i) => i.noteId === n1.id)).toBe(false)

    // O próprio cartão revisado hoje (em aprendizado vencido) continua voltando
    await ctx.db.cardState.update(firstN1?.cardId ?? '', { due: ctx.now() - 1000 })
    const q3 = await getQueue(ctx, { random: () => 0.999 })
    expect(q3.filter((i) => i.noteId === n1.id).map((i) => i.cardId)).toEqual([firstN1?.cardId])

    // No studyDay seguinte, o irmão volta a aparecer
    await ctx.db.cardState.update(firstN1?.cardId ?? '', { due: ctx.now() + 10 * 86_400_000 })
    ctx.advance(24 * 3600_000)
    const q4 = await getQueue(ctx, { random: () => 0.999 })
    const n1Tomorrow = q4.filter((i) => i.noteId === n1.id)
    expect(n1Tomorrow).toHaveLength(1)
    expect(n1Tomorrow[0]?.cardId).not.toBe(firstN1?.cardId)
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
  it('lacuna: front de cada cartão esconde o seu cN e expõe noteId, lapses e isLeech', async () => {
    const { ctx, deck, add } = await setup()
    const n = await add('{{c1::a}} {{c2::b}}', { type: 'lacuna' })
    const v2 = await getCardView(ctx, `${n.id}:2`)
    expect(v2.noteId).toBe(n.id)
    expect(v2.ordinal).toBe(2)
    expect(v2.front).toBe('a [...]')
    expect(v2.deckId).toBe(deck.id)
    expect(v2.isNew).toBe(true)
    expect(v2.lapses).toBe(0)
    expect(v2.isLeech).toBe(false)
    expect(v2.scratchpad).toBe('off')
    expect((await getCardView(ctx, `${n.id}:1`)).front).toBe('[...] b')

    const row = await ctx.db.cardState.get(`${n.id}:1`)
    if (!row) throw new Error('missing row')
    await ctx.db.cardState.update(`${n.id}:1`, { memory: { ...row.memory, lapses: 8 } })
    const leechView = await getCardView(ctx, `${n.id}:1`)
    expect(leechView.lapses).toBe(8)
    expect(leechView.isLeech).toBe(true)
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
