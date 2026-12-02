import { createDeck, listDecks, listNotes } from '@kioku/data'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { setCtxForTests } from '../../data/app-data'
import { t } from '../../strings/pt-BR'
import { makeTestCtx } from '../../test-utils'
import { CsvImportDialog } from './csv-import-dialog'

function open() {
  const ctx = makeTestCtx()
  setCtxForTests(ctx)
  const user = userEvent.setup()
  render(<CsvImportDialog open onOpenChange={() => {}} />)
  return { ctx, user }
}

const fileOf = (content: string | Uint8Array, name = 'notas.csv') =>
  new File([content as BlobPart], name, { type: 'text/csv' })

describe('CsvImportDialog', () => {
  it('mostra o plano (3 a criar), importa e depois reimportar mostra 3 a pular', async () => {
    const { ctx, user } = open()
    const csv = 'frente;verso;tags\numa;um;a\nduas;dois;b\ntres;tres;c\n'
    await user.upload(screen.getByLabelText(t.settings.csv.file), fileOf(csv))
    expect(await screen.findByText(t.settings.csv.toCreate(3))).toBeInTheDocument()
    expect(await listDecks(ctx)).toHaveLength(0) // nada gravado ainda
    await user.click(screen.getByRole('button', { name: t.settings.csv.run }))
    await waitFor(async () => {
      const decks = await listDecks(ctx)
      expect(decks).toHaveLength(1)
      expect(await listNotes(ctx, decks[0]?.id as string)).toHaveLength(3)
    })
    expect(await screen.findByText(/3 criadas/)).toBeInTheDocument()

    // reimporta o mesmo arquivo, política "pular"
    await user.upload(screen.getByLabelText(t.settings.csv.file), fileOf(csv))
    expect(await screen.findByText(t.settings.csv.toSkip(3))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: t.settings.csv.run }))
    const decks = await listDecks(ctx)
    expect(await listNotes(ctx, decks[0]?.id as string)).toHaveLength(3)
  })

  it('linha inválida aparece com o número antes de importar', async () => {
    const { user } = open()
    const csv = 'frente;verso;tipo\nok;ok;basico\nruim;x;inexistente\n'
    await user.upload(screen.getByLabelText(t.settings.csv.file), fileOf(csv))
    expect(await screen.findByText(t.settings.csv.toCreate(1))).toBeInTheDocument()
    const heading = await screen.findByText(t.settings.csv.errorsHeading)
    expect(heading).toBeInTheDocument()
    expect(screen.getByText(/^Linha 3:/)).toBeInTheDocument()
  })

  it('arquivo em Windows-1252 é decodificado (0xE9 → é)', async () => {
    const { user } = open()
    const bytes = new Uint8Array([
      ...new TextEncoder().encode('frente;verso\ncaf'),
      0xe9,
      ...new TextEncoder().encode(';bebida\n'),
    ])
    await user.upload(screen.getByLabelText(t.settings.csv.file), fileOf(bytes))
    expect(await screen.findByText('café')).toBeInTheDocument()
  })

  it('importa texto colado, sem arquivo', async () => {
    const { ctx, user } = open()
    await user.click(screen.getByLabelText(t.settings.csv.paste))
    await user.paste('frente;verso\numa;um\nduas;dois\n')
    expect(await screen.findByText(t.settings.csv.toCreate(2))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: t.settings.csv.run }))
    await waitFor(async () => {
      const decks = await listDecks(ctx)
      expect(decks).toHaveLength(1)
      expect(await listNotes(ctx, decks[0]?.id as string)).toHaveLength(2)
    })
    expect(await screen.findByText(/2 criadas/)).toBeInTheDocument()
  })

  it('texto colado com vírgula e sem cabeçalho: frente, verso', async () => {
    const { ctx, user } = open()
    await user.click(screen.getByLabelText(t.settings.csv.paste))
    await user.paste('uma,um\nduas,dois\n')
    expect(await screen.findByText(t.settings.csv.toCreate(2))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: t.settings.csv.run }))
    await waitFor(async () => {
      const decks = await listDecks(ctx)
      const notes = await listNotes(ctx, decks[0]?.id as string)
      expect(notes).toHaveLength(2)
    })
  })

  it('texto colado separado por vírgula, com cabeçalho', async () => {
    const { user } = open()
    await user.click(screen.getByLabelText(t.settings.csv.paste))
    await user.paste('frente,verso\numa,um\nduas,dois\n')
    expect(await screen.findByText(t.settings.csv.toCreate(2))).toBeInTheDocument()
  })

  it('usa o baralho padrão informado e mostra baralhos novos', async () => {
    const { ctx, user } = open()
    await createDeck(ctx, 'Existente')
    const name = screen.getByLabelText(t.settings.csv.defaultDeck)
    await user.clear(name)
    await user.type(name, 'Novo')
    await user.upload(screen.getByLabelText(t.settings.csv.file), fileOf('frente;verso\na;b\n'))
    expect(await screen.findByText(t.settings.csv.newDecks('Novo'))).toBeInTheDocument()
  })
})
