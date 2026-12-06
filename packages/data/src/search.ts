import { cardStage, isLeech, matchesQuery } from '@kioku/core'
import type { Ctx } from './ctx'

export type SearchStatus = 'new' | 'learning' | 'learned' | 'due' | 'leech'

export interface SearchEntry {
  noteId: string
  deckId: string
  deckName: string
  front: string
  back: string
  tags: string[]
  updatedAt: number
  statuses: SearchStatus[]
}

export interface SearchFilters {
  query: string
  deckId?: string
  tag?: string
  status?: SearchStatus
}

/** Notas vivas (de baralhos vivos) com o estado dos cartões ativos, mais recentes primeiro. */
export async function listSearchEntries(ctx: Ctx): Promise<SearchEntry[]> {
  const now = ctx.now()
  const [decks, notes, rows] = await Promise.all([
    ctx.db.decks.toArray(),
    ctx.db.notes.toArray(),
    ctx.db.cardState.toArray(),
  ])
  const deckNames = new Map(decks.filter((d) => d.deletedAt === null).map((d) => [d.id, d.name]))
  const cardsByNote = new Map<string, typeof rows>()
  for (const r of rows) {
    if (!r.active) continue
    const list = cardsByNote.get(r.noteId)
    if (list) list.push(r)
    else cardsByNote.set(r.noteId, [r])
  }
  const entries: SearchEntry[] = []
  for (const n of notes) {
    const deckName = deckNames.get(n.deckId)
    if (n.deletedAt !== null || deckName === undefined) continue
    const cards = cardsByNote.get(n.id) ?? []
    const statuses: SearchStatus[] = []
    if (cards.length > 0 && cards.every((c) => c.isNew)) statuses.push('new')
    const seen = cards.filter((c) => !c.isNew)
    if (seen.some((c) => cardStage(c.memory) === 'learning')) statuses.push('learning')
    if (seen.some((c) => cardStage(c.memory) === 'learned')) statuses.push('learned')
    if (seen.some((c) => c.due <= now)) statuses.push('due')
    if (seen.some((c) => isLeech(c.memory))) statuses.push('leech')
    entries.push({
      noteId: n.id,
      deckId: n.deckId,
      deckName,
      front: n.front,
      back: n.back,
      tags: n.tags,
      updatedAt: n.updatedAt,
      statuses,
    })
  }
  return entries.sort(
    (a, b) => b.updatedAt - a.updatedAt || (a.noteId < b.noteId ? -1 : a.noteId > b.noteId ? 1 : 0),
  )
}

export function filterSearchEntries(entries: SearchEntry[], f: SearchFilters): SearchEntry[] {
  return entries.filter(
    (e) =>
      (f.deckId === undefined || e.deckId === f.deckId) &&
      (f.tag === undefined || e.tags.includes(f.tag)) &&
      (f.status === undefined || e.statuses.includes(f.status)) &&
      matchesQuery([e.front, e.back, ...e.tags], f.query),
  )
}

export function listSearchTags(entries: SearchEntry[]): string[] {
  return [...new Set(entries.flatMap((e) => e.tags))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
}
