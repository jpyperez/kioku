import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (rel: string) => readFileSync(resolve(__dirname, rel), 'utf8')
const fonts = read('./fonts.css')
const scripts = read('./fonts-scripts.css')
const tokens = read('./theme/tokens.css')
const stack = (name: string) => new RegExp(`${name}:s*([^;]+);`).exec(tokens)?.[1] ?? ''

const notoFaces = [...scripts.matchAll(/@font-face\s*\{[^}]*\}/g)]
  .map((m) => m[0])
  .filter((f) => /font-family:\s*"Noto /.test(f))

const eager = new Set<string>(JSON.parse(read('../font-slices.json')).eager)
function eagerCovers(family: string, cp: number): boolean {
  for (const m of scripts.matchAll(/@font-face\s*\{[^}]*\}/g)) {
    const face = m[0]
    if (!face.includes(`"${family}"`)) continue
    const file = /files\/([^)]+)\)/.exec(face)?.[1] ?? ''
    if (!eager.has(file)) continue
    const range = /unicode-range:\s*([^;]+);/.exec(face)?.[1] ?? ''
    for (const part of range.split(',')) {
      const [a, b] = part.trim().replace('U+', '').split('-')
      const lo = Number.parseInt(a ?? '0', 16)
      const hi = b ? Number.parseInt(b, 16) : lo
      if (cp >= lo && cp <= hi) return true
    }
  }
  return false
}

describe('fontes de escrita', () => {
  it('todo hiragana e katakana está numa fatia pré-cacheada (funciona offline)', () => {
    const missing: string[] = []
    for (const [a, b] of [
      [0x3041, 0x3096],
      [0x30a1, 0x30fa],
    ] as const) {
      for (let cp = a; cp <= b; cp++) {
        if (!eagerCovers('Noto Sans JP Variable', cp)) missing.push(String.fromCodePoint(cp))
      }
    }
    expect(missing).toEqual([])
  })

  it('fonts.css importa o CSS gerado das fontes de escrita', () => {
    expect(fonts).toContain('./fonts-scripts.css')
  })

  it('há faces Noto para japonês, coreano e hebraico', () => {
    for (const fam of ['Noto Sans JP Variable', 'Noto Sans KR Variable', 'Noto Serif Hebrew']) {
      expect(notoFaces.some((f) => f.includes(`"${fam}"`))).toBe(true)
    }
  })

  it('toda face Noto tem unicode-range e font-display: swap', () => {
    expect(notoFaces.length).toBeGreaterThan(0)
    for (const f of notoFaces) {
      expect(f).toMatch(/unicode-range:\s*U\+/)
      expect(f).toContain('font-display: swap')
    }
  })

  it('nenhuma face Noto cobre latim/ASCII (abaixo de U+0100): o latim fica no Source Serif', () => {
    for (const f of notoFaces) {
      const range = /unicode-range:\s*([^;]+);/.exec(f)?.[1] ?? ''
      for (const part of range.split(',')) {
        const lo = Number.parseInt(part.trim().replace('U+', '').split('-')[0] ?? '0', 16)
        expect(lo).toBeGreaterThanOrEqual(0x100)
      }
    }
  })

  it('pilha de conteúdo: Source Serif, Noto JP, KR, hebraico e termina em serif', () => {
    const s = stack('--font-content-stack')
    const order = [
      'Source Serif 4 Variable',
      'Noto Sans JP Variable',
      'Noto Sans KR Variable',
      'Noto Serif Hebrew',
    ]
    const at = order.map((n) => s.indexOf(n))
    expect(at.every((i) => i >= 0)).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
    expect(s.trim().endsWith('serif')).toBe(true)
  })

  it('pilha da interface: -apple-system primeiro, Inter de reserva', () => {
    const s = stack('--font-ui-stack')
    expect(s.trim().startsWith('-apple-system')).toBe(true)
    expect(s).toContain('Inter Variable')
  })
})
