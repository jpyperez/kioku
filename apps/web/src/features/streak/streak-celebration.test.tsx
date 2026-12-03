import type { StreakSummary } from '@kioku/data'
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '../../strings/pt-BR'
import { StreakCelebration } from './streak-celebration'

const week: StreakSummary['week'] = [
  { studyDay: '2026-11-26', status: 'missed' },
  { studyDay: '2026-11-27', status: 'none' },
  { studyDay: '2026-11-28', status: 'met' },
  { studyDay: '2026-11-29', status: 'frozen' },
  { studyDay: '2026-11-30', status: 'met' },
  { studyDay: '2026-12-01', status: 'met' },
  { studyDay: '2026-12-02', status: 'met' },
]

function stubMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

describe('StreakCelebration', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('começa no número anterior e passa ao atual depois do atraso', () => {
    stubMotion(false)
    render(<StreakCelebration before={4} current={5} week={week} />)
    expect(screen.getByTestId('streak-number')).toHaveTextContent('4')
    act(() => {
      vi.advanceTimersByTime(700)
    })
    expect(screen.getByTestId('streak-number')).toHaveTextContent('5')
  })

  it('com prefers-reduced-motion mostra direto o número atual', () => {
    stubMotion(true)
    render(<StreakCelebration before={4} current={5} week={week} />)
    expect(screen.getByTestId('streak-number')).toHaveTextContent('5')
  })

  it('o texto acessível já traz a sequência final', () => {
    stubMotion(false)
    render(<StreakCelebration before={4} current={5} week={week} />)
    expect(screen.getByRole('heading', { name: t.streak.label(5) })).toBeInTheDocument()
  })

  it('o título recebe o foco ao montar', () => {
    stubMotion(false)
    render(<StreakCelebration before={4} current={5} week={week} />)
    expect(screen.getByRole('heading', { name: t.streak.label(5) })).toHaveFocus()
  })

  it('cada dia da tira tem um rótulo diferente (sem letras repetidas)', () => {
    stubMotion(true)
    const { container } = render(<StreakCelebration before={4} current={5} week={week} />)
    const labels = [...container.querySelectorAll('[data-status] span.text-xs')].map(
      (el) => el.textContent,
    )
    expect(labels).toEqual(['qui', 'sex', 'sáb', 'dom', 'seg', 'ter', 'qua'])
    expect(new Set(labels).size).toBe(7)
  })

  it('a tira tem 7 dias e marca met e frozen de forma distinta', () => {
    stubMotion(true)
    const { container } = render(<StreakCelebration before={4} current={5} week={week} />)
    const items = container.querySelectorAll('[data-status]')
    expect(items).toHaveLength(7)
    const met = container.querySelector('[data-status="met"]')
    const frozen = container.querySelector('[data-status="frozen"]')
    expect(met?.innerHTML).not.toBe(frozen?.innerHTML)
    expect(met?.querySelector('svg')).not.toBeNull()
    expect(frozen?.querySelector('svg')).not.toBeNull()
    expect(items[6]).toHaveAttribute('aria-current', 'date')
  })
})
