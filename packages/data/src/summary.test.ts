import { describe, expect, it } from 'vitest'
import { createDeck, deleteDeck } from './decks'
import { createNote } from './notes'
import { getQueue } from './queue'
import { reviewCard } from './review'
import { saveSettings } from './settings'
import { getDeckCounts, getTodaySummary } from './summary'
import { createTestCtx } from './test-utils'

async function setup(newPerDay = 20) {
  const ctx = createTestCtx()
  await saveSettings(ctx, {
    timezone: 'UTC',
    dayRolloverHour: 4,
    newPerDay,
    dailyGoal: { target: 2, orClearDue: false },
  })
  const add = async (deckId: string, front = 'f') => {
    ctx.advance(1000)
    return createNote(ctx, { deckId, type: 'basico', front, back: 'v', tags: [] })
  }
  return { ctx, add }
}

describe('getDeckCounts', () => {
  it('baralho vazio tem due 0 e newCards 0', async () => {
    const { ctx } = await setup()
    const d = await createDeck(ctx, 'Vazio')
    expect(await getDeckCounts(ctx)).toEqual([
      {
        deckId: d.id,
        name: 'Vazio',
        due: 0,
        newCards: 0,
        total: 0,
        learning: 0,
        learned: 0,
        nextDue: null,
      },
    ])
  })

  it('conta vencidos e novos por baralho', async () => {
    const { ctx, add } = await setup()
    const a = await createDeck(ctx, 'A')
    const b = await createDeck(ctx, 'B')
    const n1 = await add(a.id)
    const n2 = await add(a.id)
    await add(a.id)
    await add(b.id)
    await add(b.id)
    await reviewCard(ctx, `${n1.id}:0`, 1, 1000)
    await reviewCard(ctx, `${n2.id}:0`, 1, 1000)
    ctx.advance(24 * 3600 * 1000)
    const counts = await getDeckCounts(ctx)
    expect(counts).toEqual([
      {
        deckId: a.id,
        name: 'A',
        due: 2,
        newCards: 1,
        total: 3,
        learning: 2,
        learned: 0,
        nextDue: null,
      },
      {
        deckId: b.id,
        name: 'B',
        due: 0,
        newCards: 2,
        total: 2,
        learning: 0,
        learned: 0,
        nextDue: null,
      },
    ])
  })

  it('separa novos, em aprendizado e aprendidos (cartão que saiu dos passos iniciais)', async () => {
    const { ctx, add } = await setup()
    const a = await createDeck(ctx, 'A')
    const n1 = await add(a.id)
    const n2 = await add(a.id)
    await add(a.id)
    // n1: Bom já sai do passo de aprendizado e vai para a revisão espaçada; n2: Errei, segue aprendendo
    await reviewCard(ctx, `${n1.id}:0`, 3, 1000)
    await reviewCard(ctx, `${n2.id}:0`, 1, 1000)
    const [row] = await getDeckCounts(ctx)
    expect(row).toMatchObject({ total: 3, newCards: 1, learning: 1, learned: 1 })
  })

  it('baralho apagado não aparece', async () => {
    const { ctx, add } = await setup()
    const a = await createDeck(ctx, 'A')
    await add(a.id)
    await deleteDeck(ctx, a.id)
    expect(await getDeckCounts(ctx)).toEqual([])
  })

  it('sibling burying: irmãos vencidos da mesma nota contam 1 vencido e 0 após revisar um hoje', async () => {
    const { ctx } = await setup()
    const a = await createDeck(ctx, 'A')
    const n = await createNote(ctx, {
      deckId: a.id,
      type: 'ida_e_volta',
      front: 'あ',
      back: 'a',
      tags: [],
    })
    await ctx.db.cardState.update(`${n.id}:0`, { isNew: false, due: ctx.now() - 1000 })
    await ctx.db.cardState.update(`${n.id}:1`, { isNew: false, due: ctx.now() - 1000 })
    expect((await getDeckCounts(ctx))[0]?.due).toBe(1)

    await reviewCard(ctx, `${n.id}:0`, 3, 1000)
    expect((await getDeckCounts(ctx))[0]?.due).toBe(0)
  })
})

describe('getTodaySummary', () => {
  it('soma vencidos e novos, estima 8000 ms por cartão sem histórico', async () => {
    const { ctx, add } = await setup()
    const a = await createDeck(ctx, 'A')
    const n1 = await add(a.id)
    const n2 = await add(a.id)
    await add(a.id)
    await reviewCard(ctx, `${n1.id}:0`, 1, 1000)
    await reviewCard(ctx, `${n2.id}:0`, 1, 1000)
    ctx.advance(24 * 3600 * 1000)
    const s = await getTodaySummary(ctx)
    expect(s.dueTotal).toBe(2)
    expect(s.newToday).toBe(1)
    expect(s.reviewedToday).toBe(0)
    expect(s.goalMet).toBe(false)
    expect(s.goal).toEqual({ target: 2, orClearDue: false })
    expect(s.studyDay).toBe('2026-01-06')
    expect(s.estimatedMs).toBe(3 * 1000)
  })

  it('estimatedMs usa 8000 ms por cartão quando não há logs', async () => {
    const { ctx, add } = await setup()
    const a = await createDeck(ctx, 'A')
    await add(a.id)
    await add(a.id)
    const s = await getTodaySummary(ctx)
    expect(s.estimatedMs).toBe(2 * 8000)
  })

  it('newToday respeita newPerDay', async () => {
    const { ctx, add } = await setup(2)
    const a = await createDeck(ctx, 'A')
    for (let i = 0; i < 5; i++) await add(a.id)
    const s = await getTodaySummary(ctx)
    expect(s.newToday).toBe(2)
    expect((await getQueue(ctx)).length).toBe(2)
    expect((await getDeckCounts(ctx))[0]?.newCards).toBe(5)
  })

  it('reviewedToday conta só o dia de estudo de hoje e goalMet vira true após o DayMark', async () => {
    const { ctx, add } = await setup()
    const a = await createDeck(ctx, 'A')
    const n1 = await add(a.id)
    const n2 = await add(a.id)
    await reviewCard(ctx, `${n1.id}:0`, 3, 1000)
    ctx.advance(24 * 3600 * 1000)
    expect((await getTodaySummary(ctx)).reviewedToday).toBe(0)
    await reviewCard(ctx, `${n2.id}:0`, 3, 1000)
    let s = await getTodaySummary(ctx)
    expect(s.reviewedToday).toBe(1)
    expect(s.goalMet).toBe(false)
    await reviewCard(ctx, `${n1.id}:0`, 3, 1000)
    s = await getTodaySummary(ctx)
    expect(s.reviewedToday).toBe(2)
    expect(s.goalMet).toBe(true)
  })
})
