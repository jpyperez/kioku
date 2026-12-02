import { describe, expect, it } from 'vitest'
import { cardTextClass, cardTextSize } from './card-text-size'

const chars = (n: number) => 'a'.repeat(n)

describe('cardTextSize', () => {
  it.each([
    ['파', 'huge'],
    ['あい', 'huge'],
    ['こんにちは', 'large'],
    ['あ (a)', 'large'],
    [chars(12), 'large'],
    [chars(13), 'medium'],
    [chars(40), 'medium'],
    [chars(41), 'base'],
  ] as const)('%s → %s', (source, expected) => {
    expect(cardTextSize(source)).toBe(expected)
  })

  it('usa a linha mais longa: 2 e 3 linhas curtas continuam grandes', () => {
    expect(cardTextSize('abcd\nefgh')).toBe('huge')
    expect(cardTextSize('abcd\nefgh\nijkl')).toBe('huge')
    expect(cardTextSize('abcde\nfghij\nklmno')).toBe('large')
  })

  it('mais de 3 linhas ou mais de 40 caracteres no total usa o tamanho padrão', () => {
    expect(cardTextSize('a\nb\nc\nd')).toBe('base')
    expect(cardTextSize(`${chars(15)}\n${chars(15)}\n${chars(15)}`)).toBe('base')
  })

  it('conta só o texto visível, sem a marcação inline', () => {
    expect(cardTextSize('**olá**')).toBe('huge')
    expect(cardTextSize('`ab`')).toBe('huge')
    expect(cardTextSize('$x$')).toBe('huge')
    expect(cardTextSize('[oi](https://exemplo.com/um/endereco/bem/longo)')).toBe('huge')
  })

  it.each([['```js\nlet a\n```'], ['$$\nx^2\n$$'], ['- a'], ['1. a'], ['![](x.png)']])(
    'conteúdo estruturado %j usa o tamanho padrão',
    (source) => {
      expect(cardTextSize(source)).toBe('base')
    },
  )

  it.each([[''], ['   '], ['**']])('texto vazio ou só marcação %j não quebra', (source) => {
    expect(cardTextSize(source)).toBe('base')
  })

  it('hangul decomposto e emoji composto contam como um caractere', () => {
    expect(cardTextSize('한')).toBe('huge')
    expect(cardTextSize('👨‍👩‍👧')).toBe('huge')
  })
})

describe('cardTextClass', () => {
  it('huge: 4 caracteres de 1em cabem numa linha em 320px (22vw por caractere não cabia)', () => {
    const vw = Number(/(\d+)vw/.exec(cardTextClass('huge'))?.[1])
    // 4 caracteres + 48px de margem do cartão (15vw a 320px) precisam caber em 100vw
    expect(vw * 4 + 15).toBeLessThanOrEqual(100)
  })
  it('o mínimo em rem nunca passa do limite em vw na menor tela (320px, base 16px)', () => {
    const m = /clamp\(([\d.]+)rem,(\d+)vw/.exec(cardTextClass('huge'))
    expect(Number(m?.[1]) * 16).toBeLessThanOrEqual((Number(m?.[2]) * 320) / 100)
  })

  it('base não acrescenta classe', () => {
    expect(cardTextClass('base')).toBe('')
  })
  it.each(['huge', 'large', 'medium'] as const)('%s centraliza e usa clamp()', (size) => {
    const cls = cardTextClass(size)
    expect(cls).toContain('text-center')
    expect(cls).toContain('text-[clamp(')
  })
})
