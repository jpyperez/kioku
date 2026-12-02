import {
  type Ctx,
  getDeckCounts,
  getNoteNextDue,
  getTodaySummary,
  listDecks,
  listNotes,
} from '@kioku/data'
import { Link } from '@tanstack/react-router'
import { useLiveData } from '../../data/app-data'
import { t } from '../../strings/pt-BR'
import { Button, buttonClass } from '../../ui/button'
import { formatDueDay, formatUntil } from '../../ui/format'

async function loadDeck(c: Ctx, deckId: string) {
  const deck = (await listDecks(c)).find((d) => d.id === deckId)
  if (!deck) return null
  const [notes, counts, summary, dues] = await Promise.all([
    listNotes(c, deckId),
    getDeckCounts(c),
    getTodaySummary(c),
    getNoteNextDue(c, deckId),
  ])
  const mine = counts.find((d) => d.deckId === deckId)
  return { deck, notes, mine, summary, dues, now: c.now() }
}

export function DeckNotesPage({ deckId }: { deckId: string }) {
  // Relê a cada 30 s: o que vence agora muda com o relógio.
  const data = useLiveData((c) => loadDeck(c, deckId), { refreshMs: 30_000 })

  if (data === undefined) {
    return (
      <div className="mx-auto max-w-2xl p-4">
        <h1 className="sr-only">{t.decks.title}</h1>
        <p className="text-ink-muted">{t.common.loading}</p>
      </div>
    )
  }

  if (data === null) {
    return (
      <div className="mx-auto flex max-w-2xl flex-col items-start gap-3 p-4">
        <h1 className="font-content text-2xl font-semibold">{t.decks.title}</h1>
        <p>{t.decks.notFound}</p>
        <Link to="/baralhos" className={buttonClass('secondary')}>
          {t.decks.back}
        </Link>
      </div>
    )
  }

  const { deck, notes, mine, summary, dues, now } = data
  const due = mine?.due ?? 0
  const newCards = mine?.newCards ?? 0
  // Novos liberados hoje; com o limite esgotado o Estudar abre mais um lote (até o limite diário).
  const news = summary.newToday > 0 ? newCards : 0
  const available = due + news > 0
  const extra = !available && summary.newPerDay > 0 && newCards > 0
  const total = mine?.total ?? 0
  const learned = mine?.learned ?? 0
  const learning = mine?.learning ?? 0
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-content text-2xl font-semibold">{deck.name}</h1>
        <div className="flex gap-2">
          {available || extra ? (
            <Link
              to="/revisao"
              search={extra ? { deck: deck.id, mais: true } : { deck: deck.id }}
              className={buttonClass('primary')}
            >
              {t.decks.study}
            </Link>
          ) : (
            <Button variant="primary" disabled>
              {t.decks.study}
            </Button>
          )}
          <Link to="/nota/novo" search={{ deck: deck.id }} className={buttonClass('secondary')}>
            {t.decks.addNote}
          </Link>
        </div>
      </div>

      {total > 0 ? (
        <section className="flex flex-col gap-2 rounded-card border border-line bg-surface-raised p-4">
          <p className="font-content text-lg font-semibold">
            {available || extra ? t.decks.toStudyNow(due, newCards) : t.decks.allSet}
          </p>
          {!available && !extra && mine?.nextDue ? (
            <p className="text-sm text-ink-muted">
              {t.decks.nextCards(formatUntil(mine.nextDue, now))}
            </p>
          ) : null}
          <div aria-hidden className="flex h-2 overflow-hidden rounded-full bg-line/40">
            <div className="h-full bg-accent" style={{ width: `${(learned / total) * 100}%` }} />
            <div
              className="h-full bg-accent/40"
              style={{ width: `${(learning / total) * 100}%` }}
            />
          </div>
          <p className="text-xs text-ink-muted">
            {t.decks.stageLearned}: {learned} · {t.decks.stageLearning}: {learning} ·{' '}
            {t.decks.stageNew}: {newCards}
          </p>
        </section>
      ) : null}

      {notes.length === 0 ? (
        <p className="rounded-card border border-line bg-surface-raised p-5">{t.decks.noNotes}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {notes.map((n) => (
            <li key={n.id}>
              <Link
                to="/nota/$noteId"
                params={{ noteId: n.id }}
                className="flex min-h-14 flex-col justify-center rounded-card border border-line bg-surface-raised px-4 py-2 focus-visible:outline-2 focus-visible:outline-focus"
              >
                {dues.has(n.id) ? (
                  <span
                    className={`text-xs font-medium ${(dues.get(n.id) ?? 0) <= now ? 'text-accent' : 'text-ink-muted'}`}
                  >
                    {formatDueDay(dues.get(n.id) ?? now, now)}
                  </span>
                ) : null}
                <span className="truncate font-content">{n.front}</span>
                {n.back ? <span className="truncate text-sm text-ink-muted">{n.back}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
