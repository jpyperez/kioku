import {
  createDeck,
  deleteDeck,
  exportCsv,
  getDeckCounts,
  listNotes,
  renameDeck,
  reorderDecks,
} from '@kioku/data'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { ctx, useLiveData } from '../../data/app-data'
import { t } from '../../strings/pt-BR'
import { Button, buttonClass } from '../../ui/button'
import { ConfirmDialog } from '../../ui/dialog'
import { downloadText } from '../../ui/download'
import { Menu, MenuItem } from '../../ui/menu'
import { SortableList } from '../../ui/sortable-list'
import { useToast } from '../../ui/toast'
import { CsvImportDialog } from '../settings/csv-import-dialog'
import { DeckFormDialog } from './deck-form'

interface Row {
  deckId: string
  name: string
  due: number
  notes: number
}

async function loadRows(c: typeof ctx): Promise<Row[]> {
  const counts = await getDeckCounts(c)
  return Promise.all(
    counts.map(async (d) => ({
      deckId: d.deckId,
      name: d.name,
      due: d.due,
      notes: (await listNotes(c, d.deckId)).length,
    })),
  )
}

type Dialog =
  | { kind: 'create' }
  | { kind: 'rename'; row: Row }
  | { kind: 'delete'; row: Row }
  | { kind: 'import'; row: Row }
  | null

interface DecksPageProps {
  /** Abre o diálogo "Novo baralho" já na entrada (vindo da tela Hoje). */
  initialCreate?: boolean
  onCreateClosed?: () => void
}

export function DecksPage({ initialCreate = false, onCreateClosed }: DecksPageProps = {}) {
  const navigate = useNavigate()
  const toast = useToast()
  const rows = useLiveData(loadRows)
  const [dialog, setDialog] = useState<Dialog>(initialCreate ? { kind: 'create' } : null)
  const close = () => {
    if (dialog?.kind === 'create') onCreateClosed?.()
    setDialog(null)
  }

  async function exportDeck(row: Row) {
    downloadText(`${row.name}.csv`, await exportCsv(ctx, { deckId: row.deckId }), 'text/csv')
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4">
      <div className="flex items-center justify-between">
        <h1 className="font-content text-2xl font-semibold">{t.decks.title}</h1>
        <div className="flex items-center gap-1">
          <Link to="/busca" aria-label={t.search.openLink} className={buttonClass('ghost')}>
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              className="size-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
          </Link>
          {rows && rows.length > 0 ? (
            <Button variant="primary" onClick={() => setDialog({ kind: 'create' })}>
              {t.decks.newDeck}
            </Button>
          ) : null}
        </div>
      </div>

      {rows === undefined ? (
        <p className="text-ink-muted">{t.common.loading}</p>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-card border border-line bg-surface-raised p-5">
          <p>{t.decks.empty}</p>
          <Button variant="primary" onClick={() => setDialog({ kind: 'create' })}>
            {t.decks.create}
          </Button>
        </div>
      ) : (
        <SortableList
          items={rows}
          getId={(row) => row.deckId}
          getLabel={(row) => row.name}
          onReorder={(ids) => void reorderDecks(ctx, ids)}
          className="flex flex-col gap-2"
          itemClassName="flex items-center gap-1 rounded-card border border-line bg-surface-raised pr-1 pl-1"
          renderItem={(row, handle) => (
            <>
              {handle}
              <Link
                to="/baralhos/$deckId"
                params={{ deckId: row.deckId }}
                className="flex min-h-14 flex-1 flex-col justify-center px-3 py-2 focus-visible:outline-2 focus-visible:outline-focus"
              >
                <span className="font-content text-lg">{row.name}</span>
                <span className="text-sm text-ink-muted">
                  {t.decks.notesCount(row.notes)} · {t.decks.dueCount(row.due)}
                </span>
              </Link>
              <Menu label={t.decks.actionsFor(row.name)}>
                <MenuItem onSelect={() => setDialog({ kind: 'rename', row })}>
                  {t.decks.rename}
                </MenuItem>
                <MenuItem onSelect={() => setDialog({ kind: 'import', row })}>
                  {t.decks.importCsv}
                </MenuItem>
                <MenuItem onSelect={() => void exportDeck(row)}>{t.decks.exportCsv}</MenuItem>
                <MenuItem danger onSelect={() => setDialog({ kind: 'delete', row })}>
                  {t.decks.delete}
                </MenuItem>
              </Menu>
            </>
          )}
        />
      )}

      {dialog?.kind === 'create' ? (
        <DeckFormDialog
          open
          onOpenChange={(o) => !o && close()}
          title={t.decks.newDeck}
          onSubmit={async (name) => {
            const deck = await createDeck(ctx, name)
            toast(t.decks.created(deck.name))
          }}
        />
      ) : null}
      {dialog?.kind === 'rename' ? (
        <DeckFormDialog
          open
          onOpenChange={(o) => !o && close()}
          title={t.decks.renameTitle}
          initialName={dialog.row.name}
          onSubmit={async (name) => void (await renameDeck(ctx, dialog.row.deckId, name))}
        />
      ) : null}
      {dialog?.kind === 'import' ? (
        <CsvImportDialog
          open
          onOpenChange={(o) => !o && close()}
          deckName={dialog.row.name}
          onImported={() =>
            void navigate({ to: '/baralhos/$deckId', params: { deckId: dialog.row.deckId } })
          }
        />
      ) : null}
      {dialog?.kind === 'delete' ? (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && close()}
          title={t.decks.deleteTitle}
          description={t.decks.deleteBody(dialog.row.name, dialog.row.notes)}
          confirmLabel={t.decks.confirmDelete}
          onConfirm={() => void deleteDeck(ctx, dialog.row.deckId)}
        />
      ) : null}
    </div>
  )
}
