import {
  clozeIndices,
  isWellFormedText,
  LIMITS,
  type Note,
  type NoteType,
  newId,
  normalizeTags,
} from '@kioku/core'
import { noteWriteTables, reconcileNoteCards } from './cards'
import { type Ctx, LOCAL_USER_ID } from './ctx'
import { DataError } from './errors'

export interface NoteInput {
  deckId: string
  type: NoteType
  front: string
  back: string
  tags: string[]
}

async function assertLiveDeck(ctx: Ctx, deckId: string): Promise<void> {
  const deck = await ctx.db.decks.get(deckId)
  if (!deck || deck.deletedAt !== null) {
    throw new DataError('deck_not_found', 'Baralho não encontrado.')
  }
}

function invalidNote(message: string): never {
  throw new DataError('invalid_note', message)
}

function validate(note: Pick<Note, 'type' | 'front' | 'back' | 'tags'>): void {
  if (note.front.trim() === '') {
    throw new DataError('invalid_note', 'A frente da nota não pode ficar vazia.')
  }
  // Limites do servidor: uma nota fora deles seria recusada e travaria o sync.
  if (note.front.length > LIMITS.noteText) {
    invalidNote(`A frente da nota passa do limite de ${LIMITS.noteText} caracteres.`)
  }
  if (note.back.length > LIMITS.noteText) {
    invalidNote(`O verso da nota passa do limite de ${LIMITS.noteText} caracteres.`)
  }
  if (note.tags.length > LIMITS.maxTags) {
    invalidNote(`Uma nota pode ter no máximo ${LIMITS.maxTags} etiquetas.`)
  }
  if (note.tags.some((t) => t.length > LIMITS.tagLength)) {
    invalidNote(`Cada etiqueta pode ter no máximo ${LIMITS.tagLength} caracteres.`)
  }
  if (![note.front, note.back, ...note.tags].every(isWellFormedText)) {
    invalidNote('A nota tem caracteres inválidos.')
  }
  if (note.type === 'lacuna' && clozeIndices(note.front).length === 0) {
    throw new DataError(
      'invalid_note',
      'Uma nota de lacuna precisa de ao menos uma lacuna no formato {{c1::texto}}.',
    )
  }
}

async function liveNote(ctx: Ctx, id: string): Promise<Note> {
  const note = await ctx.db.notes.get(id)
  if (!note || note.deletedAt !== null) {
    throw new DataError('note_not_found', 'Nota não encontrada.')
  }
  return note
}

export async function createNote(ctx: Ctx, input: NoteInput): Promise<Note> {
  return ctx.db.transaction('rw', noteWriteTables(ctx), async () => {
    const now = ctx.now()
    const note: Note = {
      id: newId(),
      userId: LOCAL_USER_ID,
      deckId: input.deckId,
      type: input.type,
      front: input.front,
      back: input.back,
      tags: normalizeTags(input.tags),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }
    validate(note)
    await assertLiveDeck(ctx, note.deckId)
    await ctx.db.notes.add(note)
    await reconcileNoteCards(ctx, note)
    return note
  })
}

export async function updateNote(ctx: Ctx, id: string, patch: Partial<NoteInput>): Promise<Note> {
  return ctx.db.transaction('rw', noteWriteTables(ctx), async () => {
    const current = await liveNote(ctx, id)
    const note: Note = {
      ...current,
      ...(patch.deckId !== undefined ? { deckId: patch.deckId } : {}),
      ...(patch.type !== undefined ? { type: patch.type } : {}),
      ...(patch.front !== undefined ? { front: patch.front } : {}),
      ...(patch.back !== undefined ? { back: patch.back } : {}),
      ...(patch.tags !== undefined ? { tags: normalizeTags(patch.tags) } : {}),
      updatedAt: ctx.now(),
    }
    validate(note)
    await assertLiveDeck(ctx, note.deckId)
    await ctx.db.notes.put(note)
    await reconcileNoteCards(ctx, note)
    return note
  })
}

export async function deleteNote(ctx: Ctx, id: string): Promise<void> {
  await ctx.db.transaction('rw', noteWriteTables(ctx), async () => {
    const now = ctx.now()
    const note: Note = { ...(await liveNote(ctx, id)), updatedAt: now, deletedAt: now }
    await ctx.db.notes.put(note)
    await reconcileNoteCards(ctx, note)
  })
}

/**
 * Converte todas as notas `basico` vivas do baralho para `ida_e_volta`.
 * Preserva integralmente o histórico FSRS do cartão `0` e cria o cartão `1` (volta).
 */
export async function convertDeckBasicToTwoWay(ctx: Ctx, deckId: string): Promise<number> {
  return ctx.db.transaction('rw', noteWriteTables(ctx), async () => {
    await assertLiveDeck(ctx, deckId)
    const now = ctx.now()
    const notes = await ctx.db.notes.where('deckId').equals(deckId).toArray()
    let converted = 0
    for (const note of notes) {
      if (note.deletedAt !== null || note.type !== 'basico') continue
      const updated: Note = { ...note, type: 'ida_e_volta', updatedAt: now }
      await ctx.db.notes.put(updated)
      await reconcileNoteCards(ctx, updated)
      converted += 1
    }
    return converted
  })
}

export async function getNote(ctx: Ctx, id: string): Promise<Note | undefined> {
  const note = await ctx.db.notes.get(id)
  return note && note.deletedAt === null ? note : undefined
}

export async function listNotes(ctx: Ctx, deckId: string): Promise<Note[]> {
  const notes = await ctx.db.notes.where('deckId').equals(deckId).toArray()
  return notes
    .filter((n) => n.deletedAt === null)
    .sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}
