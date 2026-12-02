import type { Rating } from '@kioku/core'
import { useEffect, useState } from 'react'
import { CloseIcon, EasyIcon, GoodIcon, HardIcon } from '../../ui/icons'

const SHOW_MS = 2000

const BY_RATING = {
  1: { Icon: CloseIcon, color: 'text-grade-again' },
  2: { Icon: HardIcon, color: 'text-grade-hard' },
  3: { Icon: GoodIcon, color: 'text-grade-good' },
  4: { Icon: EasyIcon, color: 'text-grade-easy' },
} as const

/**
 * Lembrete da nota dada a este cartão da última vez: aparece ~2 s e some sozinho, antes mesmo de
 * revelar a resposta. Só visual (a informação vai no texto escondido do cartão).
 */
export function LastRatingBadge({ rating }: { rating: Rating }) {
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    const id = setTimeout(() => setVisible(false), SHOW_MS)
    return () => clearTimeout(id)
  }, [])
  const { Icon, color } = BY_RATING[rating]
  return (
    <span
      data-testid="last-rating-badge"
      data-rating={rating}
      data-state={visible ? 'visible' : 'hidden'}
      aria-hidden="true"
      className={`pointer-events-none absolute top-3 right-3 grid size-12 place-items-center rounded-card border border-line bg-surface-raised transition-opacity duration-300 ${color} ${visible ? 'opacity-100' : 'opacity-0'}`}
    >
      <Icon className="size-6" />
    </span>
  )
}
