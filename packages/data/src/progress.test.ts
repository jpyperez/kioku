import { addDays, type StudyDay } from '@kioku/core'
import { describe, expect, it } from 'vitest'
import { LOCAL_USER_ID } from './ctx'
import { getProgressSummary, PROGRESS_WEEKS } from './progress'
import { saveSettings } from './settings'
import { createTestCtx } from './test-utils'

const TODAY: StudyDay = '2026-01-20'

async function setup() {
  const ctx = createTestCtx()
  await saveSettings(ctx, {
    timezone: 'UTC',
    dayRolloverHour: 4,
    newPerDay: 20,
    dailyGoal: { target: 2, orClearDue: false },
  })
  ctx.set(Date.UTC(2026, 0, 20, 12, 0))
  /** Marca como cumpridos os dias em deslocamentos relativos a hoje (ex.: -1 = ontem). */
  const meet = async (offsets: number[]) => {
    for (const o of offsets) {
      const studyDay = addDays(TODAY, o)
      await ctx.db.dayMarks.put({
        id: `mark-${studyDay}`,
        userId: LOCAL_USER_ID,
        studyDay,
        goalMetAt: Date.UTC(2026, 0, 20, 12, 0) + o * 86_400_000,
      })
    }
  }
  const range = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => from + i)
  const logs = async (n: number) => {
    await ctx.db.reviewLogs.bulkAdd(
      Array.from({ length: n }, (_, i) => ({
        id: `log-${i}`,
        userId: LOCAL_USER_ID,
        cardId: 'card-1',
        rating: 3 as const,
        reviewedAt: Date.UTC(2026, 0, 19, 12, 0),
        durationMs: 1000,
        studyDay: '2026-01-19',
      })),
    )
  }
  return { ctx, meet, range, logs }
}

/** Status por studyDay, achatando a grade. */
const statusOf = (s: Awaited<ReturnType<typeof getProgressSummary>>, offset: number) =>
  s.weeks.flat().find((d) => d?.studyDay === addDays(TODAY, offset))?.status

describe('getProgressSummary', () => {
  it('sem dados', async () => {
    const { ctx } = await setup()
    const s = await getProgressSummary(ctx)
    expect(s.weeks).toHaveLength(PROGRESS_WEEKS)
    expect(s.weeks.every((w) => w.length === 7)).toBe(true)
    expect(statusOf(s, 0)).toBe('pending')
    expect(s).toMatchObject({ studyDay: TODAY, current: 0, longest: 0, totalReviews: 0 })
    expect(s.achievements).toHaveLength(6)
    expect(s.achievements.every((a) => !a.unlocked)).toBe(true)
  })

  it('domingo a sábado e dias futuros nulos', async () => {
    const { ctx } = await setup()
    const s = await getProgressSummary(ctx)
    expect(s.weeks.at(-1)?.map((d) => d?.studyDay ?? null)).toEqual([
      '2026-01-18',
      '2026-01-19',
      '2026-01-20',
      null,
      null,
      null,
      null,
    ])
    expect(s.weeks[0]?.[0]?.studyDay).toBe('2025-09-07')
  })

  it('dias cumpridos e protegidos', async () => {
    const { ctx, meet, range } = await setup()
    await meet(range(-14, -8))
    await meet(range(-6, -1))
    const s = await getProgressSummary(ctx)
    expect(statusOf(s, -7)).toBe('frozen')
    expect(statusOf(s, -8)).toBe('met')
    expect(statusOf(s, -6)).toBe('met')
    expect(statusOf(s, -15)).toBe('none')
    expect(statusOf(s, 0)).toBe('pending')
    expect(s.current).toBe(13)
  })

  it('quebra', async () => {
    const { ctx, meet, range } = await setup()
    await meet(range(-20, -14))
    const s = await getProgressSummary(ctx)
    expect(statusOf(s, -13)).toBe('frozen')
    expect(statusOf(s, -12)).toBe('missed')
    expect(s.current).toBe(0)
    expect(s.longest).toBe(7)
    expect(s.achievements.find((a) => a.id === 'streak-7')).toMatchObject({
      unlocked: true,
      value: 7,
    })
  })

  it('total de revisões', async () => {
    const { ctx, logs } = await setup()
    await logs(1000)
    const s = await getProgressSummary(ctx)
    expect(s.totalReviews).toBe(1000)
    expect(s.achievements.find((a) => a.id === 'reviews-1000')).toMatchObject({
      unlocked: true,
      value: 1000,
    })
    expect(s.achievements.find((a) => a.id === 'reviews-10000')).toMatchObject({
      unlocked: false,
      value: 1000,
    })
  })

  it('hoje cumprido', async () => {
    const { ctx, meet } = await setup()
    await meet([-2, -1, 0])
    const s = await getProgressSummary(ctx)
    expect(statusOf(s, 0)).toBe('met')
    expect(s.current).toBe(3)
  })

  it('retenção e carga prevista', async () => {
    const { ctx } = await setup()
    // 25 cartões: 1ª revisão há 5 dias (não conta) e uma 2ª hoje; 5 delas foram "Errei".
    const rows = Array.from({ length: 25 }, (_, i) => i)
    await ctx.db.reviewLogs.bulkAdd(
      rows.flatMap((i) => [
        {
          id: `a${i}`,
          userId: LOCAL_USER_ID,
          cardId: `c${i}`,
          rating: 3 as const,
          reviewedAt: Date.UTC(2026, 0, 15, 12, 0),
          durationMs: 1000,
          studyDay: '2026-01-15',
        },
        {
          id: `b${i}`,
          userId: LOCAL_USER_ID,
          cardId: `c${i}`,
          rating: i < 5 ? (1 as const) : (3 as const),
          reviewedAt: Date.UTC(2026, 0, 20, 12, 0),
          durationMs: 1000,
          studyDay: '2026-01-20',
        },
      ]),
    )
    const base = {
      memory: {} as never,
      isNew: false,
      active: true,
      noteId: 'n',
      deckId: 'd',
      ordinal: 0,
    }
    const day = 86_400_000
    const now = ctx.now()
    await ctx.db.cardState.bulkAdd([
      { ...base, id: 'x1', due: now - 3 * day }, // atrasado
      { ...base, id: 'x2', due: now + 2 * day },
      { ...base, id: 'x3', due: now + 20 * day },
      { ...base, id: 'x4', due: now + 60 * day }, // fora dos 30 dias
      { ...base, id: 'x5', due: now + day, isNew: true }, // novo: não conta
      { ...base, id: 'x6', due: now + day, active: false }, // inativo: não conta
    ])
    const s = await getProgressSummary(ctx)
    expect(s.retention).toEqual({ rate: 0.8, reviews: 25 })
    expect(s.upcoming).toEqual({ next7: 2, next30: 3 })
  })

  it('sequência: proteções em estoque, dias até a próxima e meta de hoje', async () => {
    const empty = await setup()
    expect(await getProgressSummary(empty.ctx)).toMatchObject({
      freezes: 0,
      nextFreezeIn: 7,
      goalMetToday: false,
    })

    const week = await setup()
    await week.meet(week.range(-6, 0)) // 7 dias seguidos, hoje incluído
    expect(await getProgressSummary(week.ctx)).toMatchObject({
      freezes: 1,
      nextFreezeIn: 21,
      goalMetToday: true,
    })
  })
})
