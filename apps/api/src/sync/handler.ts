import {
  canonicalStringify,
  type DayMark,
  type Deck,
  mergeAppendOnly,
  mergeRecord,
  type Note,
  type ReviewLog,
  type Settings,
  type SyncChanges,
  type SyncRequest,
  type SyncResponse,
  type Wire,
} from '@kioku/core'
import { and, asc, eq, gt, sql } from 'drizzle-orm'
import type { Db } from '../db/client'
import { dayMarks, decks, notes, reviewLogs, settings } from '../db/schema'

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

export const DEFAULT_PAGE_SIZE = 500

const nextSeq = sql`nextval('sync_seq')`

const toDeck = (r: typeof decks.$inferSelect): Wire<Deck> => ({
  id: r.id,
  name: r.name,
  position: r.position,
  scratchpad: r.scratchpad,
  updatedAt: r.updatedAt,
  deletedAt: r.deletedAt,
})

const toNote = (r: typeof notes.$inferSelect): Wire<Note> => ({
  id: r.id,
  deckId: r.deckId,
  type: r.type,
  front: r.front,
  back: r.back,
  tags: r.tags,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
  deletedAt: r.deletedAt,
})

const toReviewLog = (r: typeof reviewLogs.$inferSelect): Wire<ReviewLog> => ({
  id: r.id,
  cardId: r.cardId,
  rating: r.rating,
  reviewedAt: r.reviewedAt,
  durationMs: r.durationMs,
  studyDay: r.studyDay,
})

const toDayMark = (r: typeof dayMarks.$inferSelect): Wire<DayMark> => ({
  id: r.id,
  studyDay: r.studyDay,
  goalMetAt: r.goalMetAt,
})

const toSettings = (r: typeof settings.$inferSelect): Wire<Settings> => ({
  timezone: r.timezone,
  dayRolloverHour: r.dayRolloverHour,
  dailyGoal: r.dailyGoal,
  targetRetention: r.targetRetention,
  newPerDay: r.newPerDay,
  fsrsParams: r.fsrsParams ?? null,
  reminderAt: r.reminderAt,
  updatedAt: r.updatedAt,
})

/** Conflito no mesmo id de tabela só de inclusão: fica o de maior serialização canônica. */
function pickAppendOnly<T extends { id: string }>(a: T, b: T): T {
  return mergeAppendOnly([a], [b])[0] ?? a
}

/**
 * Mescla `incoming` com a linha atual (já travada por `read`) e grava só se o resultado difere
 * do que está guardado; só então consome um `seq` novo.
 */
async function mergeOne<W>(
  incoming: W,
  read: () => Promise<W | undefined>,
  merge: (a: W, b: W) => W,
  write: (w: W) => Promise<unknown>,
): Promise<void> {
  const current = await read()
  const merged = current === undefined ? incoming : merge(current, incoming)
  if (current !== undefined && canonicalStringify(merged) === canonicalStringify(current)) return
  await write(merged)
}

async function push(tx: Tx, userId: string, changes: SyncChanges): Promise<void> {
  for (const rec of changes.decks) {
    await mergeOne(
      rec,
      async () => {
        const [r] = await tx
          .select()
          .from(decks)
          .where(and(eq(decks.userId, userId), eq(decks.id, rec.id)))
          .for('update')
        return r && toDeck(r)
      },
      mergeRecord,
      (w) =>
        tx
          .insert(decks)
          .values({ ...w, userId, seq: nextSeq })
          .onConflictDoUpdate({ target: [decks.userId, decks.id], set: { ...w, seq: nextSeq } }),
    )
  }
  for (const rec of changes.notes) {
    await mergeOne(
      rec,
      async () => {
        const [r] = await tx
          .select()
          .from(notes)
          .where(and(eq(notes.userId, userId), eq(notes.id, rec.id)))
          .for('update')
        return r && toNote(r)
      },
      mergeRecord,
      (w) =>
        tx
          .insert(notes)
          .values({ ...w, userId, seq: nextSeq })
          .onConflictDoUpdate({ target: [notes.userId, notes.id], set: { ...w, seq: nextSeq } }),
    )
  }
  for (const rec of changes.reviewLogs) {
    await mergeOne(
      rec,
      async () => {
        const [r] = await tx
          .select()
          .from(reviewLogs)
          .where(and(eq(reviewLogs.userId, userId), eq(reviewLogs.id, rec.id)))
          .for('update')
        return r && toReviewLog(r)
      },
      pickAppendOnly,
      (w) =>
        tx
          .insert(reviewLogs)
          .values({ ...w, userId, seq: nextSeq })
          .onConflictDoUpdate({
            target: [reviewLogs.userId, reviewLogs.id],
            set: { ...w, seq: nextSeq },
          }),
    )
  }
  for (const rec of changes.dayMarks) {
    await mergeOne(
      rec,
      async () => {
        const [r] = await tx
          .select()
          .from(dayMarks)
          .where(and(eq(dayMarks.userId, userId), eq(dayMarks.id, rec.id)))
          .for('update')
        return r && toDayMark(r)
      },
      pickAppendOnly,
      (w) =>
        tx
          .insert(dayMarks)
          .values({ ...w, userId, seq: nextSeq })
          .onConflictDoUpdate({
            target: [dayMarks.userId, dayMarks.id],
            set: { ...w, seq: nextSeq },
          }),
    )
  }
  if (changes.settings !== null) {
    await mergeOne(
      changes.settings,
      async () => {
        const [r] = await tx
          .select()
          .from(settings)
          .where(eq(settings.userId, userId))
          .for('update')
        return r && toSettings(r)
      },
      mergeRecord,
      (w) =>
        tx
          .insert(settings)
          .values({ ...w, userId, seq: nextSeq })
          .onConflictDoUpdate({ target: settings.userId, set: { ...w, seq: nextSeq } }),
    )
  }
}

