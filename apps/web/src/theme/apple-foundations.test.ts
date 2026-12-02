import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8')
const read = (rel: string) => readFileSync(resolve(__dirname, rel), 'utf8')

describe('fundamentos de design (index.css)', () => {
  it('a raiz segue o tamanho de texto do sistema onde existir (-apple-system-body)', () => {
    expect(css).toMatch(
      /@supports\s*\(font:\s*-apple-system-body\)\s*\{[^}]*font:\s*-apple-system-body/,
    )
  })

  it('o atalho font da raiz não derruba a entrelinha (line-height: 1.5 depois dele)', () => {
    const block =
      /@supports\s*\(font:\s*-apple-system-body\)\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? ''
    expect(block.indexOf('line-height: 1.5')).toBeGreaterThan(
      block.indexOf('font: -apple-system-body'),
    )
  })

  it('a barra inferior tem material translúcido', () => {
    expect(css).toMatch(/\.nav-bar\s*\{[^}]*backdrop-filter/)
  })

  it('transparência reduzida e contraste maior viram fundo sólido na barra', () => {
    expect(css).toMatch(/@media \(prefers-reduced-transparency: reduce\)[\s\S]*\.nav-bar/)
    expect(css).toMatch(/@media \(prefers-contrast: more\)[\s\S]*\.nav-bar/)
  })

  it('h1 tem tracking negativo e entrelinha apertada', () => {
    const h1 = /h1\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(h1).toMatch(/letter-spacing:\s*-/)
    const lh = Number(/line-height:\s*([\d.]+)/.exec(h1)?.[1])
    expect(lh).toBeLessThan(1.3)
  })
})

describe('texto secundário', () => {
  it('intervalo dos botões de nota e contagens do baralho não usam text-xs', () => {
    expect(read('../features/review/grade-buttons.tsx')).not.toContain('text-xs')
    expect(read('../features/today/today-page.tsx')).not.toContain('text-xs')
  })
})
