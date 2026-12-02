import { describe, expect, it } from 'vitest'
import { rebuildCardState } from './cards'
import { createDeck } from './decks'
import { createNote, deleteNote } from './notes'
import { reviewCard } from './review'
import { saveSettings } from './settings'
import { createTestCtx } from './test-utils'

const HOUR = 3_600_000
const DAY = 24 * HOUR

async function setup() {
  const ctx = createTestCtx()
  await saveSettings(ctx, { timezone: 'America/Sao_Paulo', dayRolloverHour: 4 })
  const deck = await createDeck(ctx, 'Bio')
  const add = (front: string, type: 'basico' | 'ida_e_volta' = 'basico') =>
    createNote(ctx, { deckId: deck.id, type, front, back: 'v', tags: [] })
  return { ctx, deck, add }
}

async function snapshot(ctx: ReturnType<typeof createTestCtx>) {
  return (await ctx.db.cardState.toArray()).sort((a, b) => a.id.localeCompare(b.id))
}

describe('rebuildCardState', () => {
  it('reproduz estritamente as linhas construídas via reviewCard', async () => {
    const { ctx, add } = await setup()
    const n1 = await add('a', 'ida_e_volta')
    const n2 = await add('b')
    await add('c')
    // Revisa cartões em momentos e notas variados, com durações diferentes.
    await reviewCard(ctx, `${n1.id}:0`, 3, 1200)
    ctx.advance(2 * DAY)
    await reviewCard(ctx, `${n1.id}:0`, 1, 3400)
    ctx.advance(HOUR)
    await reviewCard(ctx, `${n1.id}:0`, 4, 800)
    await reviewCard(ctx, `${n1.id}:1`, 2, 5000)
    ctx.advance(5 * DAY)
    await reviewCard(ctx, `${n2.id}:0`, 3, 0)
    await reviewCard(ctx, `${n1.id}:1`, 3, 100)

    const before = await snapshot(ctx)
    const result = await rebuildCardState(ctx)
    const after = await snapshot(ctx)

    expect(result).toEqual({ cards: 4 })
    expect(after).toHaveLength(before.length)
    // Comparação estrita de memory, due, isNew, active e deckId (sem tolerância de fuzz).
    expect(after).toEqual(before)
  })

  it('nota apagada gera linha active false', async () => {
    const { ctx, add } = await setup()
    const n = await add('a')
    await reviewCard(ctx, `${n.id}:0`, 3, 1000)
    await deleteNote(ctx, n.id)
    await rebuildCardState(ctx)
    const row = await ctx.db.cardState.get(`${n.id}:0`)
    expect(row?.active).toBe(false)
    expect(row?.memory.reps).toBe(1)
  })

  it('nota em baralho apagado direto na tabela (sem cascata) gera active false', async () => {
    const { ctx, deck, add } = await setup()
    const n = await add('a')
    const d = await ctx.db.decks.get(deck.id)
    if (!d) throw new Error('baralho')
    await ctx.db.decks.put({ ...d, deletedAt: ctx.now(), updatedAt: ctx.now() })
    await rebuildCardState(ctx)
    expect((await ctx.db.cardState.get(`${n.id}:0`))?.active).toBe(false)
  })

  it('nota cujo baralho não existe gera active false', async () => {
    const { ctx, deck, add } = await setup()
    const n = await add('a')
    await ctx.db.decks.delete(deck.id)
    await rebuildCardState(ctx)
    expect((await ctx.db.cardState.get(`${n.id}:0`))?.active).toBe(false)
  })

  it('log órfão não gera linha nem erro e fica intacto', async () => {
    const { ctx, add } = await setup()
    const n = await add('a')
    await reviewCard(ctx, `${n.id}:0`, 3, 1000)
    const orphan = {
      id: 'orphan-log',
      userId: 'local',
      cardId: 'sem-nota:0',
      rating: 3 as const,
      reviewedAt: ctx.now(),
      durationMs: 1,
      studyDay: '2026-01-05',
    }
    await ctx.db.reviewLogs.add(orphan)
    await expect(rebuildCardState(ctx)).resolves.toEqual({ cards: 1 })
    expect(await ctx.db.cardState.get('sem-nota:0')).toBeUndefined()
    expect(await ctx.db.reviewLogs.get('orphan-log')).toEqual(orphan)
  })

  it('é idempotente', async () => {
    const { ctx, add } = await setup()
    const n = await add('a')
    await reviewCard(ctx, `${n.id}:0`, 2, 1000)
    await rebuildCardState(ctx)
    const first = await snapshot(ctx)
    await rebuildCardState(ctx)
    expect(await snapshot(ctx)).toEqual(first)
  })

  it('recria linhas apagadas do cache', async () => {
    const { ctx, add } = await setup()
    await add('a')
    const before = await snapshot(ctx)
    await ctx.db.cardState.clear()
    await rebuildCardState(ctx)
    expect(await snapshot(ctx)).toEqual(before)
  })
})

