import { describe, expect, it } from 'vitest'
import { foldText, matchesQuery } from './search'

describe('foldText', () => {
  it('minúsculas, sem acentos, espaços colapsados', () => {
    expect(foldText('  AÇÃO  Café ')).toBe('acao cafe')
  })
})

describe('matchesQuery', () => {
  it('ignora caixa e acentos', () => {
    expect(matchesQuery(['A ação rápida'], 'ACAO')).toBe(true)
  })
  it('não casa termo ausente', () => {
    expect(matchesQuery(['gato'], 'cachorro')).toBe(false)
  })
  it('termos em qualquer ordem', () => {
    expect(matchesQuery(['gato preto'], 'preto gato')).toBe(true)
  })
  it('consulta vazia ou só espaços casa sempre', () => {
    expect(matchesQuery(['x'], '   ')).toBe(true)
    expect(matchesQuery([], '')).toBe(true)
  })
  it('caracteres de regex são literais', () => {
    expect(matchesQuery(['a(b'], '(b')).toBe(true)
    expect(matchesQuery(['ab'], '.*')).toBe(false)
  })
  it('termos podem estar em campos diferentes', () => {
    expect(matchesQuery(['Paris', 'capital'], 'paris capital')).toBe(true)
  })
})
