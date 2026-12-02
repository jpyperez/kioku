import {
  cardsForNote,
  createScheduler,
  type Note,
  type ReviewLog,
  rebuildCardMemory,
  type Scheduler,
  type Settings,
} from '@kioku/core'
import type { Ctx } from './ctx'
import type { CardStateRow } from './db'
import { getSettings } from './settings'

/** `State.New` do ts-fsrs; o enum não é reexportado por `@kioku/core`. */
const STATE_NEW = 0

const lastReview = (r: CardStateRow): number | null => r.memory.last_review?.getTime() ?? null

export function schedulerFor(s: Settings): Scheduler {
  return createScheduler({ targetRetention: s.targetRetention, params: s.fsrsParams })
}

/**
 * Tabelas de toda escrita de nota + cartões. Transações aninhadas do Dexie exigem que a
 * transação externa inclua estas tabelas, em modo 'rw'.
 */
export function noteWriteTables(ctx: Ctx) {
  const { db } = ctx
  return [db.decks, db.notes, db.cardState, db.reviewLogs, db.settings]
}

/** Linha de `cardState` com a memória reconstruída a partir dos logs do cartão. */
function buildRow(
  scheduler: Scheduler,
  note: Note,
  ordinal: number,
  id: string,
  logs: ReviewLog[],
  active: boolean,
): CardStateRow {
  const memory = rebuildCardMemory(scheduler, note.createdAt, logs)
  return {
    id,
    noteId: note.id,
    deckId: note.deckId,
    ordinal,
    memory,
    due: memory.due.getTime(),
    isNew: memory.state === STATE_NEW,
    active,
  }
}

/**
 * Alinha as linhas de `cardState` da nota aos cartões que ela deriva. Linhas nunca são apagadas:
 * ordinais que somem (ou nota apagada) ficam `active = false`; ordinais sem linha são criados
 * reconstruindo a memória a partir dos `ReviewLog`s, o que recupera o histórico.
 * Chamar dentro de uma transação que inclua cardState, reviewLogs e settings.
 */
export async function reconcileNoteCards(ctx: Ctx, note: Note): Promise<void> {
  const { db } = ctx
  const existing = await db.cardState.where('noteId').equals(note.id).toArray()
  const byId = new Map(existing.map((r) => [r.id, r]))
  const wanted = note.deletedAt === null ? cardsForNote(note) : []
  const wantedIds = new Set(wanted.map((c) => c.id))
  const out: CardStateRow[] = []
  let scheduler: Scheduler | undefined

  for (const card of wanted) {
    const row = byId.get(card.id)
    if (row) {
      if (!row.active || row.deckId !== note.deckId) {
        out.push({ ...row, deckId: note.deckId, active: true })
      }
      continue
    }
    scheduler ??= schedulerFor(await getSettings(ctx))
    const logs = await db.reviewLogs.where('cardId').equals(card.id).toArray()
    out.push(buildRow(scheduler, note, card.ordinal, card.id, logs, true))
  }
  for (const row of existing) {
    if (wantedIds.has(row.id)) continue
    if (row.active || row.deckId !== note.deckId) {
      out.push({ ...row, deckId: note.deckId, active: false })
    }
  }
  if (out.length > 0) await db.cardState.bulkPut(out)
}

/**
 * Reconstrói o cache `cardState` do zero a partir das notas e do log de revisões, numa única
 * transação. Cria uma linha por ordinal de cada nota (inclusive apagadas, `active = false`);
 * `active` exige nota viva e baralho existente e não apagado. Logs sem ordinal correspondente
 * ficam intactos e sem linha. Idempotente.
 */
export async function rebuildCardState(ctx: Ctx): Promise<{ cards: number }> {
  const { db } = ctx
  return db.transaction('rw', noteWriteTables(ctx), async () => {
    const scheduler = schedulerFor(await getSettings(ctx))
    // Cartão cujo histórico não mudou mantém a `due` já agendada: trocar os pesos (o servidor os
    // otimiza) refaz a memória, mas nada muda de hoje para amanhã. Revisão nova no log, nota nova
    // ou linha ausente usam a `due` reconstruída.
    const old = new Map<string, CardStateRow>()
    await db.cardState.each((r) => void old.set(r.id, r))
    const liveDecks = new Set(
      (await db.decks.toArray()).filter((d) => d.deletedAt === null).map((d) => d.id),
    )
    const logsByCard = new Map<string, ReviewLog[]>()
    await db.reviewLogs.each((l) => {
      const list = logsByCard.get(l.cardId)
      if (list) list.push(l)
      else logsByCard.set(l.cardId, [l])
    })
    const rows: CardStateRow[] = []
    for (const note of await db.notes.toArray()) {
      const active = note.deletedAt === null && liveDecks.has(note.deckId)
      for (const card of cardsForNote(note)) {
        rows.push(
          buildRow(scheduler, note, card.ordinal, card.id, logsByCard.get(card.id) ?? [], active),
        )
      }
    }
    for (const r of rows) {
      const prev = old.get(r.id)
      // Mesmo histórico = mesma última revisão e mesmo número de revisões: uma revisão mais antiga
      // vinda de outro aparelho não muda a última, mas muda `reps`.
      const sameHistory =
        prev && lastReview(prev) === lastReview(r) && prev.memory.reps === r.memory.reps
      if (prev && sameHistory && !r.isNew && !prev.isNew) r.due = prev.due
    }
    await db.cardState.clear()
    await db.cardState.bulkAdd(rows)
    return { cards: rows.length }
  })
}
