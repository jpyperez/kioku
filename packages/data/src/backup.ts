import {
  type DayMark,
  type Deck,
  type Note,
  type NoteType,
  normalizeTags,
  type Rating,
  type ReviewLog,
  type Settings,
} from '@kioku/core'
import { rebuildCardState } from './cards'
import { type Ctx, LOCAL_USER_ID } from './ctx'
import { DataError } from './errors'
import { appendOnlyChanges, lwwChanges, settingsChange } from './merge-table'
import { validateSettings } from './settings'

export interface Backup {
  formatVersion: 1
  exportedAt: number
  decks: Deck[]
  notes: Note[]
  reviewLogs: ReviewLog[]
  dayMarks: DayMark[]
  settings: Settings | null
}

export interface ImportCounts {
  decks: number
  notes: number
  reviewLogs: number
  dayMarks: number
}

/** Tudo o que o usuário criou, inclusive apagados (tombstones). `cardState` e `meta` ficam de fora. */
export async function exportBackup(ctx: Ctx): Promise<Backup> {
  const { db } = ctx
  return db.transaction(
    'r',
    [db.decks, db.notes, db.reviewLogs, db.dayMarks, db.settings],
    async () => ({
      formatVersion: 1 as const,
      exportedAt: ctx.now(),
      decks: await db.decks.toArray(),
      notes: await db.notes.toArray(),
      reviewLogs: await db.reviewLogs.toArray(),
      dayMarks: await db.dayMarks.toArray(),
      settings: (await db.settings.get(LOCAL_USER_ID)) ?? null,
    }),
  )
}

// ---------- validação (à mão, antes de qualquer escrita) ----------

type Obj = Record<string, unknown>
const NOTE_TYPES: readonly NoteType[] = ['basico', 'ida_e_volta', 'lacuna']
const STUDY_DAY = /^\d{4}-\d{2}-\d{2}$/

function fail(where: string, message: string): never {
  throw new DataError('invalid_backup', `Backup inválido (${where}): ${message}`)
}

function obj(v: unknown, where: string): Obj {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) fail(where, 'esperado um objeto.')
  return v as Obj
}

function str(o: Obj, key: string, where: string): string {
  const v = o[key]
  if (typeof v !== 'string') fail(where, `campo "${key}" deve ser texto.`)
  return v
}

function id(o: Obj, key: string, where: string): string {
  const v = str(o, key, where)
  if (v === '') fail(where, `campo "${key}" não pode ser vazio.`)
  return v
}

function num(o: Obj, key: string, where: string): number {
  const v = o[key]
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(where, `campo "${key}" deve ser número.`)
  return v
}

function numOrNull(o: Obj, key: string, where: string): number | null {
  return o[key] === null ? null : num(o, key, where)
}

function bool(o: Obj, key: string, where: string): boolean {
  const v = o[key]
  if (typeof v !== 'boolean') fail(where, `campo "${key}" deve ser verdadeiro ou falso.`)
  return v
}

function studyDay(o: Obj, key: string, where: string): string {
  const v = str(o, key, where)
  if (!STUDY_DAY.test(v)) fail(where, `campo "${key}" deve estar no formato AAAA-MM-DD.`)
  return v
}

function arr(o: Obj, key: string): unknown[] {
  const v = o[key]
  if (!Array.isArray(v)) fail(key, 'esperada uma lista.')
  return v
}

// Cada parser devolve um registro novo, só com os campos conhecidos e `userId` local.

function parseDeck(v: unknown, i: number): Deck {
  const w = `decks[${i}]`
  const o = obj(v, w)
  str(o, 'userId', w)
  return {
    id: id(o, 'id', w),
    userId: LOCAL_USER_ID,
    name: str(o, 'name', w),
    updatedAt: num(o, 'updatedAt', w),
    deletedAt: numOrNull(o, 'deletedAt', w),
  }
}

function parseNote(v: unknown, i: number): Note {
  const w = `notes[${i}]`
  const o = obj(v, w)
  str(o, 'userId', w)
  const type = str(o, 'type', w)
  if (!(NOTE_TYPES as readonly string[]).includes(type)) fail(w, `tipo de nota "${type}" inválido.`)
  const tags = o.tags
  if (!Array.isArray(tags) || !tags.every((t) => typeof t === 'string')) {
    fail(w, 'campo "tags" deve ser uma lista de textos.')
  }
  return {
    id: id(o, 'id', w),
    userId: LOCAL_USER_ID,
    deckId: id(o, 'deckId', w),
    type: type as NoteType,
    front: str(o, 'front', w),
    back: str(o, 'back', w),
    tags: normalizeTags(tags as string[]),
    createdAt: num(o, 'createdAt', w),
    updatedAt: num(o, 'updatedAt', w),
    deletedAt: numOrNull(o, 'deletedAt', w),
  }
}

