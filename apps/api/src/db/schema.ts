import type { DailyGoal, NoteType, Rating, ScratchpadMode } from '@kioku/core'
import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
} from 'drizzle-orm/pg-core'

// Sem chaves estrangeiras (spec §5.8). `seq` vem de uma sequência única.
export const syncSeq = pgSequence('sync_seq')

const ms = (name: string) => bigint(name, { mode: 'number' })

export const decks = pgTable(
  'decks',
  {
    userId: text('user_id').notNull(),
    id: text('id').notNull(),
    seq: ms('seq').notNull(),
    name: text('name').notNull(),
    // Ordem escolhida pelo usuário; nula nos baralhos anteriores à ordenação.
    position: integer('position'),
    scratchpad: text('scratchpad').$type<ScratchpadMode>(),
    updatedAt: ms('updated_at').notNull(),
    deletedAt: ms('deleted_at'),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index('decks_user_seq_idx').on(t.userId, t.seq),
  ],
)

export const notes = pgTable(
  'notes',
  {
    userId: text('user_id').notNull(),
    id: text('id').notNull(),
    seq: ms('seq').notNull(),
    deckId: text('deck_id').notNull(),
    type: text('type').$type<NoteType>().notNull(),
    front: text('front').notNull(),
    back: text('back').notNull(),
    tags: text('tags').array().notNull(),
    createdAt: ms('created_at').notNull(),
    updatedAt: ms('updated_at').notNull(),
    deletedAt: ms('deleted_at'),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index('notes_user_seq_idx').on(t.userId, t.seq),
  ],
)

export const reviewLogs = pgTable(
  'review_logs',
  {
    userId: text('user_id').notNull(),
    id: text('id').notNull(),
    seq: ms('seq').notNull(),
    cardId: text('card_id').notNull(),
    rating: smallint('rating').$type<Rating>().notNull(),
    reviewedAt: ms('reviewed_at').notNull(),
    durationMs: integer('duration_ms').notNull(),
    studyDay: text('study_day').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index('review_logs_user_seq_idx').on(t.userId, t.seq),
  ],
)

export const dayMarks = pgTable(
  'day_marks',
  {
    userId: text('user_id').notNull(),
    id: text('id').notNull(),
    seq: ms('seq').notNull(),
    studyDay: text('study_day').notNull(),
    goalMetAt: ms('goal_met_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index('day_marks_user_seq_idx').on(t.userId, t.seq),
  ],
)

export const settings = pgTable(
  'settings',
  {
    userId: text('user_id').primaryKey(),
    seq: ms('seq').notNull(),
    timezone: text('timezone').notNull(),
    dayRolloverHour: integer('day_rollover_hour').notNull(),
    dailyGoal: jsonb('daily_goal').$type<DailyGoal>().notNull(),
    targetRetention: doublePrecision('target_retention').notNull(),
    newPerDay: integer('new_per_day').notNull(),
    fsrsParams: jsonb('fsrs_params').$type<number[] | null>(),
    reminderAt: text('reminder_at'),
    updatedAt: ms('updated_at').notNull(),
  },
  (t) => [index('settings_user_seq_idx').on(t.userId, t.seq)],
)

// Convites (spec §9): só o sha256 do token é guardado; `usedBy` aponta para `user.id`.
export const invites = pgTable('invites', {
  id: text('id').primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  createdBy: text('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  usedBy: text('used_by'),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
})

// Assinaturas Web Push (M3b): `id` é o sha256 hex do endpoint; `lastSentStudyDay` evita lembrar 2x no dia.
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    createdAt: ms('created_at').notNull(),
    lastSentStudyDay: text('last_sent_study_day'),
  },
  (t) => [index('push_subscriptions_user_idx').on(t.userId)],
)

// Execuções do otimizador FSRS (M4c): uma linha por usuário elegível por execução do cron.
export const fsrsRuns = pgTable(
  'fsrs_runs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    ranAt: ms('ran_at').notNull(),
    reviewCount: integer('review_count').notNull(),
    lossBefore: doublePrecision('loss_before'),
    lossAfter: doublePrecision('loss_after'),
    applied: boolean('applied').notNull(),
    paramsBefore: jsonb('params_before').$type<number[] | null>(),
    paramsAfter: jsonb('params_after').$type<number[] | null>(),
  },
  (t) => [index('fsrs_runs_user_ran_idx').on(t.userId, t.ranAt)],
)

// Tabelas do Better Auth (geradas pela CLI) entram no mesmo esquema do Drizzle e do drizzle-kit.
export * from './auth-schema'
