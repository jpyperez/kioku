import {
  applyReview,
  type CardMemory,
  countReviews,
  type DayMark,
  isGoalMet,
  LIMITS,
  newId,
  type Rating,
  type ReviewLog,
  toStudyDay,
} from '@kioku/core'
import { schedulerFor } from './cards'
import { type Ctx, LOCAL_USER_ID } from './ctx'
import { DataError } from './errors'
import { isBuriedBySibling, reviewedNotesMap } from './queue'
import { getSettings } from './settings'

const RATINGS: readonly number[] = [1, 2, 3, 4]

/**
 * Registra uma revisão: grava o `ReviewLog`, avança a memória do cartão e, se a meta do dia
 * foi atingida agora e o dia ainda não tem `DayMark`, grava um. Tudo numa transação.
 * A nota dada só alimenta o agendador: a meta conta revisões e "zerou os vencidos", nunca notas.
 * `dayMark` só vem preenchido quando esta chamada gravou um. `memory` é o estado novo do cartão
 * (a sessão usa para saber se ele segue em aprendizado e quando volta).
 */
export async function reviewCard(
  ctx: Ctx,
  cardId: string,
  rating: Rating,
  durationMs: number,
): Promise<{ log: ReviewLog; dayMark: DayMark | null; memory: CardMemory }> {
  if (!Number.isInteger(durationMs) || durationMs < 0) {
    throw new RangeError('A duração da revisão deve ser um inteiro maior ou igual a 0.')
  }
  if (!RATINGS.includes(rating)) {
    throw new RangeError('A nota da revisão deve ser 1, 2, 3 ou 4.')
  }
  const { db } = ctx
  return db.transaction('rw', [db.cardState, db.reviewLogs, db.dayMarks, db.settings], async () => {
    const row = await db.cardState.get(cardId)
    if (!row) throw new DataError('card_not_found', 'Cartão não encontrado.')
    if (!row.active) throw new DataError('card_inactive', 'Este cartão não está mais ativo.')

    const settings = await getSettings(ctx)
    const now = ctx.now()
    const studyDay = toStudyDay(now, settings.timezone, settings.dayRolloverHour)

    const log: ReviewLog = {
      id: newId(),
      userId: LOCAL_USER_ID,
      cardId,
      rating,
      reviewedAt: now,
      // Teto do int4 do servidor (um cartão aberto por ~25 dias): limita em vez de perder a nota.
      durationMs: Math.min(durationMs, LIMITS.int4Max),
      studyDay,
    }
    await db.reviewLogs.add(log)

    const memory = applyReview(schedulerFor(settings), row.memory, rating, now)
    await db.cardState.put({ ...row, memory, due: memory.due.getTime(), isNew: false })

    if ((await db.dayMarks.where('studyDay').equals(studyDay).count()) > 0) {
      return { log, dayMark: null, memory }
    }
    const todays = await db.reviewLogs.where('studyDay').equals(studyDay).toArray()
    const reviewCount = countReviews(todays, studyDay)
    const reviewedToday = reviewedNotesMap(todays)
    // Sem índice booleano (ver db.ts): faixa por `due` e filtro de active/isNew em memória.
    const stillDue = await db.cardState
      .where('due')
      .belowOrEqual(now)
      .filter((r) => r.active && !r.isNew && !isBuriedBySibling(r.id, r.noteId, reviewedToday))
      .count()
    if (!isGoalMet({ reviewCount, dueCleared: stillDue === 0 }, settings.dailyGoal)) {
      return { log, dayMark: null, memory }
    }
    const dayMark: DayMark = { id: newId(), userId: LOCAL_USER_ID, studyDay, goalMetAt: now }
    await db.dayMarks.add(dayMark)
    return { log, dayMark, memory }
  })
}
