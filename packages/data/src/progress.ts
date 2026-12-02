import {
  ACHIEVEMENT_CATALOG,
  type AchievementId,
  addDays,
  computeRetention,
  computeStreak,
  countUpcoming,
  evaluateAchievements,
  metDaysFromMarks,
  type Retention,
  type StudyDay,
  toStudyDay,
  type Upcoming,
} from '@kioku/core'
import type { Ctx } from './ctx'
import { getSettings } from './settings'
import type { WeekDayStatus } from './streak'

export const PROGRESS_WEEKS = 20

export interface ProgressDay {
  studyDay: StudyDay
  status: WeekDayStatus
}

export interface ProgressAchievement {
  id: AchievementId
  kind: 'streak' | 'reviews'
  threshold: number
  /** maior sequência (kind streak) ou total de revisões (kind reviews) */
  value: number
  unlocked: boolean
}

export interface ProgressSummary {
  studyDay: StudyDay
  current: number
  longest: number
  /** Proteções em estoque. */
  freezes: number
  /** Dias de meta cumprida que faltam para a próxima proteção. */
  nextFreezeIn: number
  /** A meta de hoje já foi cumprida (a chama fica acesa). */
  goalMetToday: boolean
  totalReviews: number
  /** PROGRESS_WEEKS colunas (semanas, domingo→sábado, a última contém hoje); cada coluna tem 7 células, `null` depois de hoje. */
  weeks: (ProgressDay | null)[][]
  achievements: ProgressAchievement[]
  /** Últimos 30 dias de estudo. */
  retention: Retention
  /** Cartões já agendados (ativos, não novos) que vencem em até 7 e 30 dias. */
  upcoming: Upcoming
}

function weekday(studyDay: StudyDay): number {
  const y = Number(studyDay.slice(0, 4))
  const m = Number(studyDay.slice(5, 7))
  const d = Number(studyDay.slice(8, 10))
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export async function getProgressSummary(ctx: Ctx): Promise<ProgressSummary> {
  const settings = await getSettings(ctx)
  const today = toStudyDay(ctx.now(), settings.timezone, settings.dayRolloverHour)
  const met = metDaysFromMarks(await ctx.db.dayMarks.toArray())
  const state = computeStreak(met, today)
  const totalReviews = await ctx.db.reviewLogs.count()

  const start = addDays(addDays(today, -weekday(today)), -(PROGRESS_WEEKS - 1) * 7)
  const weeks = Array.from({ length: PROGRESS_WEEKS }, (_, w) =>
    Array.from({ length: 7 }, (_, i): ProgressDay | null => {
      const studyDay = addDays(start, w * 7 + i)
      if (studyDay > today) return null
      const status: WeekDayStatus =
        state.days.get(studyDay) ?? (studyDay === today ? 'pending' : 'none')
      return { studyDay, status }
    }),
  )

  const unlocked = new Set(evaluateAchievements({ longestStreak: state.longest, totalReviews }))
  const achievements = ACHIEVEMENT_CATALOG.map(
    ({ id, kind, threshold }): ProgressAchievement => ({
      id,
      kind,
      threshold,
      value: kind === 'streak' ? state.longest : totalReviews,
      unlocked: unlocked.has(id),
    }),
  )

  const retention = computeRetention(await ctx.db.reviewLogs.toArray(), today)
  const dueDays = (await ctx.db.cardState.toArray())
    .filter((r) => r.active && !r.isNew)
    .map((r) => toStudyDay(r.due, settings.timezone, settings.dayRolloverHour))
  const upcoming = countUpcoming(dueDays, today)

  return {
    studyDay: today,
    current: state.current,
    longest: state.longest,
    freezes: state.freezes,
    nextFreezeIn: state.nextFreezeAt - state.progressToNext,
    goalMetToday: state.days.get(today) === 'met',
    totalReviews,
    weeks,
    achievements,
    retention,
    upcoming,
  }
}
