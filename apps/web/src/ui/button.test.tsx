import { describe, expect, it } from 'vitest'
import { buttonClass } from './button'

describe('buttonClass', () => {
  it('o tamanho sm também tem alvo de toque de 44px', () => {
    const cls = buttonClass('secondary', '', 'sm')
    expect(cls).toContain('min-h-11')
    expect(cls).toContain('min-w-11')
    expect(cls).not.toContain('min-h-10')
  })
})
