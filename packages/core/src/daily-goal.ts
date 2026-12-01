import type { DailyGoal, DayMark, ReviewLog, StudyDay } from './types'

export function countReviews(logs: ReviewLog[], day: StudyDay): number {
  const ids = new Set<string>()
  for (const log of logs) {
    if (log.studyDay === day) ids.add(log.id)
  }
  return ids.size
}

export function isGoalMet(
  input: { reviewCount: number; dueCleared: boolean },
  goal: DailyGoal,
): boolean {
  if (input.reviewCount >= goal.target) return true
  return goal.orClearDue && input.dueCleared && input.reviewCount >= 1
}

export function metDaysFromMarks(marks: DayMark[]): Set<StudyDay> {
  return new Set(marks.map((mark) => mark.studyDay))
}
