import { describe, expect, it } from 'vitest'
import {
  buildFsrsItems,
  FSRS_MIN_NEW_REVIEWS,
  FSRS_MIN_REVIEWS,
  isEligibleForOptimization,
  validateFsrs6Params,
} from './fsrs-optimize'
import { defaultFsrs6Params } from './scheduler'
import type { Rating, StudyDay } from './types'

let n = 0
const log = (cardId: string, rating: Rating, studyDay: StudyDay, id = `l${++n}`) => ({
  id,
  cardId,
  rating,
  studyDay,
  reviewedAt: Date.parse(`${studyDay}T12:00:00Z`) + n,
})

describe('buildFsrsItems', () => {
  it('gera um item por prefixo a partir da 2ª revisão, com deltaT em dias de estudo', () => {
    const logs = [log('a', 3, '2026-01-01'), log('a', 3, '2026-01-04'), log('a', 1, '2026-01-04')]
    expect(buildFsrsItems(logs)).toEqual([
      [
        { rating: 3, deltaT: 0 },
        { rating: 3, deltaT: 3 },
      ],
      [
        { rating: 3, deltaT: 0 },
        { rating: 3, deltaT: 3 },
        { rating: 1, deltaT: 0 },
      ],
    ])
  })

  it('cartão com uma revisão não gera item', () => {
    expect(buildFsrsItems([log('a', 3, '2026-01-01')])).toEqual([])
  })

  it('deduplica por id', () => {
    const l1 = log('a', 3, '2026-01-01', 'x')
    const l2 = log('a', 3, '2026-01-02')
    expect(buildFsrsItems([l1, { ...l1 }, l2])).toHaveLength(1)
  })

  it('a ordem de entrada não importa', () => {
    const logs = [
      log('a', 3, '2026-01-01'),
      log('a', 2, '2026-01-05'),
      log('b', 4, '2026-01-02'),
      log('b', 1, '2026-01-09'),
    ]
    expect(buildFsrsItems([...logs].reverse())).toEqual(buildFsrsItems(logs))
  })
})

describe('validateFsrs6Params', () => {
  const ok = Array.from({ length: 21 }, (_, i) => i + 0.5)
  it('aceita exatamente 21 números finitos', () => {
    expect(validateFsrs6Params(ok)).toBe(true)
  })
  it('recusa tamanho errado, não finitos e outros tipos', () => {
    expect(validateFsrs6Params(ok.slice(1))).toBe(false)
    expect(validateFsrs6Params([...ok, 1])).toBe(false)
    expect(validateFsrs6Params([...ok.slice(1), Number.NaN])).toBe(false)
    expect(validateFsrs6Params([...ok.slice(1), Number.POSITIVE_INFINITY])).toBe(false)
    expect(validateFsrs6Params(null)).toBe(false)
    expect(validateFsrs6Params('x')).toBe(false)
  })
})

describe('defaultFsrs6Params', () => {
  it('é um conjunto válido de 21 pesos', () => {
    expect(validateFsrs6Params(defaultFsrs6Params())).toBe(true)
  })
})

describe('isEligibleForOptimization', () => {
  it('exige o mínimo total e o mínimo de novas', () => {
    expect(isEligibleForOptimization(FSRS_MIN_REVIEWS, FSRS_MIN_NEW_REVIEWS)).toBe(true)
    expect(isEligibleForOptimization(FSRS_MIN_REVIEWS - 1, FSRS_MIN_NEW_REVIEWS)).toBe(false)
    expect(isEligibleForOptimization(FSRS_MIN_REVIEWS, FSRS_MIN_NEW_REVIEWS - 1)).toBe(false)
  })
})
