import type { DailyGoal, Rating } from '@kioku/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDeck } from './decks'
import { DataError } from './errors'
import { createNote, deleteNote } from './notes'
import { reviewCard } from './review'
import { saveSettings } from './settings'
import { createTestCtx } from './test-utils'

const TZ = 'America/Sao_Paulo'
const HOUR = 3_600_000
const DAY = 24 * HOUR
// 2026-01-05 09:00 em São Paulo (UTC−3, sem horário de verão).
const START = Date.UTC(2026, 0, 5, 12, 0, 0)

async function setup(goal: DailyGoal = { target: 20, orClearDue: false }, startAt = START) {
  const ctx = createTestCtx(startAt)
  await saveSettings(ctx, { timezone: TZ, dayRolloverHour: 4, dailyGoal: goal })
  const deck = await createDeck(ctx, 'Bio')
  const addCard = async (front = 'f'): Promise<string> => {
    const note = await createNote(ctx, {
      deckId: deck.id,
      type: 'basico',
      front,
      back: 'v',
      tags: [],
    })
    const rows = await ctx.db.cardState.where('noteId').equals(note.id).toArray()
    const row = rows[0]
    if (!row) throw new Error('nota sem cartão')
    return row.id
  }
  return { ctx, deck, addCard }
}

async function expectDataError(p: Promise<unknown>, code: string) {
  const err = await p.then(
    () => undefined,
    (e: unknown) => e,
  )
  expect(err).toBeInstanceOf(DataError)
  expect((err as DataError).code).toBe(code)
}

