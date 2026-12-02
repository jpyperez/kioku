import {
  addDays,
  computeStreak,
  type DayStatus,
  metDaysFromMarks,
  type StudyDay,
  toStudyDay,
} from '@kioku/core'
import type { Ctx } from './ctx'
import { getSettings } from './settings'

export type WeekDayStatus = DayStatus | 'none'
export type StreakNotice = { kind: 'frozen'; days: number } | { kind: 'broken' }

export interface StreakSummary {
  studyDay: StudyDay
  /** Sequência em vigor (inclui hoje se cumprido). */
  current: number
  /** Sequência sem contar hoje (N-1 na celebração). */
  before: number
  goalMetToday: boolean
  /** Proteções em estoque (já ganhas e ainda não usadas). */
  freezes: number
  /** Dias de meta cumprida que faltam para ganhar a próxima proteção (hoje conta se cumprido). */
  nextFreezeIn: number
  notice: StreakNotice | null
  /** 7 dias terminando hoje (o último é hoje). */
  week: { studyDay: StudyDay; status: WeekDayStatus }[]
}

export async function getStreakSummary(ctx: Ctx): Promise<StreakSummary> {
  const settings = await getSettings(ctx)
  const today = toStudyDay(ctx.now(), settings.timezone, settings.dayRolloverHour)
  const met = metDaysFromMarks(await ctx.db.dayMarks.toArray())
  const state = computeStreak(met, today)

  const metBefore = new Set(met)
  metBefore.delete(today)
  const before = computeStreak(metBefore, today).current

  const goalMetToday = met.has(today)

  let notice: StreakNotice | null = null
  if (!goalMetToday) {
    const yesterday = addDays(today, -1)
    const status = state.days.get(yesterday)
    if (status === 'frozen') {
      let days = 0
      for (let d = yesterday; state.days.get(d) === 'frozen'; d = addDays(d, -1)) days++
      notice = { kind: 'frozen', days }
    } else if (status === 'missed') {
      notice = { kind: 'broken' }
    }
  }

  const week = Array.from({ length: 7 }, (_, i) => {
    const studyDay = addDays(today, i - 6)
    const status: WeekDayStatus =
      state.days.get(studyDay) ?? (studyDay === today ? 'pending' : 'none')
    return { studyDay, status }
  })

  return {
    studyDay: today,
    current: state.current,
    before,
    goalMetToday,
    freezes: state.freezes,
    nextFreezeIn: state.nextFreezeAt - state.progressToNext,
    notice,
    week,
  }
}