describe('rebuildCardState preserva as datas de cartões com o mesmo histórico', () => {
  const W = [
    0.2172, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835,
    0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542,
  ]
  const NEW_W = W.map((v, i) => (i === 7 ? v : v * 1.3))

  async function reviewed() {
    const s = await setup()
    const n = await s.add('a')
    await reviewCard(s.ctx, `${n.id}:0`, 3, 1000)
    s.ctx.advance(2 * DAY)
    await reviewCard(s.ctx, `${n.id}:0`, 3, 1000)
    return { ...s, cardId: `${n.id}:0` }
  }

  it('trocar os pesos refaz a memória mas mantém due, isNew e active — na 1ª reconstrução e nas seguintes', async () => {
    const { ctx, cardId } = await reviewed()
    const before = await ctx.db.cardState.get(cardId)
    await saveSettings(ctx, { fsrsParams: NEW_W })
    await rebuildCardState(ctx)
    const after = await ctx.db.cardState.get(cardId)
    expect(after?.due).toBe(before?.due)
    expect(after?.isNew).toBe(before?.isNew)
    expect(after?.active).toBe(before?.active)
    expect(after?.memory.stability).not.toBe(before?.memory.stability)
    await rebuildCardState(ctx)
    await rebuildCardState(ctx)
    expect((await ctx.db.cardState.get(cardId))?.due).toBe(before?.due)
  })

  it('cartão com revisão nova no histórico tem a due reconstruída', async () => {
    const { ctx, cardId } = await reviewed()
    const before = await ctx.db.cardState.get(cardId)
    ctx.advance(10 * DAY)
    // Revisão vinda de outro aparelho: entra direto no log, sem passar por reviewCard.
    await ctx.db.reviewLogs.add({
      id: 'remote-1',
      userId: 'local',
      cardId,
      rating: 3,
      reviewedAt: ctx.now(),
      durationMs: 1000,
      studyDay: '2099-01-01',
    })
    await saveSettings(ctx, { fsrsParams: NEW_W })
    await rebuildCardState(ctx)
    const after = await ctx.db.cardState.get(cardId)
    expect(after?.due).toBe(after?.memory.due.getTime())
    expect(after?.due).not.toBe(before?.due)
  })

  it('revisão mais antiga vinda de outro aparelho refaz a due, mesmo com a última revisão igual', async () => {
    const { ctx, add } = await setup()
    const n = await add('a')
    const cardId = `${n.id}:0`
    const t0 = ctx.now()
    ctx.advance(2 * 3_600_000)
    await reviewCard(ctx, cardId, 1, 1000) // aqui: Errei num cartão novo → 1 min
    // Do outro aparelho chega um Bom feito antes: com ele, o Errei vira lapso (reaprendizado, 10 min).
    await ctx.db.reviewLogs.add({
      id: '00000000-remote',
      userId: 'local',
      cardId,
      rating: 3,
      reviewedAt: t0 + 3_600_000,
      durationMs: 1000,
      studyDay: '2099-01-01',
    })
    await rebuildCardState(ctx)
    const after = await ctx.db.cardState.get(cardId)
    expect(after?.memory.lapses).toBe(1)
    expect(after?.due).toBe(after?.memory.due.getTime())
  })

  it('cartão sem linha antiga usa a due reconstruída', async () => {
    const { ctx, add } = await reviewed()
    const n2 = await add('novo')
    await ctx.db.cardState.delete(`${n2.id}:0`)
    await saveSettings(ctx, { fsrsParams: NEW_W })
    await rebuildCardState(ctx)
    const row = await ctx.db.cardState.get(`${n2.id}:0`)
    expect(row?.due).toBe(row?.memory.due.getTime())
  })
})
