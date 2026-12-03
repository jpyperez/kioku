import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { t } from '../../strings/pt-BR'
import { StreakNotice } from './streak-notice'

describe('StreakNotice', () => {
  it('uma proteção usada: texto no singular', () => {
    render(<StreakNotice notice={{ kind: 'frozen', days: 1 }} />)
    expect(screen.getByRole('status')).toHaveTextContent('Uma proteção salvou sua sequência')
  })

  it('várias proteções usadas: texto no plural com a contagem', () => {
    render(<StreakNotice notice={{ kind: 'frozen', days: 3 }} />)
    expect(screen.getByRole('status')).toHaveTextContent('3 proteções salvaram sua sequência')
    expect(t.streak.noticeFrozen(2)).toBe('2 proteções salvaram sua sequência')
  })

  it('sequência quebrada: avisa que recomeça hoje', () => {
    render(<StreakNotice notice={{ kind: 'broken' }} />)
    expect(screen.getByRole('status')).toHaveTextContent(t.streak.noticeBroken)
  })
})
