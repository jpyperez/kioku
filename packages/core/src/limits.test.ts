import { describe, expect, it } from 'vitest'
import { isInt4NonNegative, isWellFormedText, LIMITS } from './limits'

describe('LIMITS', () => {
  it('traz os valores aceitos pelo servidor', () => {
    expect(LIMITS).toMatchObject({
      maxRecords: 1_000,
      idLength: 100,
      deckName: 500,
      noteText: 100_000,
      tagLength: 200,
      maxTags: 50,
      timezone: 100,
      studyDay: 100,
      int4Max: 2_147_483_647,
      rolloverHourMin: 0,
      rolloverHourMax: 23,
    })
  })
})

describe('isWellFormedText', () => {
  it('aceita texto comum, acentos e pares de surrogates (emoji)', () => {
    expect(isWellFormedText('')).toBe(true)
    expect(isWellFormedText('ação 😀 日本')).toBe(true)
  })

  it('recusa NUL', () => {
    expect(isWellFormedText('a\u0000b')).toBe(false)
  })

  it('recusa surrogates soltos (alto ou baixo)', () => {
    expect(isWellFormedText('a\uD800')).toBe(false)
    expect(isWellFormedText('\uDC00b')).toBe(false)
    expect(isWellFormedText('\uDE00\uD83D')).toBe(false)
  })
})

describe('isInt4NonNegative', () => {
  it('aceita inteiros de 0 ao máximo do int4', () => {
    expect(isInt4NonNegative(0)).toBe(true)
    expect(isInt4NonNegative(LIMITS.int4Max)).toBe(true)
  })

  it('recusa negativos, frações, acima do int4 e não finitos', () => {
    expect(isInt4NonNegative(-1)).toBe(false)
    expect(isInt4NonNegative(1.5)).toBe(false)
    expect(isInt4NonNegative(LIMITS.int4Max + 1)).toBe(false)
    expect(isInt4NonNegative(Number.NaN)).toBe(false)
    expect(isInt4NonNegative(Number.POSITIVE_INFINITY)).toBe(false)
  })
})
