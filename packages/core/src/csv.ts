import Papa from 'papaparse'
import { isWellFormedText, LIMITS } from './limits'
import { clozeIndices } from './notes'
import { normalizeTags } from './tags'
import type { NoteType } from './types'

export interface CsvRow {
  line: number
  front: string
  back: string
  type: NoteType
  deck: string | null
  tags: string[]
}

/** Colunas opcionais que o cabeçalho do arquivo pode trazer (além de `frente`). */
export type CsvColumn = 'verso' | 'tipo' | 'baralho' | 'etiquetas'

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

/** Delimitador pelo cabeçalho: o mais frequente entre ; , e TAB; empate ou nenhum -> ';'. */
function detectDelimiter(src: string): string {
  const end = src.search(/[\r\n]/)
  const header = end < 0 ? src : src.slice(0, end)
  let best = ';'
  let bestCount = 0
  for (const d of [';', ',', '\t']) {
    const count = header.split(d).length - 1
    if (count > bestCount) {
      best = d
      bestCount = count
    } else if (count === bestCount && count > 0) {
      best = ';'
    }
  }
  return best
}

const PAPA_ERRORS: Record<string, string> = {
  MissingQuotes: 'Aspas não fechadas',
  InvalidQuotes: 'Aspas mal formadas',
}

/** Remove um `'` inicial que o export pôs antes de gatilho de fórmula (ou de `'` + gatilho). */
function unescapeFormula(s: string): string {
  return /^'+[=+\-@\t\r]/.test(s) ? s.slice(1) : s
}

export function parseCsv(text: string): {
  rows: CsvRow[]
  errors: CsvError[]
  columns: CsvColumn[]
} {
  const src = text.startsWith('\uFEFF') ? text.slice(1) : text
  const records: { line: number; fields: string[]; bad: boolean }[] = []
  const errors: CsvError[] = []

  // Posição/linha já contabilizadas, para contar quebras de forma incremental.
  let scanned = 0
  let line = 1
  let prevCursor = 0

  Papa.parse<string[]>(src, {
    delimiter: detectDelimiter(src),
    header: false,
    skipEmptyLines: 'greedy',
    step: (results) => {
      // Início do registro = fim do anterior, pulando quebras e linhas em branco.
      let start = prevCursor
      while (start < src.length && /\s/.test(src[start] ?? '')) start++
      line += countBreaks(src, scanned, start)
      scanned = start
      prevCursor = results.meta.cursor
      // Registro com erro de formato vira só um erro na sua linha, nunca uma linha importada.
      const [err] = results.errors
      if (err) errors.push({ line, message: PAPA_ERRORS[err.code] ?? 'Erro de formato CSV' })
      records.push({ line, fields: results.data, bad: err !== undefined })
    },
  })

  const [header, ...body] = records
  if (!header || header.bad) return { rows: [], errors, columns: [] }

  const cols = header.fields.map((h) => h.trim().toLowerCase())
  const idx = (name: string) => cols.indexOf(name)
  const iFront = idx('frente')
  if (iFront < 0)
    return {
      rows: [],
      errors: [
        {
          line: 1,
          message:
            'A primeira linha precisa ser o cabeçalho, com a coluna "frente" (ex.: frente,verso)',
        },
      ],
      columns: [],
    }
  const iBack = idx('verso')
  const iType = idx('tipo')
  const iDeck = idx('baralho')
  const iTags = idx('etiquetas')
  const columns: CsvColumn[] = []
  if (iBack >= 0) columns.push('verso')
  if (iType >= 0) columns.push('tipo')
  if (iDeck >= 0) columns.push('baralho')
  if (iTags >= 0) columns.push('etiquetas')
  const get = (fields: string[], i: number) => (i < 0 ? '' : (fields[i] ?? ''))

  const rows: CsvRow[] = []
  for (const { line, fields, bad } of body) {
    if (bad) continue
    const front = unescapeFormula(get(fields, iFront))
    if (front.trim() === '') {
      errors.push({ line, message: 'Frente vazia' })
      continue
    }
    const rawType = get(fields, iType).trim()
    const type = rawType === '' ? 'basico' : rawType.toLowerCase()
    if (!isNoteType(type)) {
      errors.push({ line, message: `Tipo desconhecido: "${rawType}"` })
      continue
    }
    if (type === 'lacuna' && clozeIndices(front).length === 0) {
      errors.push({ line, message: 'Lacuna sem {{c1::...}}' })
      continue
    }
    const deck = unescapeFormula(get(fields, iDeck)).trim()
    const row: CsvRow = {
      line,
      front,
      back: unescapeFormula(get(fields, iBack)),
      type,
      deck: deck === '' ? null : deck,
      tags: normalizeTags(unescapeFormula(get(fields, iTags)).split(/\s+/)),
    }
    const overLimit = limitError(row)
    if (overLimit !== null) {
      errors.push({ line, message: overLimit })
      continue
    }
    rows.push(row)
  }
  errors.sort((a, b) => a.line - b.line)
  return { rows, errors, columns }
}

/** Motivo pelo qual o servidor recusaria a linha (limites do sync), ou `null` se ela cabe. */
function limitError(row: CsvRow): string | null {
  if (row.front.length > LIMITS.noteText) return 'Frente longa demais'
  if (row.back.length > LIMITS.noteText) return 'Verso longo demais'
  if (row.deck !== null && row.deck.length > LIMITS.deckName) return 'Nome de baralho longo demais'
  if (row.tags.length > LIMITS.maxTags) return `Mais de ${LIMITS.maxTags} etiquetas`
  if (row.tags.some((t) => t.length > LIMITS.tagLength)) return 'Etiqueta longa demais'
  const texts = [row.front, row.back, row.deck ?? '', ...row.tags]
  if (!texts.every(isWellFormedText)) return 'Texto com caracteres inválidos'
  return null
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

function csvField(raw: string): string {
  const s = /^'*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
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
