import type { SyncRequest } from '@kioku/core'
import { z } from 'zod'

export const MAX_RECORDS = 1_000
export const MAX_TEXT = 100_000
export const MAX_TAGS = 50
export const MAX_INT4 = 2_147_483_647

// `String#isWellFormed` ainda não está na lib do TS alvo: regex equivalente.
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/

// Texto que o Postgres não grava: NUL (U+0000) e surrogates UTF-16 soltos quebrariam o
// INSERT com 500 e envenenariam o lote do cliente para sempre.
const safeString = (max: number) =>
  z
    .string()
    .max(max)
    .refine((v) => !v.includes('\u0000') && !LONE_SURROGATE.test(v), {
      message: 'texto inválido',
    })

const id = safeString(100).min(1)
const ref = safeString(100)
const ms = z.number().int().nonnegative()
const int4 = z.number().int().nonnegative().max(MAX_INT4)
const studyDay = safeString(100)

const deck = z.strictObject({
  id,
  name: safeString(500),
  updatedAt: ms,
  deletedAt: ms.nullable(),
})

const note = z.strictObject({
  id,
  deckId: ref,
  type: z.enum(['basico', 'ida_e_volta', 'lacuna']),
  front: safeString(MAX_TEXT),
  back: safeString(MAX_TEXT),
  tags: z.array(safeString(200)).max(MAX_TAGS),
  createdAt: ms,
  updatedAt: ms,
  deletedAt: ms.nullable(),
})

const reviewLog = z.strictObject({
  id,
  cardId: ref,
  rating: z.literal([1, 2, 3, 4]),
  reviewedAt: ms,
  durationMs: int4,
  studyDay,
})

const dayMark = z.strictObject({
  id,
  studyDay,
  goalMetAt: ms,
})

const settings = z.strictObject({
  timezone: safeString(100),
  dayRolloverHour: z.number().int().min(0).max(23),
  dailyGoal: z.strictObject({ target: int4, orClearDue: z.boolean() }),
  targetRetention: z.number(),
  newPerDay: int4,
  fsrsParams: z.array(z.number()).nullable(),
  reminderAt: safeString(100).nullable(),
  updatedAt: ms,
})

export const syncRequestSchema = z.strictObject({
  cursor: z.number().int().nonnegative(),
  changes: z
    .strictObject({
      decks: z.array(deck),
      notes: z.array(note),
      reviewLogs: z.array(reviewLog),
      dayMarks: z.array(dayMark),
      settings: settings.nullable(),
    })
    .refine(
      (c) =>
        c.decks.length +
          c.notes.length +
          c.reviewLogs.length +
          c.dayMarks.length +
          (c.settings === null ? 0 : 1) <=
        MAX_RECORDS,
      { message: `no máximo ${MAX_RECORDS} registros por requisição` },
    ),
}) satisfies z.ZodType<SyncRequest>
