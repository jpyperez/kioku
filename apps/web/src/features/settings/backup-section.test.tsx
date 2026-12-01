import { createDeck, createNote, exportBackup, listDecks, listNotes } from '@kioku/data'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setCtxForTests } from '../../data/app-data'
import { t } from '../../strings/pt-BR'
import { captureDownloads } from '../../test-downloads'
import { makeTestCtx } from '../../test-utils'
import { BackupSection } from './backup-section'

afterEach(() => vi.restoreAllMocks())

const json = (s: string) => new File([s], 'backup.json', { type: 'application/json' })

describe('BackupSection', () => {
  it('exporta JSON com formatVersion 1 e restaura num banco novo', async () => {
    const files = captureDownloads()
    const a = makeTestCtx()
    setCtxForTests(a)
    const d = await createDeck(a, 'Inglês')
    await createNote(a, { deckId: d.id, type: 'basico', front: 'q', back: 'r', tags: [] })
    const user = userEvent.setup()
    const view = render(<BackupSection />)
    await user.click(screen.getByRole('button', { name: t.settings.data.exportBackup }))
    await waitFor(() => expect(files).toHaveLength(1))
    expect(files[0]?.name).toMatch(/^kioku-backup-.*\.json$/)
    const text = (await files[0]?.blob.text()) as string
    expect(JSON.parse(text).formatVersion).toBe(1)
    view.unmount()

    const b = makeTestCtx()
    setCtxForTests(b)
    render(<BackupSection />)
    await user.upload(screen.getByLabelText(t.settings.backup.file), json(text))
    await waitFor(async () => {
      const decks = await listDecks(b)
      expect(decks.map((x) => x.name)).toEqual(['Inglês'])
      expect(await listNotes(b, decks[0]?.id as string)).toHaveLength(1)
    })
    expect(await screen.findByText(/Backup importado: 1 baralhos/)).toBeInTheDocument()
  })

  it('formatVersion errado e texto que não é JSON mostram erro e não gravam nada', async () => {
    const ctx = makeTestCtx()
    setCtxForTests(ctx)
    const d = await createDeck(ctx, 'Antes')
    const before = JSON.stringify((await exportBackup(ctx)).decks)
    const user = userEvent.setup()
    render(<BackupSection />)
    await user.upload(screen.getByLabelText(t.settings.backup.file), json('{"formatVersion":2}'))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('alert').textContent).not.toMatch(/object Object/)
    await user.upload(screen.getByLabelText(t.settings.backup.file), json('isto não é json'))
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(t.settings.backup.notJson),
    )
    expect(JSON.stringify((await exportBackup(ctx)).decks)).toBe(before)
    expect((await listDecks(ctx)).map((x) => x.id)).toEqual([d.id])
  })
})