describe('reviewCard', () => {
  it('revisar um cartão novo grava o ReviewLog e atualiza o cardState', async () => {
    const { ctx, addCard } = await setup()
    const cardId = await addCard()
    const { log, dayMark } = await reviewCard(ctx, cardId, 3, 4200)

    expect(dayMark).toBeNull()
    expect(log).toMatchObject({
      userId: 'local',
      cardId,
      rating: 3,
      reviewedAt: START,
      durationMs: 4200,
      studyDay: '2026-01-05',
    })
    expect(await ctx.db.reviewLogs.toArray()).toEqual([log])
    const row = await ctx.db.cardState.get(cardId)
    expect(row?.isNew).toBe(false)
    expect(row?.due).toBe(row?.memory.due.getTime())
    expect(row?.memory.reps).toBe(1)
  })

  it('meta {target: 3}: só a 3ª revisão do dia grava o DayMark, e uma única vez', async () => {
    const { ctx, addCard } = await setup({ target: 3, orClearDue: false })
    const cards = [await addCard('a'), await addCard('b'), await addCard('c'), await addCard('d')]
    const marks = []
    for (const id of cards) {
      ctx.advance(1000)
      marks.push((await reviewCard(ctx, id, 3, 1000)).dayMark)
    }
    expect(marks[0]).toBeNull()
    expect(marks[1]).toBeNull()
    expect(marks[2]).toMatchObject({
      userId: 'local',
      studyDay: '2026-01-05',
      goalMetAt: START + 3000,
    })
    expect(marks[3]).toBeNull()
    expect(await ctx.db.dayMarks.count()).toBe(1)
  })

  describe('meta {target: 20, orClearDue: true}', () => {
    // Revisa os cartões num dia anterior (meta sem orClearDue, para não gerar marcas), avança
    // 30 dias para que fiquem vencidos e só então liga o orClearDue.
    async function withDue(n: number) {
      const s = await setup({ target: 20, orClearDue: false })
      const ids: string[] = []
      for (let i = 0; i < n; i++) ids.push(await s.addCard(`c${i}`))
      for (const id of ids) await reviewCard(s.ctx, id, 3, 1000)
      for (const id of ids) await reviewCard(s.ctx, id, 3, 1000)
      s.ctx.advance(60 * DAY)
      await saveSettings(s.ctx, { dailyGoal: { target: 20, orClearDue: true } })
      const due = await s.ctx.db.cardState.filter((r) => r.due <= s.ctx.now()).count()
      expect(due).toBe(n)
      expect(await s.ctx.db.dayMarks.count()).toBe(0)
      return { ...s, ids }
    }

    it('1 vencido e 1 revisão zera os vencidos e grava o DayMark', async () => {
      const { ctx, ids } = await withDue(1)
      const { dayMark } = await reviewCard(ctx, ids[0] as string, 3, 1000)
      expect(dayMark).toMatchObject({ studyDay: '2026-03-06', goalMetAt: ctx.now() })
      expect(await ctx.db.dayMarks.count()).toBe(1)
    })

    it('2 vencidos e 1 revisão não grava', async () => {
      const { ctx, ids } = await withDue(2)
      const { dayMark } = await reviewCard(ctx, ids[0] as string, 3, 1000)
      expect(dayMark).toBeNull()
      expect(await ctx.db.dayMarks.count()).toBe(0)
    })

    it('sem nenhuma revisão no dia não grava, mesmo sem vencidos', async () => {
      const { ctx } = await setup({ target: 20, orClearDue: true })
      expect(await ctx.db.dayMarks.count()).toBe(0)
    })

    it('cartões novos pendentes não impedem o "zerou os vencidos"', async () => {
      const { ctx, addCard } = await setup({ target: 20, orClearDue: true })
      const a = await addCard('a')
      await addCard('b')
      const { dayMark } = await reviewCard(ctx, a, 3, 1000)
      expect(dayMark).not.toBeNull()
    })

    it('vencidos de cartões inativos não contam', async () => {
      const { ctx, ids } = await withDue(2)
      const other = await ctx.db.cardState.get(ids[1] as string)
      await deleteNote(ctx, other?.noteId as string)
      const { dayMark } = await reviewCard(ctx, ids[0] as string, 3, 1000)
      expect(dayMark).not.toBeNull()
    })

    it('irmão enterrado hoje não impede "zerou os vencidos"', async () => {
      const { ctx, deck } = await setup({ target: 20, orClearDue: false })
      const note = await createNote(ctx, {
        deckId: deck.id,
        type: 'ida_e_volta',
        front: 'あ',
        back: 'a',
        tags: [],
      })
      const c0 = `${note.id}:0`
      const c1 = `${note.id}:1`
      await reviewCard(ctx, c0, 3, 1000)
      await reviewCard(ctx, c1, 3, 1000)
      ctx.advance(60 * DAY)
      await saveSettings(ctx, { dailyGoal: { target: 20, orClearDue: true } })
      const { dayMark } = await reviewCard(ctx, c0, 3, 1000)
      expect(dayMark).not.toBeNull()
    })
  })

  it('(anti-objetivo) a nota dada não influencia DayMark nem studyDay', async () => {
    const run = async (rating: Rating, goal: DailyGoal) => {
      const { ctx, addCard } = await setup(goal)
      const ids = [await addCard('a'), await addCard('b'), await addCard('c')]
      const out = []
      for (const id of ids) {
        ctx.advance(1000)
        const r = await reviewCard(ctx, id, rating, 1000)
        out.push({ studyDay: r.log.studyDay, marked: r.dayMark?.studyDay ?? null })
      }
      const marks = (await ctx.db.dayMarks.toArray()).map((m) => [m.studyDay, m.goalMetAt])
      return { out, marks }
    }
    for (const goal of [
      { target: 3, orClearDue: false },
      { target: 20, orClearDue: true },
    ]) {
      const low = await run(1, goal)
      const high = await run(4, goal)
      expect(low).toEqual(high)
      expect(low.marks).toHaveLength(1)
    }
  })

  describe('(foco 3) virada às 04:00 em America/Sao_Paulo', () => {
    const originalTz = process.env.TZ
    afterEach(() => {
      if (originalTz === undefined) delete process.env.TZ
      else process.env.TZ = originalTz
    })

    // 2026-03-10 03:59 e 04:00 em São Paulo (UTC−3) = 06:59 e 07:00 UTC.
    const before = Date.UTC(2026, 2, 10, 6, 59, 0)
    const after = Date.UTC(2026, 2, 10, 7, 0, 0)

    for (const processTz of ['UTC', 'Asia/Tokyo', 'America/Los_Angeles']) {
      it(`03:59 cai no dia anterior e 04:00 no dia seguinte (TZ do processo: ${processTz})`, async () => {
        process.env.TZ = processTz
        const { ctx, addCard } = await setup({ target: 1, orClearDue: false }, before)
        const a = await addCard('a')
        const b = await addCard('b')
        const r1 = await reviewCard(ctx, a, 3, 1000)
        ctx.set(after)
        const r2 = await reviewCard(ctx, b, 3, 1000)
        expect(r1.log.studyDay).toBe('2026-03-09')
        expect(r2.log.studyDay).toBe('2026-03-10')
        expect(r1.dayMark?.studyDay).toBe('2026-03-09')
        expect(r2.dayMark?.studyDay).toBe('2026-03-10')
      })
    }

    it('o TZ do processo realmente muda o relógio local (sanidade do teste acima)', () => {
      process.env.TZ = 'Asia/Tokyo'
      const tokyo = new Date(before).getHours()
      process.env.TZ = 'America/Los_Angeles'
      const la = new Date(before).getHours()
      expect(tokyo).not.toBe(la)
    })
  })

  it('mudar a meta depois não cria DayMark para dias passados', async () => {
    const { ctx, addCard } = await setup({ target: 3, orClearDue: false })
    const a = await addCard('a')
    const b = await addCard('b')
    const c = await addCard('c')
    await reviewCard(ctx, a, 3, 1000)
    await reviewCard(ctx, b, 3, 1000)
    ctx.advance(DAY)
    await saveSettings(ctx, { dailyGoal: { target: 1, orClearDue: false } })
    expect(await ctx.db.dayMarks.count()).toBe(0)
    const { dayMark } = await reviewCard(ctx, c, 3, 1000)
    expect(dayMark?.studyDay).toBe('2026-01-06')
    expect((await ctx.db.dayMarks.toArray()).map((m) => m.studyDay)).toEqual(['2026-01-06'])
  })

  it('erros: cartão inexistente, inativo, duração e nota inválidas', async () => {
    const { ctx, addCard } = await setup()
    await expectDataError(reviewCard(ctx, 'nao-existe:0', 3, 1000), 'card_not_found')
    const id = await addCard()
    const row = await ctx.db.cardState.get(id)
    await deleteNote(ctx, row?.noteId as string)
    await expectDataError(reviewCard(ctx, id, 3, 1000), 'card_inactive')
    const live = await addCard('outro')
    await expect(reviewCard(ctx, live, 3, -1)).rejects.toBeInstanceOf(RangeError)
    await expect(reviewCard(ctx, live, 3, 1.5)).rejects.toBeInstanceOf(RangeError)
    await expect(reviewCard(ctx, live, 5 as Rating, 1000)).rejects.toBeInstanceOf(RangeError)
    expect(await ctx.db.reviewLogs.count()).toBe(0)
  })

  it('duração acima do int4 é limitada ao máximo (o servidor recusaria o log)', async () => {
    const { ctx, addCard } = await setup()
    const id = await addCard()
    const { log } = await reviewCard(ctx, id, 3, 3_000_000_000)
    expect(log.durationMs).toBe(2_147_483_647)
    expect((await ctx.db.reviewLogs.get(log.id))?.durationMs).toBe(2_147_483_647)
  })

  it('atomicidade: falha ao gravar o cardState não deixa ReviewLog', async () => {
    const { ctx, addCard } = await setup({ target: 1, orClearDue: false })
    const id = await addCard()
    vi.spyOn(ctx.db.cardState, 'put').mockRejectedValue(new Error('falha de disco'))
    await expect(reviewCard(ctx, id, 3, 1000)).rejects.toThrow('falha de disco')
    expect(await ctx.db.reviewLogs.count()).toBe(0)
    expect(await ctx.db.dayMarks.count()).toBe(0)
    expect((await ctx.db.cardState.get(id))?.isNew).toBe(true)
  })
})
