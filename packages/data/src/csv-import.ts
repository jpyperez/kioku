import {
  type CsvColumn,
  type CsvError,
  type CsvRow,
  type Deck,
  decodeCsvBytes,
  findDuplicates,
  type NoteType,
  normalizeFront,
  notesToCsv,
  parseCsv,
} from '@kioku/core'
import { noteWriteTables } from './cards'
import type { Ctx } from './ctx'
import { createDeck, listDecks } from './decks'
import { DataError } from './errors'
import { createNote, updateNote } from './notes'

export interface CsvImportOptions {
  defaultDeckName: string
  duplicates: 'skip' | 'update' | 'create'
}

export interface CsvPlanItem {
  line: number
  row: CsvRow
  deckName: string
  action: 'create' | 'update' | 'skip'
  existingNoteId?: string
  reason?: 'existing' | 'in-file'
}

export interface CsvImportPlan {
  items: CsvPlanItem[]
  decksToCreate: string[]
  errors: CsvError[]
  options: CsvImportOptions
  /** Colunas opcionais presentes no cabeçalho; o update só altera o que o arquivo traz. */
  columns: CsvColumn[]
}

const dupKey = (deck: string, front: string) =>
  `${normalizeFront(deck)}\u0000${normalizeFront(front)}`

/** Baralhos vivos indexados pelo nome normalizado (sem diferenciar caixa). */
async function liveDecksByName(ctx: Ctx): Promise<Map<string, Deck>> {
  const byName = new Map<string, Deck>()
  for (const d of await listDecks(ctx)) {
    const k = normalizeFront(d.name)
    if (!byName.has(k)) byName.set(k, d)
  }
  return byName
}

/** Monta o plano de importação. Só lê o banco; nada é gravado. */
export async function planCsvImport(
  ctx: Ctx,
  input: string | Uint8Array,
  options: CsvImportOptions,
): Promise<CsvImportPlan> {
  const text = typeof input === 'string' ? input : decodeCsvBytes(input)
  const { rows, errors, columns } = parseCsv(text)
  const defaultDeck = options.defaultDeckName.trim()
  if (defaultDeck === '' && rows.some((r) => r.deck === null)) {
    throw new DataError('invalid_name', 'O nome do baralho padrão não pode ficar vazio.')
  }

  const decks = await liveDecksByName(ctx)
  const deckNames = new Map([...decks].map(([k, d]) => [k, d.name]))
  const decksToCreate: string[] = []
  const deckNameFor = (row: CsvRow): string => {
    const raw = row.deck ?? defaultDeck
    const k = normalizeFront(raw)
    const known = deckNames.get(k)
    if (known !== undefined) return known
    deckNames.set(k, raw)
    decksToCreate.push(raw)
    return raw
  }

  // Notas vivas em baralhos vivos; em chaves repetidas vale a mais antiga.
  const deckById = new Map([...decks.values()].map((d) => [d.id, d]))
  const notes = (await ctx.db.notes.toArray())
    .filter((n) => n.deletedAt === null && deckById.has(n.deckId))
    .sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const existing: { deck: string; front: string }[] = []
  const existingIds = new Map<string, string>()
  for (const n of notes) {
    const deck = deckById.get(n.deckId)?.name ?? ''
    existing.push({ deck, front: n.front })
    const k = dupKey(deck, n.front)
    if (!existingIds.has(k)) existingIds.set(k, n.id)
  }

  const dups = new Map(
    findDuplicates(rows, existing, defaultDeck).map((d) => [d.line, d.kind] as const),
  )
  const items = rows.map((row): CsvPlanItem => {
    const deckName = deckNameFor(row)
    const base = { line: row.line, row, deckName }
    const kind = dups.get(row.line)
    if (kind === 'existing') {
      // findDuplicates usa a mesma chave, então a nota existe no mapa.
      const existingNoteId = existingIds.get(dupKey(deckName, row.front)) ?? ''
      return { ...base, action: options.duplicates, reason: kind, existingNoteId }
    }
    if (kind === 'in-file') {
      return { ...base, action: options.duplicates === 'create' ? 'create' : 'skip', reason: kind }
    }
    return { ...base, action: 'create' }
  })

  return { items, decksToCreate, errors, options, columns }
}

/** Aplica o plano numa única transação: qualquer falha desfaz tudo, inclusive baralhos novos. */
export async function applyCsvImport(
  ctx: Ctx,
  plan: CsvImportPlan,
): Promise<{ created: number; updated: number; skipped: number; decksCreated: number }> {
  return ctx.db.transaction('rw', noteWriteTables(ctx), async () => {
    const result = { created: 0, updated: 0, skipped: 0, decksCreated: 0 }
    const decks = await liveDecksByName(ctx)
    for (const name of plan.decksToCreate) {
      const k = normalizeFront(name)
      if (decks.has(k)) continue
      decks.set(k, await createDeck(ctx, name))
      result.decksCreated++
    }
    const deckIdFor = (name: string): string => {
      const deck = decks.get(normalizeFront(name))
      if (!deck) throw new DataError('deck_not_found', 'Baralho não encontrado.')
      return deck.id
    }

    for (const item of plan.items) {
      const { row } = item
      if (item.action === 'skip') {
        result.skipped++
      } else if (item.action === 'update') {
        // Substitui só o que o arquivo traz (verso, tipo, etiquetas); mantém id, frente e
        // histórico e reconcilia cartões.
        const patch: { back?: string; type?: NoteType; tags?: string[] } = {}
        if (plan.columns.includes('verso')) patch.back = row.back
        if (plan.columns.includes('tipo')) patch.type = row.type
        if (plan.columns.includes('etiquetas')) patch.tags = row.tags
        await updateNote(ctx, item.existingNoteId ?? '', patch)
        result.updated++
      } else {
        await createNote(ctx, {
          deckId: deckIdFor(item.deckName),
          type: row.type,
          front: row.front,
          back: row.back,
          tags: row.tags,
        })
        result.created++
      }
    }
    return result
  })
}

/** Exporta as notas vivas de baralhos vivos (opcionalmente de um só baralho) no formato CSV. */
export async function exportCsv(ctx: Ctx, opts: { deckId?: string } = {}): Promise<string> {
  const decks = await listDecks(ctx)
  const items = []
  for (const deck of decks) {
    if (opts.deckId !== undefined && deck.id !== opts.deckId) continue
    const notes = (await ctx.db.notes.where('deckId').equals(deck.id).toArray())
      .filter((n) => n.deletedAt === null)
      .sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    for (const n of notes) {
      items.push({ front: n.front, back: n.back, type: n.type, deck: deck.name, tags: n.tags })
    }
  }
  return notesToCsv(items)
}
