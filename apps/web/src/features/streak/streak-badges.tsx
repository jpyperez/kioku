import { Link } from '@tanstack/react-router'
import { t } from '../../strings/pt-BR'
import { useToast } from '../../ui/toast'
import { Flame } from './flame'
import { Snowflake } from './snowflake'

/** Chama (sequência atual) e floco (proteções); o floco diz em quantos dias vem a próxima. */
export function StreakBadges({
  current,
  goalMetToday,
  freezes,
  nextFreezeIn,
  flameLinksToProgress = false,
}: {
  current: number
  goalMetToday: boolean
  freezes: number
  nextFreezeIn: number
  /** Em Hoje: tocar na chama abre a tela de Progresso. */
  flameLinksToProgress?: boolean
}) {
  const toast = useToast()
  const flame = (
    <>
      <Flame lit={goalMetToday} className="h-6 w-6" />
      {current > 0 ? (
        <span className="font-content text-lg font-semibold tabular-nums">{current}</span>
      ) : null}
    </>
  )
  return (
    <div className="flex items-center gap-3">
      {flameLinksToProgress ? (
        <Link
          to="/progresso"
          data-lit={goalMetToday}
          aria-label={current > 0 ? t.streak.label(current) : t.progress.title}
          className="flex min-h-11 items-center gap-1 rounded-control px-1 focus-visible:outline-2 focus-visible:outline-focus"
        >
          {flame}
        </Link>
      ) : (
        <div
          data-lit={goalMetToday}
          {...(current > 0 ? { role: 'img', 'aria-label': t.streak.label(current) } : {})}
          className="flex items-center gap-1"
        >
          {flame}
        </div>
      )}
      <button
        type="button"
        aria-label={t.streak.freezesLabel(freezes)}
        title={t.streak.nextFreeze(nextFreezeIn)}
        onClick={() => toast(t.streak.nextFreeze(nextFreezeIn))}
        data-empty={freezes === 0}
        className={`flex min-h-11 items-center gap-1 rounded-control px-1 focus-visible:outline-2 focus-visible:outline-focus ${freezes === 0 ? 'text-ink-muted' : 'text-accent'}`}
      >
        <Snowflake className="size-6" />
        <span className="font-content text-lg font-semibold tabular-nums">{freezes}</span>
      </button>
    </div>
  )
}
