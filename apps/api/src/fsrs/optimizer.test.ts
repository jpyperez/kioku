import { type FsrsItem, validateFsrs6Params } from '@kioku/core'
import { describe, expect, it } from 'vitest'
import { bindingOptimize } from './optimizer'

/** Gerador determinístico (mulberry32). */
function rng(seed: number) {
  let a = seed
  return () => {
    a += 0x6d2b79f5
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** ~1.500 cartões sintéticos, cada um com 3 a 8 revisões, e seus itens por prefixo. */
function syntheticItems(): FsrsItem[] {
  const r = rng(42)
  const items: FsrsItem[] = []
  for (let c = 0; c < 400; c++) {
    const steps: FsrsItem = [{ rating: (1 + Math.floor(r() * 4)) as 1 | 2 | 3 | 4, deltaT: 0 }]
    const n = 3 + Math.floor(r() * 6)
    for (let i = 1; i < n; i++) {
      const gap = Math.max(1, Math.round(1.8 ** i * (0.5 + r())))
      steps.push({ rating: r() < 0.8 ? 3 : 1, deltaT: gap })
    }
    for (let len = 2; len <= steps.length; len++) items.push(steps.slice(0, len))
  }
  return items
}

describe('bindingOptimize', () => {
  it('devolve 21 pesos válidos e perdas finitas', async () => {
    const res = await bindingOptimize(syntheticItems(), null)
    expect(validateFsrs6Params(res.params)).toBe(true)
    expect(Number.isFinite(res.lossBefore)).toBe(true)
    expect(Number.isFinite(res.lossAfter)).toBe(true)
  }, 120_000)
})
