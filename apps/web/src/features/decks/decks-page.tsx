import {
  createDeck,
  deleteDeck,
  exportCsv,
  getDeckCounts,
  getTodaySummary,
  listNotes,
  renameDeck,
} from '@kioku/data'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { ctx, useLiveData } from '../../data/app-data'
import { t } from '../../strings/pt-BR'
import { Button } from '../../ui/button'
import { ConfirmDialog } from '../../ui/dialog'
import { downloadText } from '../../ui/download'
import { Menu, MenuItem } from '../../ui/menu'
import { CsvImportDialog } from '../settings/csv-import-dialog'
import { DeckFormDialog } from './deck-form'

interface Row {
  deckId: string
  name: string
  due: number
  notes: number
  total: number
  learned: number
  learning: number
  /** Vencidos + novos que entram hoje: o que dá para estudar agora neste baralho. */
  toStudy: number
}

async function loadRows(c: typeof ctx): Promise<Row[]> {
  const [counts, summary] = await Promise.all([getDeckCounts(c), getTodaySummary(c)])
  return Promise.all(
    counts.map(async (d) => ({
      deckId: d.deckId,
      name: d.name,
      due: d.due,
      notes: (await listNotes(c, d.deckId)).length,
      total: d.total,
      learned: d.learned,
      learning: d.learning,
      toStudy: d.due + (summary.newToday > 0 ? d.newCards : 0),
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
        {rows && rows.length > 0 ? (
          <Button variant="primary" onClick={() => setDialog({ kind: 'create' })}>
            {t.decks.newDeck}
          </Button>
        ) : null}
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
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <li
              key={row.deckId}
              className="flex items-center gap-2 rounded-card border border-line bg-surface-raised pr-1"
            >
              <Link
                to="/baralhos/$deckId"
                params={{ deckId: row.deckId }}
                className="flex min-h-14 flex-1 flex-col justify-center px-4 py-2 focus-visible:outline-2 focus-visible:outline-focus"
              >
                <span className="font-content text-lg">{row.name}</span>
                {row.total > 0 ? (
                  <>
                    {/* Decorativa: os mesmos números estão no texto logo abaixo. */}
                    <span
                      aria-hidden
                      className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-line/40"
                    >
                      <span
                        className="h-full bg-accent"
                        style={{ width: `${(row.learned / row.total) * 100}%` }}
                      />
                      <span
                        className="h-full bg-accent/40"
                        style={{ width: `${(row.learning / row.total) * 100}%` }}
                      />
                    </span>
                    <span className="mt-1 text-sm text-ink-muted">
                      {t.decks.learnedOf(row.learned, row.total)}
                    </span>
                    <span className="text-sm text-ink-muted">
                      {row.toStudy > 0 ? t.decks.toStudyToday(row.toStudy) : t.decks.nothingToday}
                    </span>
                  </>
                ) : (
                  <span className="text-sm text-ink-muted">{t.decks.noCards}</span>
                )}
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
            </li>
          ))}
        </ul>
      )}

      {dialog?.kind === 'create' ? (
        <DeckFormDialog
          open
          onOpenChange={(o) => !o && close()}
          title={t.decks.newDeck}
          onSubmit={async (name) => void (await createDeck(ctx, name))}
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
