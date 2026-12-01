import { createDeck, createNote, deleteDeck } from '@kioku/data'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { t } from '../../strings/pt-BR'
import { renderApp } from '../../test-render'

async function setup() {
  const view = renderApp('/baralhos')
  const deck = await createDeck(view.ctx, 'Inglês')
  return { ...view, deck }
}

describe('DeckNotesPage', () => {
  it('baralho sem notas mostra o estado vazio e o atalho para criar', async () => {
    const { router, deck } = await setup()
    await router.navigate({ to: '/baralhos/$deckId', params: { deckId: deck.id } })
    expect(await screen.findByText(t.decks.noNotes)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Inglês' })).toBeInTheDocument()
    const add = screen.getByRole('link', { name: t.decks.addNote })
    expect(add).toHaveAttribute('href', `/nota/novo?deck=${deck.id}`)
    // sem cartões: Estudar desabilitado
    expect(screen.queryByRole('link', { name: t.decks.study })).toBeNull()
    expect(screen.getByRole('button', { name: t.decks.study })).toBeDisabled()
  })

  it('lista as notas em ordem de criação e leva à edição', async () => {
    const { router, deck, ctx } = await setup()
    const a = await createNote(ctx, {
      deckId: deck.id,
      type: 'basico',
      front: 'primeira',
      back: 'x',
      tags: ['t1'],
    })
    ctx.advance(1000)
    await createNote(ctx, {
      deckId: deck.id,
      type: 'lacuna',
      front: 'A {{c1::b}}',
      back: '',
      tags: [],
    })
    await router.navigate({ to: '/baralhos/$deckId', params: { deckId: deck.id } })
    const items = await screen.findAllByRole('link', { name: /primeira|A \{\{c1::b\}\}/ })
    expect(items.map((i) => i.textContent)).toEqual([
      expect.stringContaining('primeira'),
      expect.stringContaining('A {{c1::b}}'),
    ])
    expect(items[0]).toHaveTextContent(t.editor.types.basico)
    expect(items[0]).toHaveTextContent('t1')
    expect(items[0]).toHaveAttribute('href', `/nota/${a.id}`)
    const study = screen.getByRole('link', { name: t.decks.study })
    expect(study).toHaveAttribute('href', `/revisao?deck=${deck.id}`)
    await userEvent.setup().click(items[0] as HTMLElement)
    await waitFor(() => expect(router.state.location.pathname).toBe(`/nota/${a.id}`))
  })

  it('baralho inexistente ou apagado mostra "não encontrado" com volta', async () => {
    const { router, deck, ctx } = await setup()
    await router.navigate({ to: '/baralhos/$deckId', params: { deckId: 'nao-existe' } })
    expect(await screen.findByText(t.decks.notFound)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: t.decks.back })).toHaveAttribute('href', '/baralhos')
    await router.navigate({ to: '/baralhos/$deckId', params: { deckId: deck.id } })
    expect(await screen.findByRole('heading', { level: 1, name: 'Inglês' })).toBeInTheDocument()
    await deleteDeck(ctx, deck.id)
    expect(await screen.findByText(t.decks.notFound)).toBeInTheDocument()
  })
})