/**
 * Linhas com `seq > cursor`, em ordem de `seq` através das cinco tabelas, até `pageSize`.
 * Cada tabela traz até `pageSize + 1` linhas: a união contém as `pageSize + 1` primeiras globais,
 * o que basta para montar a página e saber se sobra algo.
 */
async function pull(
  tx: Tx,
  userId: string,
  cursor: number,
  pageSize: number,
): Promise<{ changes: SyncChanges; nextCursor: number; hasMore: boolean }> {
  const limit = pageSize + 1
  // Em sequência: a transação usa uma única conexão.
  const d = await tx
    .select()
    .from(decks)
    .where(and(eq(decks.userId, userId), gt(decks.seq, cursor)))
    .orderBy(asc(decks.seq))
    .limit(limit)
  const n = await tx
    .select()
    .from(notes)
    .where(and(eq(notes.userId, userId), gt(notes.seq, cursor)))
    .orderBy(asc(notes.seq))
    .limit(limit)
  const r = await tx
    .select()
    .from(reviewLogs)
    .where(and(eq(reviewLogs.userId, userId), gt(reviewLogs.seq, cursor)))
    .orderBy(asc(reviewLogs.seq))
    .limit(limit)
  const m = await tx
    .select()
    .from(dayMarks)
    .where(and(eq(dayMarks.userId, userId), gt(dayMarks.seq, cursor)))
    .orderBy(asc(dayMarks.seq))
    .limit(limit)
  const s = await tx
    .select()
    .from(settings)
    .where(and(eq(settings.userId, userId), gt(settings.seq, cursor)))

  const changes: SyncChanges = {
    decks: [],
    notes: [],
    reviewLogs: [],
    dayMarks: [],
    settings: null,
  }
  const rows: { seq: number; add: () => void }[] = [
    ...d.map((x) => ({ seq: x.seq, add: () => changes.decks.push(toDeck(x)) })),
    ...n.map((x) => ({ seq: x.seq, add: () => changes.notes.push(toNote(x)) })),
    ...r.map((x) => ({ seq: x.seq, add: () => changes.reviewLogs.push(toReviewLog(x)) })),
    ...m.map((x) => ({ seq: x.seq, add: () => changes.dayMarks.push(toDayMark(x)) })),
    ...s.map((x) => ({
      seq: x.seq,
      add: () => {
        changes.settings = toSettings(x)
      },
    })),
  ].sort((a, b) => a.seq - b.seq)

  const page = rows.slice(0, pageSize)
  for (const row of page) row.add()
  return {
    changes,
    nextCursor: page.at(-1)?.seq ?? cursor,
    hasMore: rows.length > pageSize,
  }
}

/**
 * Aplica o push e devolve uma página do pull, numa única transação.
 *
 * O lock consultivo por usuário serializa os syncs da mesma conta: assim a ordem de `seq` é a
 * ordem de commit e o cliente não pula linhas confirmadas fora de ordem (design §5.2).
 *
 * O `userId` vem sempre da sessão (argumento), nunca do corpo.
 */
export function applySync(
  db: Db,
  userId: string,
  req: SyncRequest,
  pageSize = DEFAULT_PAGE_SIZE,
): Promise<SyncResponse> {
  return db.transaction(async (tx) => {
    // Nota para revisão: o PGlite serializa as transações, então o teste de concorrência prova
    // apenas a ausência de perda, não o efeito deste lock num Postgres real.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`)
    await push(tx, userId, req.changes)
    const page = await pull(tx, userId, req.cursor, pageSize)
    return { accountId: userId, ...page }
  })
}
