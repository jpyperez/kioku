import type { Rating } from '@kioku/core'
import { listDecks } from '@kioku/data'
import { Link, useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useLiveData } from '../../data/app-data'
import { RichText } from '../../rich-text/rich-text'
import { t } from '../../strings/pt-BR'
import { Button, buttonClass } from '../../ui/button'
import { GradeButtons } from './grade-buttons'
import { useReviewSession } from './use-review-session'

function isEditable(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
}

export function ReviewPage({ deckId }: { deckId?: string | undefined }) {
  const navigate = useNavigate()
  const { state, reveal, rate } = useReviewSession(deckId)
  const decks = useLiveData(listDecks)
  const deckName = deckId ? (decks?.find((d) => d.id === deckId)?.name ?? '') : t.review.all

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || isEditable(e.target)) return
      if (e.key === 'Escape') {
        void navigate({ to: '/' })
        return
      }
      const onControl =
        e.target instanceof HTMLElement && ['BUTTON', 'A'].includes(e.target.tagName)
      if ((e.key === ' ' || e.key === 'Enter') && !onControl) {
        e.preventDefault()
        reveal()
        return
      }
      if (['1', '2', '3', '4'].includes(e.key)) {
        void rate(Number(e.key) as Rating).catch(() => {})
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate, reveal, rate])

  const progress =
    state.status === 'asking' || state.status === 'answered'
      ? { index: state.index, total: state.total }
      : undefined

  return (
    <div className="mx-auto flex h-full w-full max-w-2xl flex-col">
      <h1 className="sr-only">{t.review.title}</h1>
      <header className="flex items-center gap-3 p-4">
        <Link
          to="/"
          aria-label={t.review.exit}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-control text-ink focus-visible:outline-2 focus-visible:outline-focus"
        >
          <span aria-hidden="true">✕</span>
        </Link>
        <span className="flex-1 truncate text-ink-muted">{deckName}</span>
        {progress ? (
          <span className="text-sm text-ink-muted">
            {t.review.progress(progress.index + 1, progress.total)}
          </span>
        ) : null}
      </header>
      {progress ? (
        <div
          role="progressbar"
          aria-label={t.review.progressLabel}
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.index}
          className="mx-4 h-1 overflow-hidden rounded-full bg-line/40"
        >
          <div
            className="h-full bg-accent"
            style={{ width: `${(progress.index / progress.total) * 100}%` }}
          />
        </div>
      ) : null}

      {state.status === 'loading' ? <p className="p-6 text-ink-muted">{t.review.loading}</p> : null}

      {state.status === 'empty' ? (
        <div className="flex flex-col items-start gap-3 p-6">
          <p className="text-lg">{t.review.empty}</p>
          <Link to="/" className={buttonClass('primary')}>
            {t.review.toToday}
          </Link>
        </div>
      ) : null}

      {state.status === 'done' ? (
        <div className="flex flex-col items-start gap-3 p-6">
          <p className="font-content text-2xl">{t.review.done}</p>
          <Link to="/" className={buttonClass('primary')}>
            {t.review.toToday}
          </Link>
        </div>
      ) : null}

      {state.status === 'asking' || state.status === 'answered' ? (
        <>
          <div
            aria-live="polite"
            key={state.card.cardId}
            className="review-card flex flex-1 flex-col justify-center gap-4 overflow-y-auto p-6 text-xl"
          >
            <span className="sr-only">{t.review.cardAnnounce(state.index + 1, state.total)}</span>
            <RichText
              source={state.card.front}
              className={state.status === 'answered' ? 'opacity-60' : ''}
            />
            {state.status === 'answered' ? (
              <>
                <hr className="border-line" />
                <RichText source={state.card.back} />
              </>
            ) : null}
          </div>
          <div className="p-4 pb-[max(env(safe-area-inset-bottom),12px)]">
            {state.status === 'asking' ? (
              <Button variant="primary" className="w-full" onClick={reveal}>
                {t.review.show}
              </Button>
            ) : (
              <GradeButtons
                intervals={state.intervals}
                onRate={(r) => void rate(r).catch(() => {})}
              />
            )}
          </div>
        </>
      ) : null}
    </div>
  )
}
