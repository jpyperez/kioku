import Papa from 'papaparse'
import { clozeIndices } from './notes'
import type { NoteType } from './types'

export interface CsvRow {
  line: number
  front: string
  back: string
  type: NoteType
  deck: string | null
  tags: string[]
}

export interface CsvError {
  line: number
  message: string
}

const NOTE_TYPES: readonly string[] = ['basico', 'ida_e_volta', 'lacuna']

function isNoteType(s: string): s is NoteType {
  return NOTE_TYPES.includes(s)
}

export function normalizeFront(s: string): string {
  return s.trim().toLocaleLowerCase('pt-BR')
}

/** Conta quebras de linha em text[from, to), tratando CRLF como uma só. */
function countBreaks(text: string, from: number, to: number): number {
  let n = 0
  for (let i = from; i < to; i++) {
    const c = text[i]
    if (c === '\n') n++
    else if (c === '\r' && text[i + 1] !== '\n') n++
  }
  return n
}

export function parseCsv(text: string): { rows: CsvRow[]; errors: CsvError[] } {
  const src = text.startsWith('\uFEFF') ? text.slice(1) : text
  const records: { line: number; fields: string[] }[] = []
  const errors: CsvError[] = []

  // Posição/linha já contabilizadas, para contar quebras de forma incremental.
  let scanned = 0
  let line = 1
  let prevCursor = 0

  Papa.parse<string[]>(src, {
    delimiter: '',
    header: false,
    skipEmptyLines: 'greedy',
    step: (results) => {
      // Início do registro = fim do anterior, pulando quebras e linhas em branco.
      let start = prevCursor
      while (start < src.length && /\s/.test(src[start] ?? '')) start++
      line += countBreaks(src, scanned, start)
      scanned = start
      prevCursor = results.meta.cursor
      for (const e of results.errors) {
        if (e.code === 'UndetectableDelimiter') continue
        errors.push({ line, message: `Erro de formato CSV: ${e.message}` })
      }
      records.push({ line, fields: results.data })
    },
  })

  const [header, ...body] = records
  if (!header) return { rows: [], errors }

  const cols = header.fields.map((h) => h.trim().toLowerCase())
  const idx = (name: string) => cols.indexOf(name)
  const iFront = idx('frente')
  if (iFront < 0)
    return { rows: [], errors: [{ line: 1, message: 'Cabeçalho sem a coluna "frente"' }] }
  const iBack = idx('verso')
  const iType = idx('tipo')
  const iDeck = idx('baralho')
  const iTags = idx('etiquetas')
  const get = (fields: string[], i: number) => (i < 0 ? '' : (fields[i] ?? ''))

  const rows: CsvRow[] = []
  for (const { line, fields } of body) {
    const front = get(fields, iFront)
    if (front.trim() === '') {
      errors.push({ line, message: 'Frente vazia' })
      continue
    }
    const rawType = get(fields, iType).trim()
    const type = rawType === '' ? 'basico' : rawType
    if (!isNoteType(type)) {
      errors.push({ line, message: `Tipo desconhecido: "${rawType}"` })
      continue
    }
    if (type === 'lacuna' && clozeIndices(front).length === 0) {
      errors.push({ line, message: 'Lacuna sem {{c1::...}}' })
      continue
    }
    const deck = get(fields, iDeck).trim()
    rows.push({
      line,
      front,
      back: get(fields, iBack),
      type,
      deck: deck === '' ? null : deck,
      tags: get(fields, iTags)
        .split(/\s+/)
        .filter((t) => t !== ''),
    })
  }
  errors.sort((a, b) => a.line - b.line)
  return { rows, errors }
}

export function findDuplicates(
  rows: CsvRow[],
  existing: { deck: string; front: string }[],
  defaultDeck: string,
): { line: number; kind: 'existing' | 'in-file' }[] {
  const key = (deck: string, front: string) =>
    `${normalizeFront(deck)}\u0000${normalizeFront(front)}`
  const existingKeys = new Set(existing.map((e) => key(e.deck, e.front)))
  const seen = new Set<string>()
  const out: { line: number; kind: 'existing' | 'in-file' }[] = []
  for (const r of rows) {
    const k = key(r.deck ?? defaultDeck, r.front)
    if (existingKeys.has(k)) out.push({ line: r.line, kind: 'existing' })
    else if (seen.has(k)) out.push({ line: r.line, kind: 'in-file' })
    seen.add(k)
  }
  return out
}

function csvField(s: string): string {
  return /[;"\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

export function notesToCsv(
  items: { front: string; back: string; type: NoteType; deck: string; tags: string[] }[],
): string {
  const lines = ['frente;verso;tipo;baralho;etiquetas']
  for (const it of items) {
    lines.push([it.front, it.back, it.type, it.deck, it.tags.join(' ')].map(csvField).join(';'))
  }
  return `${lines.join('\r\n')}\r\n`
}
