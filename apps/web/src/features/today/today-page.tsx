import {
  type DeckCounts,
  getDeckCounts,
  getStreakSummary,
  getTodaySummary,
  reorderDecks,
} from '@kioku/data'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { ctx, useLiveData } from '../../data/app-data'
import { t } from '../../strings/pt-BR'
import { Button, buttonClass } from '../../ui/button'
import { formatDuration, formatStudyDay } from '../../ui/format'
import { SortableList } from '../../ui/sortable-list'
import { useToast } from '../../ui/toast'
import { type DeckRef, DeleteDeckDialog, RenameDeckDialog } from '../decks/deck-dialogs'
import { Flame } from '../streak/flame'
import { Snowflake } from '../streak/snowflake'
import { StreakNotice } from '../streak/streak-notice'

type DeckDialog = { kind: 'rename'; deck: DeckRef } | { kind: 'delete'; deck: DeckRef } | null

// O que vence "agora" muda com o relógio: reler de vez em quando, sem sair e voltar ao app.
const LIVE_CLOCK = { refreshMs: 30_000 }

const cardClass = 'rounded-card border border-line bg-surface-raised'

export function TodayPage() {
  const toast = useToast()
  const data = useLiveData(async (c) => {
    const [summary, decks, streak] = await Promise.all([
      getTodaySummary(c),
      getDeckCounts(c),
      getStreakSummary(c),
    ])
    return { summary, decks, streak }
  }, LIVE_CLOCK)
  // Editar (ordenar, renomear, apagar) é raro: fora dele a lista fica só com o Estudar.
  const [editing, setEditing] = useState(false)
  const [dialog, setDialog] = useState<DeckDialog>(null)

  if (!data) {
    return (
      <div className="mx-auto max-w-2xl p-4">
        <h1 className="font-content text-2xl font-semibold">{t.today.title}</h1>
        <p className="text-ink-muted">{t.common.loading}</p>
      </div>
    )
  }

  const { summary, decks, streak } = data
  const target = Math.max(1, summary.goal.target)
  const pct = summary.goalMet
    ? 100
    : Math.min(100, Math.round((summary.reviewedToday / target) * 100))
  const canStudyAll = summary.dueTotal + summary.newToday > 0
  // O último baralho apagado some da lista: sair do modo de edição junto, sem botão sem efeito.
  const isEditing = editing && decks.length > 0

  function studyRow(d: DeckCounts) {
    const news = summary.newToday > 0 ? d.newCards : 0
    const available = d.due + news > 0
    // Nada dentro do limite do dia, mas sobram novos: o Estudar libera mais um lote (até o limite
    // diário), em vez de ficar apagado.
    const extra = !available && summary.newPerDay > 0 && summary.newToday === 0 && d.newCards > 0
    const counts =
      available || extra
        ? t.today.deckCounts(d.due, available ? news : d.newCards)
        : t.today.nothingToStudy
    return (
      <>
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-content text-base">{d.name}</h2>
            <p className="text-xs text-ink-muted">
              {d.total > 0 ? `${t.today.learnedOf(d.learned, d.total)} · ${counts}` : counts}
            </p>
          </div>
          {available || extra ? (
            <Link
              to="/revisao"
              search={extra ? { deck: d.deckId, mais: true } : { deck: d.deckId }}
              className={buttonClass('primary', '', 'sm')}
            >
              {t.decks.study}
            </Link>
          ) : (
            <Button variant="primary" size="sm" disabled>
              {t.decks.study}
            </Button>
          )}
        </div>
        {d.total > 0 ? (
          // Decorativa e na largura toda do cartão: os números estão no texto acima.
          <div aria-hidden className="flex h-2 overflow-hidden rounded-full bg-line/40">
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
      </>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-3 p-4">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-content text-2xl font-semibold">{t.today.title}</h1>
          <p className="text-ink-muted first-letter:uppercase">
            {formatStudyDay(summary.studyDay)}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div
            data-lit={streak.goalMetToday}
            {...(streak.current > 0
              ? { role: 'img', 'aria-label': t.streak.label(streak.current) }
              : {})}
            className="flex items-center gap-1"
          >
            <Flame lit={streak.goalMetToday} className="h-6 w-6" />
            {streak.current > 0 ? (
              <span className="font-content text-lg font-semibold tabular-nums">
                {streak.current}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            aria-label={t.streak.freezesLabel(streak.freezes)}
            title={t.streak.nextFreeze(streak.nextFreezeIn)}
            onClick={() => toast(t.streak.nextFreeze(streak.nextFreezeIn))}
            data-empty={streak.freezes === 0}
            className={`flex min-h-11 items-center gap-1 rounded-control px-1 focus-visible:outline-2 focus-visible:outline-focus ${streak.freezes === 0 ? 'text-ink-muted' : 'text-accent'}`}
          >
            <Snowflake className="size-6" />
            <span className="font-content text-lg font-semibold tabular-nums">
              {streak.freezes}
            </span>
          </button>
          {decks.length > 0 ? (
            <Button
              size="sm"
              variant={isEditing ? 'primary' : 'secondary'}
              aria-pressed={isEditing}
              onClick={() => setEditing(!isEditing)}
            >
              {isEditing ? t.today.editDone : t.today.edit}
            </Button>
          ) : null}
        </div>
      </header>

      {streak.notice ? <StreakNotice notice={streak.notice} /> : null}

      {decks.length === 0 ? (
        <div className={`flex flex-col items-start gap-3 p-5 ${cardClass}`}>
          <p>{t.today.empty}</p>
          <Link to="/baralhos" search={{ novo: true }} className={buttonClass('primary')}>
            {t.decks.create}
          </Link>
        </div>
      ) : isEditing ? (
        <>
          <p className="text-sm text-ink-muted">{t.today.editHint}</p>
          <SortableList
            items={decks}
            getId={(d) => d.deckId}
            getLabel={(d) => d.name}
            onReorder={(ids) => void reorderDecks(ctx, ids)}
            className="flex flex-col gap-2"
            itemClassName={`flex items-center gap-1 py-1 pr-2 pl-1 ${cardClass}`}
            renderItem={(d, handle) => (
              <>
                {handle}
                <h2 className="min-w-0 flex-1 truncate px-1 font-content text-base">{d.name}</h2>
                <Button
                  size="sm"
                  aria-label={`${t.decks.rename}: ${d.name}`}
                  onClick={() =>
                    setDialog({ kind: 'rename', deck: { id: d.deckId, name: d.name } })
                  }
                >
                  {t.decks.rename}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  aria-label={`${t.decks.delete}: ${d.name}`}
                  onClick={() =>
                    setDialog({ kind: 'delete', deck: { id: d.deckId, name: d.name } })
                  }
                >
                  {t.decks.delete}
                </Button>
              </>
            )}
          />
        </>
      ) : (
        <>
          <section className={`flex flex-col gap-1.5 p-3 ${cardClass}`}>
            <p className="text-base">{t.today.summary(summary.dueTotal, summary.newToday, pct)}</p>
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
            {decks.map((d) => (
              <li key={d.deckId} className={`flex flex-col gap-2 p-3 ${cardClass}`}>
                {studyRow(d)}
              </li>
            ))}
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

      {dialog?.kind === 'rename' ? (
        <RenameDeckDialog deck={dialog.deck} onClose={() => setDialog(null)} />
      ) : null}
      {dialog?.kind === 'delete' ? (
        <DeleteDeckDialog deck={dialog.deck} onClose={() => setDialog(null)} />
      ) : null}
    </div>
  )
}
