import { clozeIndices } from '@kioku/core'
import { t } from '../../strings/pt-BR'

export type Format = 'bold' | 'italic' | 'code' | 'math' | 'cloze'

const WRAP: Record<Exclude<Format, 'cloze'>, string> = {
  bold: '**',
  italic: '*',
  code: '`',
  math: '$',
}

/** Envolve a seleção [start, end) de `value` e devolve o novo texto e a nova seleção. */
export function applyFormat(
  value: string,
  start: number,
  end: number,
  format: Format,
  clozeSource: string = value,
): { value: string; start: number; end: number } {
  const selected = value.slice(start, end)
  let open: string
  let close: string
  if (format === 'cloze') {
    const next = Math.max(0, ...clozeIndices(clozeSource)) + 1
    open = `{{c${next}::`
    close = '}}'
  } else {
    open = close = WRAP[format]
  }
  return {
    value: value.slice(0, start) + open + selected + close + value.slice(end),
    start: start + open.length,
    end: start + open.length + selected.length,
  }
}

const buttons: { format: Format; label: string; glyph: string }[] = [
  { format: 'bold', label: t.editor.fmt.bold, glyph: 'B' },
  { format: 'italic', label: t.editor.fmt.italic, glyph: 'I' },
  { format: 'code', label: t.editor.fmt.code, glyph: '</>' },
  { format: 'math', label: t.editor.fmt.math, glyph: '∑' },
  { format: 'cloze', label: t.editor.fmt.cloze, glyph: '[…]' },
]

export function FormatToolbar({
  onFormat,
  withCloze,
}: {
  onFormat(format: Format): void
  withCloze: boolean
}) {
  return (
    <div role="toolbar" aria-label={t.editor.fmt.label} className="flex flex-wrap gap-1">
      {buttons
        .filter((b) => withCloze || b.format !== 'cloze')
        .map((b) => (
          <button
            key={b.format}
            type="button"
            aria-label={b.label}
            title={b.label}
            // não rouba o foco do campo: a seleção do textarea precisa continuar lá
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onFormat(b.format)}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-control border border-line bg-surface-raised font-mono text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus"
          >
            <span aria-hidden="true">{b.glyph}</span>
          </button>
        ))}
    </div>
  )
}
