import { describe, expect, it } from 'vitest'
import { computeRetention, countUpcoming, MIN_RETENTION_REVIEWS } from './stats'
import type { Rating, StudyDay } from './types'

const TODAY: StudyDay = '2026-03-31'
let seq = 0
const log = (cardId: string, rating: Rating, studyDay: StudyDay) => ({
  cardId,
  rating,
  studyDay,
  reviewedAt: ++seq,
})

describe('computeRetention', () => {
  it('sem revisões: taxa nula e zero revisões', () => {
    expect(computeRetention([], TODAY)).toEqual({ rate: null, reviews: 0 })
  })

  it('ignora a primeira revisão de cada cartão', () => {
    const logs = [log('a', 1, '2026-03-30'), log('a', 3, '2026-03-31')]
    expect(computeRetention(logs, TODAY, 30, 1)).toEqual({ rate: 1, reviews: 1 })
  })

  it('conta só os últimos 30 dias, mas usa o histórico todo para achar a primeira revisão', () => {
    const logs = [
      log('a', 3, '2026-01-01'), // primeira, fora da janela
      log('a', 1, '2026-02-01'), // fora da janela (mais de 30 dias)
      log('a', 3, '2026-03-02'), // dentro (29 dias atrás)
      log('a', 1, '2026-03-31'),
    ]
    expect(computeRetention(logs, TODAY, 30, 1)).toEqual({ rate: 0.5, reviews: 2 })
  })

  it('Errei é lapso; Difícil, Bom e Fácil contam como lembrado', () => {
    const logs = [log('a', 3, '2026-03-01')]
    for (const r of [1, 2, 3, 4] as const) logs.push(log('a', r, '2026-03-31'))
    expect(computeRetention(logs, TODAY, 30, 1)).toEqual({ rate: 0.75, reviews: 4 })
  })

  it('abaixo do mínimo de revisões a taxa é nula, mas a contagem aparece', () => {
    const logs = [log('a', 3, '2026-03-01'), log('a', 3, '2026-03-31')]
    expect(MIN_RETENTION_REVIEWS).toBeGreaterThan(1)
    expect(computeRetention(logs, TODAY)).toEqual({ rate: null, reviews: 1 })
  })
})

describe('countUpcoming', () => {
  it('atrasados e de hoje entram nos dois totais; limites 7 e 30 dias', () => {
    const days: StudyDay[] = [
      '2026-03-01', // atrasado
      '2026-03-31', // hoje
      '2026-04-06', // +6: último dia dos 7
      '2026-04-07', // +7: fora dos 7
      '2026-04-29', // +29: último dia dos 30
      '2026-04-30', // +30: fora
    ]
    expect(countUpcoming(days, TODAY)).toEqual({ next7: 3, next30: 5 })
  })

  it('vazio', () => {
    expect(countUpcoming([], TODAY)).toEqual({ next7: 0, next30: 0 })
  })
})
