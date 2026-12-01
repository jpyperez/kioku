import { addDays, daysBetween } from './study-day'
import type { StudyDay } from './types'

export type DayStatus = 'met' | 'frozen' | 'missed' | 'pending'

export interface StreakState {
  current: number
  longest: number
  freezes: number
  earnedSinceBreak: number
  progressToNext: number
  nextFreezeAt: number
  days: Map<StudyDay, DayStatus>
}

export function freezeRequirement(n: number): number {
  return 7 * 3 ** (n - 1)
}

export function computeStreak(metDays: Set<StudyDay>, today: StudyDay): StreakState {
  const relevant = [...metDays].filter((d) => d <= today).sort()
  const days = new Map<StudyDay, DayStatus>()
  let current = 0
  let longest = 0
  let freezes = 0
  let earned = 0
  let progress = 0

  const first = relevant[0]
  if (first !== undefined) {
    const span = daysBetween(first, today)
    for (let i = 0; i <= span; i++) {
      const d = addDays(first, i)
      if (metDays.has(d)) {
        current++
        progress++
        days.set(d, 'met')
        if (progress === freezeRequirement(earned + 1)) {
          freezes++
          earned++
          progress = 0
        }
      } else if (d === today) {
        days.set(d, 'pending')
      } else if (freezes > 0) {
        freezes--
        days.set(d, 'frozen')
      } else {
        current = 0
        freezes = 0
        earned = 0
        progress = 0
        days.set(d, 'missed')
      }
      longest = Math.max(longest, current)
    }
  }

  return {
    current,
    longest,
    freezes,
    earnedSinceBreak: earned,
    progressToNext: progress,
    nextFreezeAt: freezeRequirement(earned + 1),
    days,
  }
}
