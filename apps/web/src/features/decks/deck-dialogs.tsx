import { deleteDeck, listNotes, renameDeck } from '@kioku/data'
import { useEffect, useState } from 'react'
import { ctx } from '../../data/app-data'
import { t } from '../../strings/pt-BR'
import { ConfirmDialog } from '../../ui/dialog'
import { useToast } from '../../ui/toast'
import { DeckFormDialog } from './deck-form'

export interface DeckRef {
  id: string
  name: string
}

/** Diálogo de renomear; avisa o resultado e fecha. */
export function RenameDeckDialog({ deck, onClose }: { deck: DeckRef; onClose(): void }) {
  const toast = useToast()
  return (
    <DeckFormDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t.decks.renameTitle}
      initialName={deck.name}
      onSubmit={async (name) => {
        const renamed = await renameDeck(ctx, deck.id, name)
        toast(t.decks.renamed(renamed.name))
      }}
    />
  )
}

/** Confirmação de apagar, já dizendo quantas notas vão junto. */
export function DeleteDeckDialog({ deck, onClose }: { deck: DeckRef; onClose(): void }) {
  const toast = useToast()
  const [notes, setNotes] = useState<number | undefined>()
  useEffect(() => {
    let cancelled = false
    void listNotes(ctx, deck.id).then((n) => {
      if (!cancelled) setNotes(n.length)
    })
    return () => {
      cancelled = true
    }
  }, [deck.id])
  if (notes === undefined) return null
  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t.decks.deleteTitle}
      description={t.decks.deleteBody(deck.name, notes)}
      confirmLabel={t.decks.confirmDelete}
      onConfirm={() => {
        void deleteDeck(ctx, deck.id).then(() => toast(t.decks.deleted(deck.name)))
      }}
    />
  )
}
