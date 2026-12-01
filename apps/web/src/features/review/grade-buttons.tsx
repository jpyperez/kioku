import type { Rating } from '@kioku/core'
import { t } from '../../strings/pt-BR'

// Uma única string de classes para os quatro: nenhuma nota tem peso visual maior que outra.
const gradeClass =
  'flex min-h-14 flex-1 flex-col items-center justify-center rounded-control border border-line bg-surface-raised px-2 py-2 font-ui text-ink focus-visible:outline-2 focus-visible:outline-focus'

const RATINGS: Rating[] = [1, 2, 3, 4]

export function GradeButtons({
  intervals,
  onRate,
}: {
  intervals: Record<Rating, { label: string }>
  onRate(rating: Rating): void
}) {
  return (
    <div className="flex gap-2">
      {RATINGS.map((r) => (
        <button
          key={r}
          type="button"
          className={gradeClass}
          aria-label={t.review.gradeAria(t.review.grades[r], intervals[r].label)}
          onClick={() => onRate(r)}
        >
          <span className="text-base font-medium">{t.review.grades[r]}</span>
          <span className="text-xs text-ink-muted">{intervals[r].label}</span>
        </button>
      ))}
    </div>
  )
}
