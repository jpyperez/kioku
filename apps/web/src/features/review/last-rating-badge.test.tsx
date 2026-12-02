import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LastRatingBadge } from './last-rating-badge'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const NAMES = ['again', 'hard', 'good', 'easy'] as const

describe('LastRatingBadge', () => {
  it('aparece na hora e some sozinho depois de 2 segundos', () => {
    render(<LastRatingBadge rating={1} />)
    const badge = screen.getByTestId('last-rating-badge')
    expect(badge).toHaveAttribute('data-state', 'visible')
    act(() => {
      vi.advanceTimersByTime(1999)
    })
    expect(badge).toHaveAttribute('data-state', 'visible')
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(badge).toHaveAttribute('data-state', 'hidden')
  })

  it.each([1, 2, 3, 4] as const)(
    'nota %d: ícone próprio, decorativo e com a cor do seu token',
    (rating) => {
      render(<LastRatingBadge rating={rating} />)
      const badge = screen.getByTestId('last-rating-badge')
      expect(badge).toHaveAttribute('aria-hidden', 'true')
      expect(badge).toHaveAttribute('data-rating', String(rating))
      expect(badge.querySelector('svg')).not.toBeNull()
      expect(badge.className).toContain(`text-grade-${NAMES[rating - 1]}`)
    },
  )

  it('os quatro ícones são diferentes entre si (não dependem só da cor)', () => {
    const shapes = ([1, 2, 3, 4] as const).map((r) => {
      const { unmount } = render(<LastRatingBadge rating={r} />)
      const d = screen.getByTestId('last-rating-badge').querySelector('svg')?.innerHTML
      unmount()
      return d
    })
    expect(new Set(shapes).size).toBe(4)
  })
})
