import { type Deck, isWellFormedText, LIMITS, newId } from '@kioku/core'
import { noteWriteTables, reconcileNoteCards } from './cards'
import { type Ctx, LOCAL_USER_ID } from './ctx'
import { DataError } from './errors'

function validName(name: string): string {
  const trimmed = name.trim()
  if (trimmed === '') throw new DataError('invalid_name', 'O nome do baralho não pode ficar vazio.')
  if (trimmed.length > LIMITS.deckName) {
    throw new DataError(
      'invalid_name',
      `O nome do baralho pode ter no máximo ${LIMITS.deckName} caracteres.`,
    )
  }
  if (!isWellFormedText(trimmed)) {
    throw new DataError('invalid_name', 'O nome do baralho tem caracteres inválidos.')
  }
  return trimmed
}

async function liveDeck(ctx: Ctx, id: string): Promise<Deck> {
  const deck = await ctx.db.decks.get(id)
  if (!deck || deck.deletedAt !== null) {
    throw new DataError('deck_not_found', 'Baralho não encontrado.')
  }
  return deck
}

export async function createDeck(ctx: Ctx, name: string): Promise<Deck> {
  const deck: Deck = {
    id: newId(),
    userId: LOCAL_USER_ID,
    name: validName(name),
    updatedAt: ctx.now(),
    deletedAt: null,
  }
  await ctx.db.decks.add(deck)
  return deck
}

export async function renameDeck(ctx: Ctx, id: string, name: string): Promise<Deck> {
  const trimmed = validName(name)
  return ctx.db.transaction('rw', ctx.db.decks, async () => {
    const deck: Deck = { ...(await liveDeck(ctx, id)), name: trimmed, updatedAt: ctx.now() }
    await ctx.db.decks.put(deck)
    return deck
  })
}

/** Soft delete em cascata: as notas vivas do baralho recebem o mesmo deletedAt e os cartões
 * ficam inativos. */
export async function deleteDeck(ctx: Ctx, id: string): Promise<void> {
  await ctx.db.transaction('rw', noteWriteTables(ctx), async () => {
    const deck = await liveDeck(ctx, id)
    const now = ctx.now()
    await ctx.db.decks.put({ ...deck, updatedAt: now, deletedAt: now })
    const notes = await ctx.db.notes.where('deckId').equals(id).toArray()
    for (const note of notes) {
      if (note.deletedAt !== null) continue
      const deleted = { ...note, updatedAt: now, deletedAt: now }
      await ctx.db.notes.put(deleted)
      await reconcileNoteCards(ctx, deleted)
    }
  })
}

export async function listDecks(ctx: Ctx): Promise<Deck[]> {
  const decks = await ctx.db.decks.filter((d) => d.deletedAt === null).toArray()
  return decks.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
}
