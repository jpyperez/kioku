import { validateFsrs6Params } from '@kioku/core'
import { describe, expect, it } from 'vitest'
import { bindingOptimize } from './optimizer'
import { syntheticItems } from './probe-items'

describe('bindingOptimize', () => {
  it('devolve 21 pesos válidos e perdas finitas', async () => {
    const res = await bindingOptimize(syntheticItems(), null)
    expect(validateFsrs6Params(res.params)).toBe(true)
    expect(Number.isFinite(res.lossBefore)).toBe(true)
    expect(Number.isFinite(res.lossAfter)).toBe(true)
  }, 120_000)
})
