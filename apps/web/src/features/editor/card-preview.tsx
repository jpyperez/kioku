import { cardsForNote, type NoteType, renderCard } from '@kioku/core'
import { RichText } from '../../rich-text/rich-text'
import { t } from '../../strings/pt-BR'

export function cardCount(type: NoteType, front: string): number {
  return cardsForNote({ id: 'preview', type, front }).length
}

export function CardPreview({
  type,
  front,
  back,
}: {
  type: NoteType
  front: string
  back: string
}) {
  const cards = cardsForNote({ id: 'preview', type, front })
  if (cards.length === 0) return <p className="text-ink-muted">{t.editor.noCards}</p>
  return (
    <ol className="flex flex-col gap-3">
      {cards.map((c, i) => {
        const r = renderCard({ type, front, back }, c.ordinal)
        return (
          <li
            key={c.id}
            data-testid="preview-card"
            className="rounded-card border border-line bg-surface-raised p-4"
          >
            <p className="mb-2 text-xs text-ink-muted">{t.editor.previewCard(i + 1)}</p>
            <RichText source={r.front} />
            <hr className="my-3 border-line" />
            <RichText source={r.back} />
          </li>
        )
      })}
    </ol>
  )
}
