import { describe, expect, it } from 'vitest'
import { normalizeTag, normalizeTags } from './tags'

describe('tags', () => {
  it('normalizeTag apara e troca espaços internos por hífen', () => {
    expect(normalizeTag('  a  b ')).toBe('a-b')
  })

  it('normalizeTags normaliza, descarta vazias e remove duplicatas na ordem', () => {
    expect(normalizeTags(['a b', 'a-b', '', 'c'])).toEqual(['a-b', 'c'])
  })
})
