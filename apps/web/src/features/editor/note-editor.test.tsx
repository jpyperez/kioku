import { createDeck, createNote, getNote, listNotes } from '@kioku/data'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { t } from '../../strings/pt-BR'
import { renderApp } from '../../test-render'

beforeEach(() => localStorage.clear())

async function setup(path = '/nota/novo') {
  const user = userEvent.setup()
  const view = renderApp(path)
  const deck = await createDeck(view.ctx, 'Inglês')
  return { user, deck, ...view }
}

describe('NoteEditor', () => {
  it('abre como Básica; salva, limpa os campos e mantém baralho e tipo', async () => {
    const { user, ctx, deck } = await setup()
    const front = await screen.findByLabelText(t.editor.front)
    await waitFor(() => expect(screen.getByLabelText(t.editor.type)).toHaveValue('basico'))
    expect(front).toHaveFocus()
    await user.type(front, 'ubiquitous')
    await user.type(screen.getByLabelText(t.editor.back), 'onipresente')
    await user.type(screen.getByLabelText(t.editor.tags), ' Vocab  vocab Inglês')
    await user.click(screen.getByRole('button', { name: t.editor.save }))
    expect(
      await screen.findByText(`${t.editor.saved} · ${t.editor.generates(1)}`),
    ).toBeInTheDocument()
    const notes = await listNotes(ctx, deck.id)
    expect(notes).toHaveLength(1)
    expect(notes[0]?.front).toBe('ubiquitous')
    expect(notes[0]?.tags).toEqual(['Vocab', 'vocab', 'Inglês'])
    expect(screen.getByLabelText(t.editor.front)).toHaveValue('')
    expect(screen.getByLabelText(t.editor.back)).toHaveValue('')
    expect(screen.getByLabelText(t.editor.deck)).toHaveValue(deck.id)
    expect(screen.getByLabelText(t.editor.type)).toHaveValue('basico')
  })

  it('frente vazia: mostra o erro e mantém o que foi digitado', async () => {
    const { user } = await setup()
    await user.type(await screen.findByLabelText(t.editor.back), 'só o verso')
    await user.click(screen.getByRole('button', { name: t.editor.save }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A frente da nota não pode ficar vazia.',
    )
    expect(screen.getByLabelText(t.editor.back)).toHaveValue('só o verso')
  })

  it('lacuna: conta cartões, prévia com [...] e erro sem lacuna', async () => {
    const { user } = await setup()
    await user.selectOptions(await screen.findByLabelText(t.editor.type), 'lacuna')
    const text = screen.getByLabelText(t.editor.text)
    fireEvent.change(text, { target: { value: 'A {{c1::Paris}} e {{c2::Brasília}}' } })
    expect(screen.getByText(t.editor.generates(2))).toBeInTheDocument()
    const previews = screen.getAllByTestId('preview-card')
    expect(previews).toHaveLength(2)
    expect(
      within(previews[0] as HTMLElement).getByText(/A \[\.\.\.\] e Brasília/),
    ).toBeInTheDocument()
    expect(within(previews[1] as HTMLElement).getByText(/A Paris e \[\.\.\.\]/)).toBeInTheDocument()
    fireEvent.change(text, { target: { value: 'sem lacuna' } })
    await user.click(screen.getByRole('button', { name: t.editor.save }))
    expect(await screen.findByRole('alert')).toHaveTextContent('lacuna')
    expect(text).toHaveValue('sem lacuna')
  })

  it('botão de lacuna envolve a seleção com o próximo número', async () => {
    const { user } = await setup()
    await user.selectOptions(await screen.findByLabelText(t.editor.type), 'lacuna')
    const text = screen.getByLabelText(t.editor.text) as HTMLTextAreaElement
    fireEvent.change(text, { target: { value: 'Paris' } })
    text.focus()
    text.setSelectionRange(0, 5)
    await user.click(screen.getByRole('button', { name: t.editor.fmt.cloze }))
    expect(text).toHaveValue('{{c1::Paris}}')
    // a seleção é restaurada num requestAnimationFrame: espera antes de mexer de novo
    await waitFor(() => expect(text.selectionEnd).toBe(11))

    fireEvent.change(text, { target: { value: '{{c1::a}} {{c2::b}} Rio' } })
    text.focus()
    text.setSelectionRange(20, 23)
    await user.click(screen.getByRole('button', { name: t.editor.fmt.cloze }))
    expect(text).toHaveValue('{{c1::a}} {{c2::b}} {{c3::Rio}}')
  })

  it('negrito envolve a seleção com **', async () => {
    const { user } = await setup()
    const front = (await screen.findByLabelText(t.editor.front)) as HTMLTextAreaElement
    fireEvent.change(front, { target: { value: 'oi' } })
    front.focus()
    front.setSelectionRange(0, 2)
    await user.click(screen.getByRole('button', { name: t.editor.fmt.bold }))
    expect(front).toHaveValue('**oi**')
  })

  it('botão Voltar ao editar uma nota retorna para o baralho sem salvar', async () => {
    const { ctx, deck, unmount } = await setup()
    const note = await createNote(ctx, {
      deckId: deck.id,
      type: 'basico',
      front: 'a',
      back: 'b',
      tags: [],
    })
    unmount()
    const user = userEvent.setup()
    const { router } = renderApp(`/nota/${note.id}`, ctx)
    const front = await screen.findByDisplayValue('a')
    await user.clear(front)
    await user.type(front, 'descartado')
    await user.click(screen.getByRole('button', { name: t.editor.backNav }))
    await waitFor(() => expect(router.state.location.pathname).toBe(`/baralhos/${deck.id}`))
    expect((await getNote(ctx, note.id))?.front).toBe('a')
  })

  it('Ctrl+Enter salva', async () => {
    const { user, ctx, deck } = await setup()
    await user.type(await screen.findByLabelText(t.editor.front), 'q')
    await user.keyboard('{Control>}{Enter}{/Control}')
    await waitFor(async () => expect(await listNotes(ctx, deck.id)).toHaveLength(1))
  })

  it('edita nota existente com updateNote e volta à lista do baralho', async () => {
    const { ctx, deck, unmount } = await setup()
    const note = await createNote(ctx, {
      deckId: deck.id,
      type: 'basico',
      front: 'a',
      back: 'b',
      tags: [],
    })
    unmount()
    const user = userEvent.setup()
    const { router } = renderApp(`/nota/${note.id}`, ctx)
    const front = await screen.findByDisplayValue('a')
    await user.clear(front)
    await user.type(front, 'novo')
    await user.click(screen.getByRole('button', { name: t.editor.save }))
    await waitFor(async () => expect((await getNote(ctx, note.id))?.front).toBe('novo'))
    await waitFor(() => expect(router.state.location.pathname).toBe(`/baralhos/${deck.id}`))
  })

  it('apaga nota existente após confirmar', async () => {
    const { ctx, deck, unmount } = await setup()
    const note = await createNote(ctx, {
      deckId: deck.id,
      type: 'basico',
      front: 'a',
      back: 'b',
      tags: [],
    })
    unmount()
    const user = userEvent.setup()
    renderApp(`/nota/${note.id}`, ctx)
    await user.click(await screen.findByRole('button', { name: t.editor.delete }))
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: t.editor.confirmDelete,
      }),
    )
    await waitFor(async () => expect(await getNote(ctx, note.id)).toBeUndefined())
  })

  it('prévia usa RichText (link perigoso em fórmula não vira <a>)', async () => {
    await setup()
    fireEvent.change(await screen.findByLabelText(t.editor.front), {
      target: { value: '$$\\href{javascript:alert(1)}{x}$$' },
    })
    const preview = screen.getAllByTestId('preview-card')[0] as HTMLElement
    expect(preview.querySelector('.rich-text')).not.toBeNull()
    expect(preview.querySelector('a[href^="javascript"]')).toBeNull()
  })

  it('sem baralhos mostra caminho para criar um', async () => {
    renderApp('/nota/novo')
    expect(await screen.findByRole('link', { name: t.decks.create })).toBeInTheDocument()
  })
})
