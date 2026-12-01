import type { SyncRequest } from '@kioku/core'
import { z } from 'zod'

export const MAX_RECORDS = 1_000
export const MAX_TEXT = 100_000
export const MAX_TAGS = 50

const id = z.string().min(1)
const ms = z.number().int().nonnegative()
const studyDay = z.string()

const deck = z.strictObject({
  id,
  name: z.string(),
  updatedAt: ms,
  deletedAt: ms.nullable(),
})

const note = z.strictObject({
  id,
  deckId: z.string(),
  type: z.enum(['basico', 'ida_e_volta', 'lacuna']),
  front: z.string().max(MAX_TEXT),
  back: z.string().max(MAX_TEXT),
  tags: z.array(z.string()).max(MAX_TAGS),
  createdAt: ms,
  updatedAt: ms,
  deletedAt: ms.nullable(),
})

const reviewLog = z.strictObject({
  id,
  cardId: z.string(),
  rating: z.literal([1, 2, 3, 4]),
  reviewedAt: ms,
  durationMs: z.number().int().nonnegative(),
  studyDay,
})

const dayMark = z.strictObject({
  id,
  studyDay,
  goalMetAt: ms,
})

const settings = z.strictObject({
  timezone: z.string(),
  dayRolloverHour: z.number().int(),
  dailyGoal: z.strictObject({ target: z.number().int(), orClearDue: z.boolean() }),
  targetRetention: z.number(),
  newPerDay: z.number().int(),
  fsrsParams: z.array(z.number()).nullable(),
  reminderAt: z.string().nullable(),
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
