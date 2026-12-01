import { type Ctx, getDeckCounts, listDecks, listNotes } from '@kioku/data'
import { Link } from '@tanstack/react-router'
import { useLiveData } from '../../data/app-data'
import { t } from '../../strings/pt-BR'
import { Button, buttonClass } from '../../ui/button'

async function loadDeck(c: Ctx, deckId: string) {
  const deck = (await listDecks(c)).find((d) => d.id === deckId)
  if (!deck) return null
  const [notes, counts] = await Promise.all([listNotes(c, deckId), getDeckCounts(c)])
  const mine = counts.find((d) => d.deckId === deckId)
  return { deck, notes, available: (mine?.due ?? 0) + (mine?.newCards ?? 0) }
}

export function DeckNotesPage({ deckId }: { deckId: string }) {
  const data = useLiveData((c) => loadDeck(c, deckId))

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

  const { deck, notes, available } = data
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-content text-2xl font-semibold">{deck.name}</h1>
        <div className="flex gap-2">
          {available > 0 ? (
            <Link to="/revisao" search={{ deck: deck.id }} className={buttonClass('primary')}>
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
                <span className="truncate font-content">{n.front}</span>
                <span className="text-sm text-ink-muted">
                  {t.editor.types[n.type]}
                  {n.tags.length > 0 ? ` · ${n.tags.join(' ')}` : ''}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
