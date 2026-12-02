import type { StreakSummary } from '@kioku/data'
import { t } from '../../strings/pt-BR'

export function StreakNotice({ notice }: { notice: NonNullable<StreakSummary['notice']> }) {
  return (
    <p
      role="status"
      className="rounded-card border border-line bg-surface-raised px-3 py-2 text-sm text-ink-muted"
    >
      {notice.kind === 'frozen' ? t.streak.noticeFrozen(notice.days) : t.streak.noticeBroken}
    </p>
  )
}
