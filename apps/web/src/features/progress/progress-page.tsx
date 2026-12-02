import { MIN_RETENTION_REVIEWS } from '@kioku/core'
import { getProgressSummary, type ProgressAchievement, type ProgressDay } from '@kioku/data'
import { useLiveData } from '../../data/app-data'
import { t } from '../../strings/pt-BR'
import { formatStudyDay } from '../../ui/format'
import { StreakBadges } from '../streak/streak-badges'

// O dia de estudo vira na hora de virada (dayRolloverHour): reler de vez em quando.
const LIVE_CLOCK = { refreshMs: 30_000 }

const cardBase = 'rounded-card border bg-surface-raised'
const cardClass = `${cardBase} border-line`

// Estado nunca só por cor: preenchido (cumprido), só contorno (protegido), apagado (sem estudo).
function cellClass(day: ProgressDay, today: string): string {
  const base = 'aspect-square rounded-[3px] border'
  const ring =
    day.studyDay === today ? ' ring-2 ring-ink ring-offset-1 ring-offset-surface-raised' : ''
  if (day.status === 'met') return `${base} border-accent bg-accent${ring}`
  if (day.status === 'frozen') return `${base} border-accent bg-transparent${ring}`
  return `${base} border-transparent bg-line/40${ring}`
}

function Swatch({ kind }: { kind: 'met' | 'frozen' | 'none' }) {
  const cls =
    kind === 'met'
      ? 'border-accent bg-accent'
      : kind === 'frozen'
        ? 'border-accent bg-transparent'
        : 'border-transparent bg-line/40'
  return <span aria-hidden className={`inline-block size-3 rounded-[3px] border ${cls}`} />
}

function Achievement({ a }: { a: ProgressAchievement }) {
  const pct = Math.min(100, Math.round((a.value / a.threshold) * 100))
  return (
    <li
      data-unlocked={a.unlocked}
      className={`flex flex-col items-center gap-1.5 p-3 text-center ${cardBase} ${
        a.unlocked ? 'border-accent text-accent' : 'border-line text-ink-muted'
      }`}
    >
      <span
        aria-hidden
        className={`flex size-14 items-center justify-center rounded-full border-2 font-content text-base font-semibold tabular-nums ${
          a.unlocked ? 'border-accent bg-accent/10' : 'border-line'
        }`}
      >
        {a.threshold.toLocaleString('pt-BR')}
      </span>
      <span className="font-content text-sm font-semibold">{t.progress.achievementName(a.id)}</span>
      {a.unlocked ? (
        <span className="text-xs font-medium">{t.progress.unlocked}</span>
      ) : (
        <>
          <span className="text-xs tabular-nums">
            {t.progress.achievementProgress(a.value, a.threshold)}
          </span>
          <span aria-hidden className="h-1.5 w-full overflow-hidden rounded-full bg-line/40">
            <span className="block h-full bg-accent" style={{ width: `${pct}%` }} />
          </span>
        </>
      )}
    </li>
  )
}

export function ProgressPage() {
  const data = useLiveData((c) => getProgressSummary(c), LIVE_CLOCK)

  if (!data) {
    return (
      <div className="mx-auto max-w-2xl p-4">
        <h1 className="font-content text-2xl font-semibold">{t.progress.title}</h1>
        <p className="text-ink-muted">{t.common.loading}</p>
      </div>
    )
  }

  const days = data.weeks.flat().filter((d): d is ProgressDay => d !== null)
  const met = days.filter((d) => d.status === 'met').length
  const frozen = days.filter((d) => d.status === 'frozen').length

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-3 p-4">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-content text-2xl font-semibold">{t.progress.title}</h1>
          <p className="text-ink-muted">{t.progress.summary(data.current, data.longest)}</p>
        </div>
        <StreakBadges
          current={data.current}
          goalMetToday={data.goalMetToday}
          freezes={data.freezes}
          nextFreezeIn={data.nextFreezeIn}
        />
      </header>

      <section className={`flex flex-col gap-3 p-3 ${cardClass}`}>
        <h2 className="font-content text-base font-semibold">{t.progress.heatmapHeading}</h2>
        <div
          role="img"
          aria-label={t.progress.heatmapLabel(met, frozen)}
          className="grid w-full max-w-[26rem] auto-cols-fr grid-flow-col grid-rows-7 gap-1"
        >
          {data.weeks.flatMap((week) =>
            week.map((day, i) =>
              day ? (
                <span
                  // biome-ignore lint/suspicious/noArrayIndexKey: posição fixa na grade
                  key={day.studyDay + i}
                  aria-hidden
                  title={formatStudyDay(day.studyDay)}
                  className={cellClass(day, data.studyDay)}
                />
              ) : (
                // biome-ignore lint/suspicious/noArrayIndexKey: posição fixa na grade
                <span key={`n${i}`} aria-hidden className="aspect-square" />
              ),
            ),
          )}
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
          {(['met', 'frozen', 'none'] as const).map((k) => (
            <li key={k} className="flex items-center gap-1.5">
              <Swatch kind={k} />
              {t.progress.legend[k]}
            </li>
          ))}
        </ul>
      </section>

      <section className={`flex flex-col gap-1 p-3 ${cardClass}`}>
        <h2 className="font-content text-base font-semibold">{t.progress.loadHeading}</h2>
        <p>
          {data.retention.rate === null
            ? t.progress.retentionFew(data.retention.reviews, MIN_RETENTION_REVIEWS)
            : t.progress.retention(Math.round(data.retention.rate * 100))}
        </p>
        <p className="text-ink-muted">
          {t.progress.upcoming(data.upcoming.next7, data.upcoming.next30)}
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-content text-base font-semibold">{t.progress.achievementsHeading}</h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {data.achievements.map((a) => (
            <Achievement key={a.id} a={a} />
          ))}
        </ul>
      </section>
    </div>
  )
}
