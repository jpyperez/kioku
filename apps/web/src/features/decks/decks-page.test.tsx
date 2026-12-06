import { createDeck, createNote, listDecks, listNotes } from '@kioku/data'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { t } from '../../strings/pt-BR'
import { renderApp } from '../../test-render'

afterEach(() => vi.restoreAllMocks())

describe('DecksPage', () => {
  it('tem a lupa que leva à busca', async () => {
    renderApp('/baralhos')
    const link = await screen.findByRole('link', { name: t.search.openLink })
    expect(link).toHaveAttribute('href', '/busca')
  })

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
    expect(await screen.findByText(t.decks.created('Inglês'))).toBeInTheDocument()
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

  it('configura o modo de rascunho no baralho pelo menu', async () => {
    const user = userEvent.setup()
    const { ctx } = renderApp('/baralhos')
    await createDeck(ctx, 'Hiragana')
    await user.click(await screen.findByRole('button', { name: t.decks.actionsFor('Hiragana') }))
    await user.click(await screen.findByRole('menuitem', { name: t.decks.scratchpad }))
    const dlg = await screen.findByRole('dialog')
    await user.click(within(dlg).getByRole('button', { name: t.decks.scratchpadModes.reverse }))
    await waitFor(async () => expect((await listDecks(ctx))[0]?.scratchpad).toBe('reverse'))
    expect(await screen.findByText(t.decks.scratchpadSaved)).toBeInTheDocument()
  })

  it('converte notas básicas do baralho em Ida e volta com confirmação', async () => {
    const user = userEvent.setup()
    const { ctx } = renderApp('/baralhos')
    const deck = await createDeck(ctx, 'Hiragana')
    await createNote(ctx, { deckId: deck.id, type: 'basico', front: 'あ', back: 'a', tags: [] })
    await createNote(ctx, { deckId: deck.id, type: 'basico', front: 'い', back: 'i', tags: [] })
    await user.click(await screen.findByRole('button', { name: t.decks.actionsFor('Hiragana') }))
    await user.click(await screen.findByRole('menuitem', { name: t.decks.convertTwoWay }))
    const dlg = await screen.findByRole('alertdialog')
    await user.click(within(dlg).getByRole('button', { name: t.decks.convertTwoWayConfirm }))
    await waitFor(async () =>
      expect((await listNotes(ctx, deck.id)).every((n) => n.type === 'ida_e_volta')).toBe(true),
    )
    expect(await screen.findByText(t.decks.convertTwoWayDone(2))).toBeInTheDocument()
  })
})
