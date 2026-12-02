import { formatInterval, previewIntervals, type Rating, renderCard, toStudyDay } from '@kioku/core'
import { schedulerFor } from './cards'
import type { Ctx } from './ctx'
import type { CardStateRow } from './db'
import { DataError } from './errors'
import { getSettings } from './settings'

export interface QueueItem {
  cardId: string
  noteId: string
  deckId: string
  ordinal: number
  isNew: boolean
  due: number
}

/** Orçamento de novos que sobra hoje (global): newPerDay − cartões cuja 1ª revisão foi hoje. */
export async function newBudgetLeft(ctx: Ctx): Promise<number> {
  const s = await getSettings(ctx)
  const today = toStudyDay(ctx.now(), s.timezone, s.dayRolloverHour)
  const todays = await ctx.db.reviewLogs.where('studyDay').equals(today).toArray()
  const cardIds = [...new Set(todays.map((l) => l.cardId))]
  let used = 0
  for (const cardId of cardIds) {
    const logs = await ctx.db.reviewLogs.where('cardId').equals(cardId).toArray()
    const first = logs.reduce((a, b) => (b.reviewedAt < a.reviewedAt ? b : a))
    if (first.studyDay === today) used += 1
  }
  return Math.max(0, s.newPerDay - used)
}

/** Embaralha uma cópia (Fisher-Yates); `random` devolve um número em [0, 1). */
function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const a = out[i] as T
    out[i] = out[j] as T
    out[j] = a
  }
  return out
}

/**
 * Fila do estudo: vencidos primeiro, na ordem do espaçamento (mais atrasado antes); depois os
 * novos, em ordem aleatória. O sorteio vale também para QUAIS novos entram quando há mais novos
 * que o orçamento do dia (`more` soma mais um lote de newPerDay). Calculada uma vez por sessão de estudo, então a ordem não muda no meio.
 */
export async function getQueue(
  ctx: Ctx,
  opts: { deckId?: string; random?: () => number; more?: boolean } = {},
): Promise<QueueItem[]> {
  const now = ctx.now()
  const [rows, notes, decks] = await Promise.all([
    ctx.db.cardState.toArray(),
    ctx.db.notes.toArray(),
    ctx.db.decks.toArray(),
  ])
  const liveDecks = new Set(decks.filter((d) => d.deletedAt === null).map((d) => d.id))
  const liveNotes = new Map(notes.filter((n) => n.deletedAt === null).map((n) => [n.id, n]))
  const usable = rows.filter(
    (r) =>
      r.active &&
      liveNotes.has(r.noteId) &&
      liveDecks.has(r.deckId) &&
      (opts.deckId === undefined || r.deckId === opts.deckId),
  )
  const item = (r: CardStateRow): QueueItem => ({
    cardId: r.id,
    noteId: r.noteId,
    deckId: r.deckId,
    ordinal: r.ordinal,
    isNew: r.isNew,
    due: r.due,
  })
  const due = usable
    .filter((r) => !r.isNew && r.due <= now)
    .sort((a, b) => a.due - b.due || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  // `more`: o usuário quer passar do limite do dia; entra mais um lote de newPerDay novos.
  const budget = (await newBudgetLeft(ctx)) + (opts.more ? (await getSettings(ctx)).newPerDay : 0)
  const created = (r: CardStateRow) => liveNotes.get(r.noteId)?.createdAt ?? 0
  const newCards = usable
    .filter((r) => r.isNew)
    .sort(
      (a, b) =>
        created(a) - created(b) || a.noteId.localeCompare(b.noteId) || a.ordinal - b.ordinal,
    )
  const fresh = shuffled(newCards, opts.random ?? Math.random).slice(0, budget)
  return [...due, ...fresh].map(item)
}

async function activeCard(ctx: Ctx, cardId: string): Promise<CardStateRow> {
  const row = await ctx.db.cardState.get(cardId)
  if (!row) throw new DataError('card_not_found', 'Cartão não encontrado.')
  if (!row.active) throw new DataError('card_inactive', 'Este cartão não está mais ativo.')
  return row
}

export async function getCardView(
  ctx: Ctx,
  cardId: string,
): Promise<{
  front: string
  back: string
  deckId: string
  isNew: boolean
  /** Nota do registro de revisão mais recente deste cartão; ausente se nunca foi revisado. */
  lastRating?: Rating
}> {
  const row = await activeCard(ctx, cardId)
  const note = await ctx.db.notes.get(row.noteId)
  if (!note || note.deletedAt !== null) {
    throw new DataError('card_inactive', 'Este cartão não está mais ativo.')
  }
  const { front, back } = renderCard(note, row.ordinal)
  const logs = await ctx.db.reviewLogs.where('cardId').equals(cardId).toArray()
  const last = logs.reduce<(typeof logs)[number] | undefined>(
    (a, l) => (!a || l.reviewedAt > a.reviewedAt ? l : a),
    undefined,
  )
  return {
    front,
    back,
    deckId: row.deckId,
    isNew: row.isNew,
    ...(last ? { lastRating: last.rating } : {}),
  }
}

export async function previewCardIntervals(
  ctx: Ctx,
  cardId: string,
): Promise<Record<Rating, { ms: number; label: string }>> {
  const row = await activeCard(ctx, cardId)
  const scheduler = schedulerFor(await getSettings(ctx))
  const ms = previewIntervals(scheduler, row.memory, ctx.now())
  const out = (r: Rating) => ({ ms: ms[r], label: formatInterval(ms[r]) })
  return { 1: out(1), 2: out(2), 3: out(3), 4: out(4) }
}
