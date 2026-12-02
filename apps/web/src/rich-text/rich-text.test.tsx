import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { RichText } from './rich-text'

function html(source: string) {
  const { container } = render(<RichText source={source} />)
  return container
}

describe('RichText', () => {
  it('negrito e código inline', () => {
    const c = html('**negrito** e `x`')
    expect(c.querySelector('strong')).toHaveTextContent('negrito')
    expect(c.querySelector('code')).toHaveTextContent('x')
  })

  it('KaTeX renderiza fórmulas e bloqueia href perigoso', () => {
    const ok = html('$a^2$')
    expect(ok.querySelector('.katex')).not.toBeNull()
    const bad = html('$href{javascript:alert(1)}{x}$ e $$href{javascript:alert(1)}{y}$$')
    expect(bad.querySelector('a')).toBeNull()
    expect(bad.innerHTML).not.toMatch(/href=["']?javascript/i)
  })

  it('HTML cru não executa: sem script, img nem onerror', () => {
    const c = html('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\ntexto')
    expect(c.querySelector('script')).toBeNull()
    expect(c.querySelector('img')).toBeNull()
    expect(c.innerHTML).not.toMatch(/onerror=/i)
    expect(c).toHaveTextContent('texto')
  })

  it('links: javascript: some, https vira link seguro', () => {
    const bad = html('[x](javascript:alert(1))')
    expect(bad.querySelector('a[href^="javascript"]')).toBeNull()
    expect(bad).toHaveTextContent('x')
    const ok = html('[ok](https://exemplo.com)')
    const a = ok.querySelector('a')
    expect(a).toHaveAttribute('href', 'https://exemplo.com')
    expect(a).toHaveAttribute('rel', 'noopener noreferrer')
    expect(a).toHaveAttribute('target', '_blank')
    const mail = html('[m](mailto:a@b.com)')
    expect(mail.querySelector('a')).toHaveAttribute('href', 'mailto:a@b.com')
  })

  it('imagens markdown não viram <img>', () => {
    const c = html('![x](https://exemplo.com/a.png)')
    expect(c.querySelector('img')).toBeNull()
  })

  it('bloco de código vira pre>code, com e sem realce', async () => {
    const c = html('```ts\nconst a: number = 1\n```')
    expect(c.querySelector('pre > code')).toHaveTextContent('const a: number = 1')
    await waitFor(() => expect(c.querySelector('pre code .hljs-keyword')).not.toBeNull())
    expect(c.querySelector('pre > code')).toHaveTextContent('const a: number = 1')
  })

  it('linguagem desconhecida segue como texto simples', async () => {
    const c = html('```klingon\nqapla\n```')
    expect(c.querySelector('pre > code')).toHaveTextContent('qapla')
  })

  it('fonte vazia não quebra; 50 mil caracteres renderiza', () => {
    expect(() => html('')).not.toThrow()
    const long = `${'palavra '.repeat(7000)}`
    expect(long.length).toBeGreaterThan(50000)
    const c = html(long)
    expect(c.textContent?.length).toBeGreaterThan(40000)
  })

  it('não usa CDN', () => {
    const spy = vi.spyOn(globalThis, 'fetch')
    html('$x$ `y`')
    expect(spy).not.toHaveBeenCalled()
    screen.getByText('y')
    spy.mockRestore()
  })
})

describe('rich-text.css', () => {
  it('a entrelinha padrão fica numa camada, para os utilitários do Tailwind (leading-*) vencerem', async () => {
    const { readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    const css = readFileSync(resolve(__dirname, 'rich-text.css'), 'utf8')
    expect(css).toMatch(/@layer\s+components\s*\{\s*\.rich-text\s*\{[^}]*line-height:\s*1\.6/)
  })
})
