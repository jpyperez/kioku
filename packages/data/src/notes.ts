import { clozeIndices, type Note, type NoteType, newId, normalizeTags } from '@kioku/core'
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

function validate(note: Pick<Note, 'type' | 'front'>): void {
  if (note.front.trim() === '') {
    throw new DataError('invalid_note', 'A frente da nota não pode ficar vazia.')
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
