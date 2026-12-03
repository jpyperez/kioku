import { cardId } from './ids'
import type { Card, Note } from './types'

// `[\s\S]` e não `.`: a lacuna pode atravessar quebras de linha.
const CLOZE = /\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}/g

export function clozeIndices(text: string): number[] {
  const found = new Set<number>()
  for (const m of text.matchAll(CLOZE)) found.add(Number(m[1]))
  return [...found].sort((a, b) => a - b)
}

export function cardOrdinals(note: Pick<Note, 'type' | 'front'>): number[] {
  switch (note.type) {
    case 'basico':
      return [0]
    case 'ida_e_volta':
      return [0, 1]
    case 'lacuna':
      return clozeIndices(note.front)
  }
}

export function cardsForNote(note: Pick<Note, 'id' | 'type' | 'front'>): Card[] {
  return cardOrdinals(note).map((ordinal) => ({
    id: cardId(note.id, ordinal),
    noteId: note.id,
    ordinal,
  }))
}

export function renderCard(
  note: Pick<Note, 'type' | 'front' | 'back'>,
  ordinal: number,
): { front: string; back: string } {
  if (note.type === 'basico') return { front: note.front, back: note.back }
  if (note.type === 'ida_e_volta') {
    return ordinal === 1
      ? { front: note.back, back: note.front }
      : { front: note.front, back: note.back }
  }
  const front = note.front.replace(CLOZE, (_m, n: string, text: string, hint?: string) =>
    Number(n) === ordinal ? `[${hint || '...'}]` : text,
  )
  const answer = note.front.replace(CLOZE, (_m, n: string, text: string) =>
    Number(n) === ordinal ? `**${text}**` : text,
  )
  return { front, back: note.back === '' ? answer : `${answer}\n\n${note.back}` }
}
