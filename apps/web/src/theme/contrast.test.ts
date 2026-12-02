import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(resolve(process.cwd(), 'src/theme/tokens.css'), 'utf8')

function block(mode: 'light' | 'dark'): Record<string, string> {
  const re = new RegExp(
    `\\[data-theme=["']washi["']\\]\\[data-mode=["']${mode}["']\\]\\s*\\{([^}]*)\\}`,
  )
  const m = re.exec(css)
  if (!m?.[1]) throw new Error(`bloco ${mode} ausente em tokens.css`)
  const prims: Record<string, string> = {}
  for (const d of css.matchAll(/(--wa-[\w-]+):\s*(#[0-9a-fA-F]{6})/g)) {
    prims[d[1] as string] = d[2] as string
  }
  const out: Record<string, string> = {}
  for (const d of m[1].matchAll(/--k-([\w-]+):\s*var\((--wa-[\w-]+)\)/g)) {
    out[d[1] as string] = prims[d[2] as string] as string
  }
  return out
}

function lum(hex: string): number {
  const ch = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * (ch[0] as number) + 0.7152 * (ch[1] as number) + 0.0722 * (ch[2] as number)
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

describe.each(['light', 'dark'] as const)('contraste (%s)', (mode) => {
  const c = block(mode)
  const get = (k: string) => c[k] as string
  it.each([
    ['ink', 'surface', 4.5],
    ['ink-muted', 'surface', 4.5],
    ['ink', 'surface-raised', 4.5],
    ['accent-ink', 'accent', 4.5],
    ['accent', 'surface', 4.5],
    ['danger', 'surface', 4.5],
    ['focus', 'surface', 3],
    ['line', 'surface', 3],
    // Ícones do selo da última resposta (gráfico, 3:1) sobre a base e sobre o próprio selo.
    ['grade-again', 'surface', 3],
    ['grade-hard', 'surface', 3],
    ['grade-good', 'surface', 3],
    ['grade-easy', 'surface', 3],
    ['grade-again', 'surface-raised', 3],
    ['grade-hard', 'surface-raised', 3],
    ['grade-good', 'surface-raised', 3],
    ['grade-easy', 'surface-raised', 3],
  ])('%s sobre %s ≥ %d', (fg, bg, min) => {
    expect(ratio(get(fg), get(bg))).toBeGreaterThanOrEqual(min)
  })
})
