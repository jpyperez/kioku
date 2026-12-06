import { type Deck, isWellFormedText, LIMITS, newId, type ScratchpadMode } from '@kioku/core'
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

/** Ordem de exibição: posição escolhida (quem não tem vai depois), desempate por nome. */
export function compareDecks(a: Deck, b: Deck): number {
  const pa = a.position ?? Number.POSITIVE_INFINITY
  const pb = b.position ?? Number.POSITIVE_INFINITY
  if (pa !== pb) return pa < pb ? -1 : 1
  return a.name.localeCompare(b.name, 'pt-BR')
}

async function liveDeck(ctx: Ctx, id: string): Promise<Deck> {
  const deck = await ctx.db.decks.get(id)
  if (!deck || deck.deletedAt !== null) {
    throw new DataError('deck_not_found', 'Baralho não encontrado.')
  }
  return deck
}

export async function createDeck(ctx: Ctx, name: string): Promise<Deck> {
  const validated = validName(name)
  return ctx.db.transaction('rw', ctx.db.decks, async () => {
    // Baralho novo entra no fim da ordem do usuário.
    const live = await ctx.db.decks.filter((d) => d.deletedAt === null).toArray()
    const last = live.reduce((max, d) => Math.max(max, d.position ?? -1), -1)
    const deck: Deck = {
      id: newId(),
      userId: LOCAL_USER_ID,
      name: validated,
      position: last + 1,
      scratchpad: null,
      updatedAt: ctx.now(),
      deletedAt: null,
    }
    await ctx.db.decks.add(deck)
    return deck
  })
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
  // Linhas antigas (anteriores à ordenação) não têm `position`: valem como `null`.
  return decks.map((d) => ({ ...d, position: d.position ?? null })).sort(compareDecks)
}

/**
 * Grava a ordem escolhida pelo usuário. `orderedIds` é a lista completa na nova ordem; baralhos
 * vivos que ficarem de fora seguem no fim, na ordem de antes; ids desconhecidos são ignorados.
 * Só os baralhos cuja posição mudou são regravados (e sincronizados).
 */
export async function reorderDecks(ctx: Ctx, orderedIds: string[]): Promise<void> {
  await ctx.db.transaction('rw', ctx.db.decks, async () => {
    const live = await listDecks(ctx)
    const byId = new Map(live.map((d) => [d.id, d]))
    const seen = new Set<string>()
    const ordered: Deck[] = []
    for (const id of orderedIds) {
      const d = byId.get(id)
      if (d && !seen.has(id)) {
        seen.add(id)
        ordered.push(d)
      }
    }
    for (const d of live) if (!seen.has(d.id)) ordered.push(d)
    const now = ctx.now()
    for (const [position, d] of ordered.entries()) {
      if (d.position !== position) await ctx.db.decks.put({ ...d, position, updatedAt: now })
    }
  })
}

export async function setDeckScratchpad(
  ctx: Ctx,
  id: string,
  scratchpad: ScratchpadMode,
): Promise<Deck> {
  return ctx.db.transaction('rw', ctx.db.decks, async () => {
    const deck: Deck = { ...(await liveDeck(ctx, id)), scratchpad, updatedAt: ctx.now() }
    await ctx.db.decks.put(deck)
    return deck
  })
}
