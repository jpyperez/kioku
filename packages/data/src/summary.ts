import { cardStage, countReviews, type DailyGoal, type StudyDay, toStudyDay } from '@kioku/core'
import type { Ctx } from './ctx'
import { compareDecks } from './decks'
import { isBuriedBySibling, newBudgetLeft, reviewedNotesMap } from './queue'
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
  /** Quando o próximo cartão ainda não vencido vence (ms), ou null se não há. */
  nextDue: number | null
}

export interface TodaySummary {
  studyDay: StudyDay
  reviewedToday: number
  goal: DailyGoal
  goalMet: boolean
  /** Limite diário de novos configurado (0 = não estudar novos). */
  newPerDay: number
  dueTotal: number
  /** min(novos totais, orçamento de novos que sobra hoje). */
  newToday: number
  estimatedMs: number
}

const DEFAULT_CARD_MS = 8000
const RECENT_LOGS = 200

export async function getDeckCounts(ctx: Ctx): Promise<DeckCounts[]> {
  const now = ctx.now()
  const settings = await getSettings(ctx)
  const studyDay = toStudyDay(now, settings.timezone, settings.dayRolloverHour)
  const [decks, rows, notes, todaysLogs] = await Promise.all([
    ctx.db.decks.toArray(),
    ctx.db.cardState.toArray(),
    ctx.db.notes.toArray(),
    ctx.db.reviewLogs.where('studyDay').equals(studyDay).toArray(),
  ])
  const reviewedToday = reviewedNotesMap(todaysLogs)
  const liveNotes = new Set(notes.filter((n) => n.deletedAt === null).map((n) => n.id))
  const live = decks.filter((d) => d.deletedAt === null).sort(compareDecks)
  return live.map((d) => {
    const mine = rows.filter((r) => r.deckId === d.id && r.active && liveNotes.has(r.noteId))
    const dueNotes = new Set(
      mine
        .filter(
          (r) => !r.isNew && r.due <= now && !isBuriedBySibling(r.id, r.noteId, reviewedToday),
        )
        .map((r) => r.noteId),
    )
    return {
      deckId: d.id,
      name: d.name,
      due: dueNotes.size,
      newCards: mine.filter((r) => r.isNew).length,
      total: mine.length,
      learning: mine.filter((r) => !r.isNew && cardStage(r.memory) === 'learning').length,
      learned: mine.filter((r) => !r.isNew && cardStage(r.memory) === 'learned').length,
      nextDue: mine.reduce<number | null>(
        (min, r) => (!r.isNew && r.due > now && (min === null || r.due < min) ? r.due : min),
        null,
      ),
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
    newPerDay: settings.newPerDay,
    dueTotal,
    newToday,
    estimatedMs: Math.round((dueTotal + newToday) * avg),
  }
}

/** Por nota do baralho: quando vence o cartão mais próximo (só já estudados). Nota só com novos fica de fora. */
export async function getNoteNextDue(ctx: Ctx, deckId: string): Promise<Map<string, number>> {
  const rows = await ctx.db.cardState.where('deckId').equals(deckId).toArray()
  const out = new Map<string, number>()
  for (const r of rows) {
    if (!r.active || r.isNew) continue
    const cur = out.get(r.noteId)
    if (cur === undefined || r.due < cur) out.set(r.noteId, r.due)
  }
  return out
}