function parseReviewLog(v: unknown, i: number): ReviewLog {
  const w = `reviewLogs[${i}]`
  const o = obj(v, w)
  str(o, 'userId', w)
  const rating = num(o, 'rating', w)
  if (![1, 2, 3, 4].includes(rating)) fail(w, 'campo "rating" deve ser 1, 2, 3 ou 4.')
  return {
    id: id(o, 'id', w),
    userId: LOCAL_USER_ID,
    cardId: id(o, 'cardId', w),
    rating: rating as Rating,
    reviewedAt: num(o, 'reviewedAt', w),
    durationMs: num(o, 'durationMs', w),
    studyDay: studyDay(o, 'studyDay', w),
  }
}

function parseDayMark(v: unknown, i: number): DayMark {
  const w = `dayMarks[${i}]`
  const o = obj(v, w)
  str(o, 'userId', w)
  return {
    id: id(o, 'id', w),
    userId: LOCAL_USER_ID,
    studyDay: studyDay(o, 'studyDay', w),
    goalMetAt: num(o, 'goalMetAt', w),
  }
}

function parseSettings(v: unknown): Settings | null {
  if (v === null) return null
  const w = 'settings'
  const o = obj(v, w)
  str(o, 'userId', w)
  const goal = obj(o.dailyGoal, `${w}.dailyGoal`)
  const fsrs = o.fsrsParams
  if (
    fsrs !== null &&
    !(Array.isArray(fsrs) && fsrs.every((p) => typeof p === 'number' && Number.isFinite(p)))
  ) {
    fail(w, 'campo "fsrsParams" deve ser nulo ou uma lista de números.')
  }
  const reminderAt = o.reminderAt
  if (reminderAt !== null && typeof reminderAt !== 'string') {
    fail(w, 'campo "reminderAt" deve ser nulo ou texto.')
  }
  const s: Settings = {
    userId: LOCAL_USER_ID,
    timezone: str(o, 'timezone', w),
    dayRolloverHour: num(o, 'dayRolloverHour', w),
    dailyGoal: {
      target: num(goal, 'target', `${w}.dailyGoal`),
      orClearDue: bool(goal, 'orClearDue', `${w}.dailyGoal`),
    },
    targetRetention: num(o, 'targetRetention', w),
    newPerDay: num(o, 'newPerDay', w),
    fsrsParams: fsrs === null ? null : [...(fsrs as number[])],
    reminderAt,
    updatedAt: num(o, 'updatedAt', w),
  }
  try {
    validateSettings(s)
  } catch (e) {
    fail(w, e instanceof Error ? e.message : 'valores inválidos.')
  }
  return s
}

function parseBackup(data: unknown): Omit<Backup, 'exportedAt'> {
  const o = obj(data, 'raiz')
  if (o.formatVersion !== 1) fail('formatVersion', 'versão de formato não suportada.')
  num(o, 'exportedAt', 'raiz')
  return {
    formatVersion: 1,
    decks: arr(o, 'decks').map(parseDeck),
    notes: arr(o, 'notes').map(parseNote),
    reviewLogs: arr(o, 'reviewLogs').map(parseReviewLog),
    dayMarks: arr(o, 'dayMarks').map(parseDayMark),
    settings: parseSettings(o.settings),
  }
}

// ---------- merge ----------

/**
 * Valida o backup inteiro (lança `DataError('invalid_backup')` antes de qualquer escrita), reescreve
 * `userId` para o local, normaliza etiquetas e mescla com o banco: LWW para baralhos, notas e
 * configurações; append-only para logs e marcas do dia. Tudo numa transação, que termina
 * reconstruindo `cardState`. `meta` não é importada. Devolve quantos registros eram novos ou mudaram.
 */
export async function importBackup(ctx: Ctx, data: unknown): Promise<ImportCounts> {
  const backup = parseBackup(data)
  const { db } = ctx
  return db.transaction(
    'rw',
    [db.decks, db.notes, db.reviewLogs, db.dayMarks, db.settings, db.cardState],
    async () => {
      const decks = await lwwChanges(db.decks, backup.decks)
      const notes = await lwwChanges(db.notes, backup.notes)
      const reviewLogs = await appendOnlyChanges(db.reviewLogs, backup.reviewLogs)
      const dayMarks = await appendOnlyChanges(db.dayMarks, backup.dayMarks)

      await db.decks.bulkPut(decks)
      await db.notes.bulkPut(notes)
      await db.reviewLogs.bulkPut(reviewLogs)
      await db.dayMarks.bulkPut(dayMarks)
      if (backup.settings !== null) {
        const changed = await settingsChange(db.settings, backup.settings)
        if (changed !== null) await db.settings.put(changed)
      }
      await rebuildCardState(ctx)
      return {
        decks: decks.length,
        notes: notes.length,
        reviewLogs: reviewLogs.length,
        dayMarks: dayMarks.length,
      }
    },
  )
}
