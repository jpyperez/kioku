import type { Rating } from '@kioku/core'
import { getNote, listDecks, updateNote } from '@kioku/data'
import { Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { ctx, useLiveData } from '../../data/app-data'
import { messageOf } from '../../data/messages'
import { RichText } from '../../rich-text/rich-text'
import { t } from '../../strings/pt-BR'
import { Button, buttonClass } from '../../ui/button'
import { Dialog } from '../../ui/dialog'
import { CloseIcon, DrawIcon, EditIcon } from '../../ui/icons'
import { TextField } from '../../ui/text-field'
import { useToast } from '../../ui/toast'
import { cardTextClass, cardTextSize } from './card-text-size'
import { GradeButtons } from './grade-buttons'
import { LastRatingBadge } from './last-rating-badge'
import { Scratchpad } from './scratchpad'
import { SessionEnd } from './session-end'
import { useReviewSession } from './use-review-session'

function isEditable(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
}

function QuickEditDialog({
  noteId,
  onClose,
  onSaved,
}: {
  noteId: string
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const toast = useToast()
  const [front, setFront] = useState('')
  const [back, setBack] = useState('')
  const [tags, setTags] = useState('')
  const [isCloze, setIsCloze] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | undefined>()

  useEffect(() => {
    let cancelled = false
    void getNote(ctx, noteId).then((n) => {
      if (cancelled || !n) return
      setFront(n.front)
      setBack(n.back)
      setTags(n.tags.join(' '))
      setIsCloze(n.type === 'lacuna')
      setLoaded(true)
    })
    return () => {
      cancelled = true
    }
  }, [noteId])

  async function save() {
    try {
      await updateNote(ctx, noteId, {
        front,
        back,
        tags: tags.split(/\s+/).filter(Boolean),
      })
      await onSaved()
      toast(t.editor.saved)
      onClose()
    } catch (e) {
      setError(messageOf(e))
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={t.editor.titleEdit}>
      {loaded ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <label className="flex flex-col gap-1 text-sm text-ink-muted">
            {isCloze ? t.editor.text : t.editor.front}
            <textarea
              rows={3}
              value={front}
              onChange={(e) => setFront(e.target.value)}
              className="w-full rounded-control border border-line bg-surface p-2.5 font-content text-base text-ink focus-visible:outline-2 focus-visible:outline-focus"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-ink-muted">
            {isCloze ? t.editor.extra : t.editor.back}
            <textarea
              rows={3}
              value={back}
              onChange={(e) => setBack(e.target.value)}
              className="w-full rounded-control border border-line bg-surface p-2.5 font-content text-base text-ink focus-visible:outline-2 focus-visible:outline-focus"
            />
          </label>
          <TextField label={t.editor.tags} value={tags} onChange={(e) => setTags(e.target.value)} />
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" onClick={onClose}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="primary">
              {t.editor.save}
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-ink-muted">{t.common.loading}</p>
      )}
    </Dialog>
  )
}

export function ReviewPage({ deckId, more }: { deckId?: string | undefined; more?: boolean }) {
  const navigate = useNavigate()
  const { state, reveal, rate, reloadCurrent } = useReviewSession(deckId, undefined, more)
  const decks = useLiveData(listDecks)
  const deckName = deckId ? (decks?.find((d) => d.id === deckId)?.name ?? '') : t.review.all
  const [scratchOverride, setScratchOverride] = useState<{ cardId: string; open: boolean } | null>(
    null,
  )
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null)
  const activeCard =
    state.status === 'asking' || state.status === 'answered' ? state.card : undefined
  const defaultScratch = activeCard
    ? activeCard.scratchpad === 'always' ||
      (activeCard.scratchpad === 'reverse' && activeCard.ordinal === 1)
    : false
  const scratchOpen = activeCard
    ? scratchOverride?.cardId === activeCard.cardId
      ? scratchOverride.open
      : defaultScratch
    : false

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (editingNoteId || e.ctrlKey || e.metaKey || e.altKey || isEditable(e.target)) return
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
  }, [editingNoteId, navigate, reveal, rate])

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
          <CloseIcon />
        </Link>
        <span className="flex-1 truncate text-ink-muted">{deckName}</span>
        {progress ? (
          <span className="text-sm text-ink-muted">
            {t.review.progress(progress.index + 1, progress.total)}
          </span>
        ) : null}
        {state.status === 'asking' || state.status === 'answered' ? (
          <>
            <button
              type="button"
              aria-label={t.review.scratchpadToggle}
              aria-pressed={scratchOpen}
              onClick={() => setScratchOverride({ cardId: state.card.cardId, open: !scratchOpen })}
              className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-control focus-visible:outline-2 focus-visible:outline-focus ${
                scratchOpen ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <DrawIcon />
            </button>
            {state.status === 'answered' ? (
              <button
                type="button"
                aria-label={t.review.edit}
                onClick={() => setEditingNoteId(state.card.noteId)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-control text-ink-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-focus"
              >
                <EditIcon />
              </button>
            ) : null}
          </>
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

      {state.status === 'done' ? <SessionEnd summary={state.summary} deckName={deckName} /> : null}

      {state.status === 'asking' || state.status === 'answered' ? (
        <>
          <div
            aria-live="polite"
            key={state.card.cardId}
            className="review-card relative flex flex-1 flex-col overflow-y-auto p-6 text-xl"
          >
            {/* my-auto centraliza e, se o conteúdo transbordar, o topo continua acessível ao rolar. */}
            <div className="my-auto flex flex-col gap-4">
              <span className="sr-only">{t.review.cardAnnounce(state.index + 1, state.total)}</span>
              {state.card.previousRating ? (
                <LastRatingBadge rating={state.card.previousRating} />
              ) : null}
              <RichText
                source={state.card.front}
                className={`${cardTextClass(cardTextSize(state.card.front))} ${state.status === 'answered' ? 'opacity-60' : ''}`.trim()}
              />
              {state.status === 'answered' ? (
                <>
                  <hr className="border-line" />
                  <RichText
                    source={state.card.back}
                    className={cardTextClass(cardTextSize(state.card.back))}
                  />
                  {state.card.isLeech ? (
                    <div
                      role="note"
                      className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-line bg-surface-raised px-3 py-2 text-sm text-ink-muted"
                    >
                      <span>{t.review.leechNotice(state.card.lapses)}</span>
                      <button
                        type="button"
                        onClick={() => setEditingNoteId(state.card.noteId)}
                        className="font-medium text-accent underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-focus"
                      >
                        {t.review.edit}
                      </button>
                    </div>
                  ) : null}
                </>
              ) : null}
              {scratchOpen ? <Scratchpad key={state.card.cardId} /> : null}
            </div>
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
      {editingNoteId ? (
        <QuickEditDialog
          noteId={editingNoteId}
          onClose={() => setEditingNoteId(null)}
          onSaved={reloadCurrent}
        />
      ) : null}
    </div>
  )
}
