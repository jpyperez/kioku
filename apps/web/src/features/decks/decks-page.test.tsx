import { createDeck, createNote, listDecks, listNotes } from '@kioku/data'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { t } from '../../strings/pt-BR'
import { renderApp } from '../../test-render'

afterEach(() => vi.restoreAllMocks())

describe('DecksPage', () => {
  it('sem baralhos mostra o estado vazio com botão de criar', async () => {
    renderApp('/baralhos')
    expect(await screen.findByText(t.decks.empty)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t.decks.create })).toBeInTheDocument()
  })

  it('cria um baralho pelo formulário', async () => {
    const user = userEvent.setup()
    const { ctx } = renderApp('/baralhos')
    await user.click(await screen.findByRole('button', { name: t.decks.create }))
    await user.type(screen.getByLabelText(t.decks.nameLabel), 'Inglês')
    await user.click(screen.getByRole('button', { name: t.decks.save }))
    expect(await screen.findByRole('link', { name: /Inglês/ })).toBeInTheDocument()
    expect((await listDecks(ctx)).map((d) => d.name)).toEqual(['Inglês'])
  })

  it('nome vazio mostra o erro do DataError e mantém o formulário aberto', async () => {
    const user = userEvent.setup()
    renderApp('/baralhos')
    await user.click(await screen.findByRole('button', { name: t.decks.create }))
    await user.click(screen.getByRole('button', { name: t.decks.save }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'O nome do baralho não pode ficar vazio.',
    )
    expect(screen.getByLabelText(t.decks.nameLabel)).toBeInTheDocument()
  })

  it('renomeia', async () => {
    const user = userEvent.setup()
    const { ctx } = renderApp('/baralhos')
    await createDeck(ctx, 'Ingles')
    await user.click(await screen.findByRole('button', { name: t.decks.actionsFor('Ingles') }))
    await user.click(await screen.findByRole('menuitem', { name: t.decks.rename }))
    const input = screen.getByLabelText(t.decks.nameLabel)
    await user.clear(input)
    await user.type(input, 'Inglês')
    await user.click(screen.getByRole('button', { name: t.decks.save }))
    expect(await screen.findByRole('link', { name: /Inglês/ })).toBeInTheDocument()
  })

  it('apaga com confirmação que cita nome e nº de notas; cancelar não apaga', async () => {
    const user = userEvent.setup()
    const { ctx } = renderApp('/baralhos')
    const deck = await createDeck(ctx, 'Inglês')
    await createNote(ctx, { deckId: deck.id, type: 'basico', front: 'a', back: 'b', tags: [] })
    await user.click(await screen.findByRole('button', { name: t.decks.actionsFor('Inglês') }))
    await user.click(await screen.findByRole('menuitem', { name: t.decks.delete }))
    const dlg = await screen.findByRole('alertdialog')
    expect(dlg).toHaveTextContent('Inglês')
    expect(dlg).toHaveTextContent(t.decks.notesCount(1))
    await user.click(within(dlg).getByRole('button', { name: t.common.cancel }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(await listDecks(ctx)).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: t.decks.actionsFor('Inglês') }))
    await user.click(await screen.findByRole('menuitem', { name: t.decks.delete }))
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: t.decks.confirmDelete,
      }),
    )
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: /Inglês/ })).not.toBeInTheDocument(),
    )
    expect(await listNotes(ctx, deck.id)).toEqual([])
  })

  it('exporta CSV do baralho com downloadText', async () => {
    const user = userEvent.setup()
    const { ctx } = renderApp('/baralhos')
    const deck = await createDeck(ctx, 'Inglês')
    await createNote(ctx, {
      deckId: deck.id,
      type: 'basico',
      front: 'ubiquitous',
      back: 'onipresente',
      tags: [],
    })
    const blobs: Blob[] = []
    URL.createObjectURL = vi.fn((b: Blob | MediaSource) => {
      blobs.push(b as Blob)
      return 'blob:x'
    })
    URL.revokeObjectURL = vi.fn()
    let downloaded = ''
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloaded = this.download
    })
    await user.click(await screen.findByRole('button', { name: t.decks.actionsFor('Inglês') }))
    await user.click(await screen.findByRole('menuitem', { name: t.decks.exportCsv }))
    await waitFor(() => expect(downloaded).toBe('Inglês.csv'))
    expect(await blobs[0]?.text()).toContain('ubiquitous')
  })

  it('mostra o progresso e o que há para estudar hoje em cada baralho', async () => {
    const { ctx } = renderApp('/baralhos')
    const cheio = await createDeck(ctx, 'Cheio')
    await createDeck(ctx, 'Vazio')
    for (const f of ['a', 'b']) {
      await createNote(ctx, { deckId: cheio.id, type: 'basico', front: f, back: 'v', tags: [] })
    }
    expect(await screen.findByText(t.decks.learnedOf(0, 2))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Cheio/ })).toHaveTextContent(t.decks.toStudyToday(2))
    expect(screen.getByRole('link', { name: /Vazio/ })).toHaveTextContent(t.decks.noCards)
  })

  it('importa CSV (texto colado) para o baralho escolhido no menu', async () => {
    const user = userEvent.setup()
    const { ctx } = renderApp('/baralhos')
    const deck = await createDeck(ctx, 'Inglês')
    await user.click(await screen.findByRole('button', { name: t.decks.actionsFor('Inglês') }))
    await user.click(await screen.findByRole('menuitem', { name: t.decks.importCsv }))
    expect(await screen.findByLabelText(t.settings.csv.defaultDeck)).toHaveValue('Inglês')
    await user.click(screen.getByLabelText(t.settings.csv.paste))
    await user.paste('frente;verso\nhello;olá\n')
    await user.click(await screen.findByRole('button', { name: t.settings.csv.run }))
    await waitFor(async () => expect(await listNotes(ctx, deck.id)).toHaveLength(1))
    expect(await listDecks(ctx)).toHaveLength(1)
    // avisa o resultado e volta para o baralho
    expect(await screen.findByText(/1 criadas/)).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await screen.findByRole('heading', { level: 1, name: 'Inglês' })).toBeInTheDocument()
  })
})
