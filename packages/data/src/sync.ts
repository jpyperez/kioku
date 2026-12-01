import type { SyncChanges, SyncResponse, Wire } from '@kioku/core'
import { rebuildCardState } from './cards'
import { type Ctx, LOCAL_USER_ID } from './ctx'
import { appendOnlyChanges, lwwChanges, settingsChange } from './merge-table'
import { ackOutbox, captureSuppressed, listOutbox, type OutboxRow } from './outbox'

function stripUserId<T extends { userId: string }>(r: T): Wire<T> {
  const { userId: _userId, ...wire } = r
  return wire
}

const withLocalUser = <T extends object>(r: T): T & { userId: string } => ({
  ...r,
  userId: LOCAL_USER_ID,
})

/**
 * Lê até `limit` linhas da fila e carrega o registro atual de cada uma (sem `userId`).
 * Linha cujo registro não existe mais sai de `sent` e é removida da fila.
 */
export async function collectPush(
  ctx: Ctx,
  limit: number,
): Promise<{ changes: SyncChanges; sent: OutboxRow[] }> {
  const { db } = ctx
  const rows = await listOutbox(ctx, limit)
  const changes: SyncChanges = {
    decks: [],
    notes: [],
    reviewLogs: [],
    dayMarks: [],
    settings: null,
  }
  const sent: OutboxRow[] = []
  const orphans: OutboxRow[] = []

  for (const table of ['decks', 'notes', 'reviewLogs', 'dayMarks'] as const) {
    const mine = rows.filter((r) => r.table === table)
    const found = await db.table(table).bulkGet(mine.map((r) => r.id))
    for (const [i, row] of mine.entries()) {
      const rec = found[i]
      if (rec === undefined) {
        orphans.push(row)
        continue
      }
      sent.push(row)
      ;(changes[table] as unknown[]).push(stripUserId(rec))
    }
  }
  for (const row of rows.filter((r) => r.table === 'settings')) {
    const rec = await db.settings.get(LOCAL_USER_ID)
    if (rec === undefined) orphans.push(row)
    else {
      sent.push(row)
      changes.settings = stripUserId(rec)
    }
  }
  if (orphans.length > 0) await ackOutbox(ctx, orphans)
  return { changes, sent }
}

/**
 * Mescla a resposta do servidor com o banco (LWW / união), reescrevendo `userId` para o local,
 * sem enfileirar nada, grava o cursor e reconstrói `cardState` se algo mudou.
 * Não pode ser chamada dentro de uma transação do Dexie.
 */
export async function applyPull(ctx: Ctx, res: SyncResponse): Promise<{ changed: number }> {
  const { db } = ctx
  const c = res.changes
  return captureSuppressed(db, async () => {
    const decks = await lwwChanges(db.decks, c.decks.map(withLocalUser))
    const notes = await lwwChanges(db.notes, c.notes.map(withLocalUser))
    const reviewLogs = await appendOnlyChanges(db.reviewLogs, c.reviewLogs.map(withLocalUser))
    const dayMarks = await appendOnlyChanges(db.dayMarks, c.dayMarks.map(withLocalUser))
    const settings =
      c.settings === null ? null : await settingsChange(db.settings, withLocalUser(c.settings))

    await db.decks.bulkPut(decks)
    await db.notes.bulkPut(notes)
    await db.reviewLogs.bulkPut(reviewLogs)
    await db.dayMarks.bulkPut(dayMarks)
    if (settings !== null) await db.settings.put(settings)
    await db.meta.put({ key: 'syncCursor', value: res.nextCursor })

    const changed =
      decks.length +
      notes.length +
      reviewLogs.length +
      dayMarks.length +
      (settings === null ? 0 : 1)
    if (changed > 0) await rebuildCardState(ctx)
    return { changed }
  })
}

export async function getSyncState(ctx: Ctx): Promise<{
  accountId: string | null
  cursor: number
  lastSyncAt: number | null
  pending: number
}> {
  const { db } = ctx
  const [accountId, cursor, lastSyncAt, pending] = await Promise.all([
    db.meta.get('accountId'),
    db.meta.get('syncCursor'),
    db.meta.get('lastSyncAt'),
    db.outbox.count(),
  ])
  return {
    accountId: (accountId?.value as string | undefined) ?? null,
    cursor: (cursor?.value as number | undefined) ?? 0,
    lastSyncAt: (lastSyncAt?.value as number | undefined) ?? null,
    pending,
  }
}

/** Apaga os dados locais e o vínculo com a conta; mantém `deviceId`. */
export async function clearLocalData(ctx: Ctx): Promise<void> {
  const { db } = ctx
  await captureSuppressed(db, async () => {
    for (const t of [db.decks, db.notes, db.reviewLogs, db.dayMarks, db.settings, db.cardState]) {
      await t.clear()
    }
    await db.outbox.clear()
    await db.meta.bulkDelete(['accountId', 'syncCursor', 'lastSyncAt'])
  })
}
