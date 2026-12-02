import { cardStage, countReviews, type DailyGoal, type StudyDay, toStudyDay } from '@kioku/core'
import type { Ctx } from './ctx'
import { newBudgetLeft } from './queue'
import { getSettings } from './settings'

export interface DeckCounts {
  deckId: string
  name: string
  due: number
  /** Novos ativos do baralho, sem aplicar o orçamento diário. */
  newCards: number
  /** Cartões ativos do baralho (novos + em aprendizado + aprendidos). */
  total: number
  /** Em aprendizado: já estudados, mas ainda nos passos iniciais ou reaprendendo após um erro. */
  learning: number
  /** Aprendidos: já em revisão espaçada. */
  learned: number
}

export interface TodaySummary {
  studyDay: StudyDay
  reviewedToday: number
  goal: DailyGoal
  goalMet: boolean
  dueTotal: number
  /** min(novos totais, orçamento de novos que sobra hoje). */
  newToday: number
  estimatedMs: number
}

const DEFAULT_CARD_MS = 8000
const RECENT_LOGS = 200

export async function getDeckCounts(ctx: Ctx): Promise<DeckCounts[]> {
  const now = ctx.now()
  const [decks, rows, notes] = await Promise.all([
    ctx.db.decks.toArray(),
    ctx.db.cardState.toArray(),
    ctx.db.notes.toArray(),
  ])
  const liveNotes = new Set(notes.filter((n) => n.deletedAt === null).map((n) => n.id))
  const live = decks
    .filter((d) => d.deletedAt === null)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  return live.map((d) => {
    const mine = rows.filter((r) => r.deckId === d.id && r.active && liveNotes.has(r.noteId))
    return {
      deckId: d.id,
      name: d.name,
      due: mine.filter((r) => !r.isNew && r.due <= now).length,
      newCards: mine.filter((r) => r.isNew).length,
      total: mine.length,
      learning: mine.filter((r) => !r.isNew && cardStage(r.memory) === 'learning').length,
      learned: mine.filter((r) => !r.isNew && cardStage(r.memory) === 'learned').length,
    }
  })
}

export async function getTodaySummary(ctx: Ctx): Promise<TodaySummary> {
  const settings = await getSettings(ctx)
  const studyDay = toStudyDay(ctx.now(), settings.timezone, settings.dayRolloverHour)
  const [counts, budget, todays, mark, logs] = await Promise.all([
    getDeckCounts(ctx),
    newBudgetLeft(ctx),
    ctx.db.reviewLogs.where('studyDay').equals(studyDay).toArray(),
    ctx.db.dayMarks.where('studyDay').equals(studyDay).count(),
    ctx.db.reviewLogs.toArray(),
  ])
  const dueTotal = counts.reduce((s, c) => s + c.due, 0)
  const newTotal = counts.reduce((s, c) => s + c.newCards, 0)
  const newToday = Math.min(newTotal, budget)
  const recent = logs.sort((a, b) => b.reviewedAt - a.reviewedAt).slice(0, RECENT_LOGS)
  const avg =
    recent.length === 0
      ? DEFAULT_CARD_MS
      : recent.reduce((s, l) => s + l.durationMs, 0) / recent.length
  return {
    studyDay,
    reviewedToday: countReviews(todays, studyDay),
    goal: settings.dailyGoal,
    goalMet: mark > 0,
    dueTotal,
    newToday,
    estimatedMs: Math.round((dueTotal + newToday) * avg),
  }
}
