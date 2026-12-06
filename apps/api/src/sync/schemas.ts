import { isWellFormedText, LIMITS, type SyncRequest } from '@kioku/core'
import { z } from 'zod'

// Os limites vêm de `@kioku/core` (fonte única): o cliente confere os mesmos valores antes de
// gravar, para não mandar ao servidor um registro que ele recusaria.
export const MAX_RECORDS = LIMITS.maxRecords
export const MAX_TEXT = LIMITS.noteText
export const MAX_TAGS = LIMITS.maxTags
export const MAX_INT4 = LIMITS.int4Max

// Texto que o Postgres não grava: NUL (U+0000) e surrogates UTF-16 soltos quebrariam o
// INSERT com 500 e envenenariam o lote do cliente para sempre.
const safeString = (max: number) =>
  z.string().max(max).refine(isWellFormedText, { message: 'texto inválido' })

const id = safeString(LIMITS.idLength).min(1)
const ref = safeString(LIMITS.idLength)
const ms = z.number().int().nonnegative()
const int4 = z.number().int().nonnegative().max(MAX_INT4)
const studyDay = safeString(LIMITS.studyDay)

const deck = z.strictObject({
  id,
  name: safeString(LIMITS.deckName),
  // Ausente em clientes antigos (PWA ainda sem atualizar): vale como "nunca ordenado".
  position: int4.nullable().optional(),
  scratchpad: z.enum(['off', 'reverse', 'always']).nullable().optional(),
  updatedAt: ms,
  deletedAt: ms.nullable(),
})

const note = z.strictObject({
  id,
  deckId: ref,
  type: z.enum(['basico', 'ida_e_volta', 'lacuna']),
  front: safeString(MAX_TEXT),
  back: safeString(MAX_TEXT),
  tags: z.array(safeString(LIMITS.tagLength)).max(MAX_TAGS),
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
  timezone: safeString(LIMITS.timezone),
  dayRolloverHour: z.number().int().min(LIMITS.rolloverHourMin).max(LIMITS.rolloverHourMax),
  dailyGoal: z.strictObject({ target: int4, orClearDue: z.boolean() }),
  targetRetention: z.number(),
  newPerDay: int4,
  fsrsParams: z.array(z.number()).nullable(),
  reminderAt: safeString(LIMITS.reminderAt).nullable(),
  updatedAt: ms,
})

export const syncRequestSchema = z.strictObject({
  accountId: id,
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
