import { getDeckCounts, getTodaySummary } from '@kioku/data'
import { Link } from '@tanstack/react-router'
import { useLiveData } from '../../data/app-data'
import { t } from '../../strings/pt-BR'
import { Button, buttonClass } from '../../ui/button'
import { formatDuration, formatStudyDay } from '../../ui/format'

export function TodayPage() {
  const data = useLiveData(async (c) => ({
    summary: await getTodaySummary(c),
    decks: await getDeckCounts(c),
  }))

  if (!data) {
    return (
      <div className="mx-auto max-w-2xl p-4">
        <h1 className="font-content text-2xl font-semibold">{t.today.title}</h1>
        <p className="text-ink-muted">{t.common.loading}</p>
      </div>
    )
  }

  const { summary, decks } = data
  const target = Math.max(1, summary.goal.target)
  const pct = summary.goalMet
    ? 100
    : Math.min(100, Math.round((summary.reviewedToday / target) * 100))
  const canStudyAll = summary.dueTotal + summary.newToday > 0

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4">
      <header>
        <h1 className="font-content text-2xl font-semibold">{t.today.title}</h1>
        <p className="text-ink-muted first-letter:uppercase">{formatStudyDay(summary.studyDay)}</p>
      </header>

      {decks.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-card border border-line bg-surface-raised p-5">
          <p>{t.today.empty}</p>
          <Link to="/baralhos" search={{ novo: true }} className={buttonClass('primary')}>
            {t.decks.create}
          </Link>
        </div>
      ) : (
        <>
          <section className="flex flex-col gap-2 rounded-card border border-line bg-surface-raised p-4">
            <p className="text-lg">{t.today.summary(summary.dueTotal, summary.newToday, pct)}</p>
            {canStudyAll ? (
              <p className="text-sm text-ink-muted">
                {t.today.estimate(formatDuration(summary.estimatedMs))}
              </p>
            ) : null}
            <div
              role="progressbar"
              aria-label={t.today.goalLabel}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              className="h-2 overflow-hidden rounded-full bg-line/40"
            >
              <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
            </div>
            {summary.goalMet ? (
              <p className="text-sm font-medium text-accent">{t.today.goalMet}</p>
            ) : null}
          </section>

          <ul className="flex flex-col gap-2">
            {decks.map((d) => {
              const news = summary.newToday > 0 ? d.newCards : 0
              const available = d.due + news > 0
              return (
                <li
                  key={d.deckId}
                  className="flex flex-col gap-3 rounded-card border border-line bg-surface-raised p-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="truncate font-content text-lg">{d.name}</h2>
                      {d.total > 0 ? (
                        <p className="text-sm text-ink-muted">
                          {t.today.learnedOf(d.learned, d.total)}
                        </p>
                      ) : null}
                      <p className="text-sm text-ink-muted">
                        {available ? t.today.deckCounts(d.due, news) : t.today.nothingToStudy}
                      </p>
                    </div>
                    {available ? (
                      <Link
                        to="/revisao"
                        search={{ deck: d.deckId }}
                        className={buttonClass('primary')}
                      >
                        {t.decks.study}
                      </Link>
                    ) : (
                      <Button variant="primary" disabled>
                        {t.decks.study}
                      </Button>
                    )}
                  </div>
                  {d.total > 0 ? (
                    // Decorativa e na largura toda do cartão: os números estão no texto acima.
                    <div aria-hidden className="flex h-2.5 overflow-hidden rounded-full bg-line/40">
                      <div
                        className="h-full bg-accent"
                        style={{ width: `${(d.learned / d.total) * 100}%` }}
                      />
                      <div
                        className="h-full bg-accent/40"
                        style={{ width: `${(d.learning / d.total) * 100}%` }}
                      />
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>

          {canStudyAll ? (
            <Link to="/revisao" className={`self-start ${buttonClass('ghost', 'underline')}`}>
              {t.today.studyAll}
            </Link>
          ) : (
            <Button variant="ghost" disabled className="self-start">
              {t.today.studyAll}
            </Button>
          )}
        </>
      )}
    </div>
  )
}
