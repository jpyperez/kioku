import {
  cardsForNote,
  createScheduler,
  type Note,
  rebuildCardMemory,
  type Scheduler,
  type Settings,
} from '@kioku/core'
import type { Ctx } from './ctx'
import type { CardStateRow } from './db'
import { getSettings } from './settings'

/** `State.New` do ts-fsrs; o enum não é reexportado por `@kioku/core`. */
const STATE_NEW = 0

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
    const memory = rebuildCardMemory(scheduler, note.createdAt, logs)
    out.push({
      id: card.id,
      noteId: note.id,
      deckId: note.deckId,
      ordinal: card.ordinal,
      memory,
      due: memory.due.getTime(),
      isNew: memory.state === STATE_NEW,
      active: true,
    })
  }
  for (const row of existing) {
    if (wantedIds.has(row.id)) continue
    if (row.active || row.deckId !== note.deckId) {
      out.push({ ...row, deckId: note.deckId, active: false })
    }
  }
  if (out.length > 0) await db.cardState.bulkPut(out)
}
