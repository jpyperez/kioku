import { addDays, type StudyDay } from '@kioku/core'
import { describe, expect, it } from 'vitest'
import { LOCAL_USER_ID } from './ctx'
import { saveSettings } from './settings'
import { getStreakSummary } from './streak'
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
  return { ctx, meet, range }
}

describe('getStreakSummary', () => {
  it('sem nenhum DayMark: current 0, before 0, sem aviso, week de 7 dias com hoje pending e o resto none', async () => {
    const { ctx } = await setup()
    const s = await getStreakSummary(ctx)
    expect(s.studyDay).toBe(TODAY)
    expect(s.current).toBe(0)
    expect(s.before).toBe(0)
    expect(s.goalMetToday).toBe(false)
    expect(s.notice).toBeNull()
    expect(s.week).toHaveLength(7)
    expect(s.week.at(-1)).toEqual({ studyDay: TODAY, status: 'pending' })
    expect(s.week.slice(0, 6).every((d) => d.status === 'none')).toBe(true)
  })

  it('3 dias cumpridos até ontem, hoje não: current 3, before 3, goalMetToday false, notice null', async () => {
    const { ctx, meet } = await setup()
    await meet([-3, -2, -1])
    const s = await getStreakSummary(ctx)
    expect(s).toMatchObject({ current: 3, before: 3, goalMetToday: false, notice: null })
    expect(s.week.slice(-4).map((d) => d.status)).toEqual(['met', 'met', 'met', 'pending'])
  })

  it('hoje cumprido: current 4, before 3, goalMetToday true', async () => {
    const { ctx, meet } = await setup()
    await meet([-3, -2, -1, 0])
    const s = await getStreakSummary(ctx)
    expect(s).toMatchObject({ current: 4, before: 3, goalMetToday: true, notice: null })
  })

  it('ontem protegido: notice {kind:"frozen", days:1}', async () => {
    const { ctx, meet, range } = await setup()
    await meet(range(-8, -2))
    const s = await getStreakSummary(ctx)
    expect(s.notice).toEqual({ kind: 'frozen', days: 1 })
    expect(s.week.at(-2)?.status).toBe('frozen')
    expect(s.current).toBe(7)
  })

  it('dois dias protegidos seguidos terminando ontem: notice {kind:"frozen", days:2}', async () => {
    const { ctx, meet, range } = await setup()
    await meet(range(-30, -3))
    const s = await getStreakSummary(ctx)
    expect(s.notice).toEqual({ kind: 'frozen', days: 2 })
  })

  it('freezes: estoque de proteções em vigor (0 sem nada; 1 após 7 dias; 0 depois de gasta)', async () => {
    const empty = await setup()
    expect((await getStreakSummary(empty.ctx)).freezes).toBe(0)

    const earned = await setup()
    await earned.meet(earned.range(-7, -1))
    expect((await getStreakSummary(earned.ctx)).freezes).toBe(1)

    const spent = await setup()
    await spent.meet(spent.range(-8, -2)) // ontem consome a única proteção
    expect((await getStreakSummary(spent.ctx)).freezes).toBe(0)
  })

  it('nextFreezeIn: dias de meta cumprida que faltam para a próxima proteção', async () => {
    const empty = await setup()
    expect((await getStreakSummary(empty.ctx)).nextFreezeIn).toBe(7)

    const three = await setup()
    await three.meet(three.range(-3, -1))
    expect((await getStreakSummary(three.ctx)).nextFreezeIn).toBe(4)

    // Após ganhar a 1ª (7 dias) a próxima exige 21; dois dias a mais já contam.
    const second = await setup()
    await second.meet(second.range(-9, -1))
    expect((await getStreakSummary(second.ctx)).nextFreezeIn).toBe(19)

    // Dia protegido não avança o progresso: 7 dias, falha (protegida), nada novo hoje.
    const frozen = await setup()
    await frozen.meet(frozen.range(-8, -2))
    expect((await getStreakSummary(frozen.ctx)).nextFreezeIn).toBe(21)
  })

  it('ontem perdido sem proteção: notice {kind:"broken"}, current 0', async () => {
    const { ctx, meet } = await setup()
    await meet([-4, -3])
    const s = await getStreakSummary(ctx)
    expect(s.notice).toEqual({ kind: 'broken' })
    expect(s.current).toBe(0)
  })

  it('hoje cumprido depois de quebra: notice null, current 1, before 0', async () => {
    const { ctx, meet } = await setup()
    await meet([-4, -3, 0])
    const s = await getStreakSummary(ctx)
    expect(s).toMatchObject({ notice: null, current: 1, before: 0 })
  })

  it('virada do dia: às 03:00 UTC com rollover 4 ainda é o dia anterior', async () => {
    const { ctx } = await setup()
    ctx.set(Date.UTC(2026, 0, 5, 3, 0))
    const s = await getStreakSummary(ctx)
    expect(s.studyDay).toBe('2026-01-04')
  })
})
