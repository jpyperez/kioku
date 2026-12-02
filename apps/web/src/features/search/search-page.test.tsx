import { createDeck, createNote } from '@kioku/data'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { t } from '../../strings/pt-BR'
import { renderApp } from '../../test-render'
import { makeTestCtx } from '../../test-utils'

async function setup() {
  const ctx = makeTestCtx()
  const a = await createDeck(ctx, 'Geografia')
  const b = await createDeck(ctx, 'Português')
  const n1 = await createNote(ctx, {
    deckId: a.id,
    type: 'basico',
    front: 'Capital da França',
    back: 'Paris',
    tags: ['geo'],
  })
  const n2 = await createNote(ctx, {
    deckId: b.id,
    type: 'basico',
    front: 'Ação',
    back: 'ato',
    tags: [],
  })
  return { ctx, a, b, n1, n2 }
}

describe('SearchPage', () => {
  it('sem notas mostra o estado vazio', async () => {
    renderApp('/busca')
    expect(await screen.findByText(t.search.noNotes)).toBeInTheDocument()
  })

  it('lista tudo, filtra por texto sem acento e mostra o contador', async () => {
    const user = userEvent.setup()
    const { ctx, n2 } = await setup()
    renderApp('/busca', ctx)
    expect(await screen.findByText(t.search.results(2))).toBeInTheDocument()
    await user.type(screen.getByRole('searchbox', { name: t.search.queryLabel }), 'acao')
    expect(await screen.findByText(t.search.results(1))).toBeInTheDocument()
    const link = screen.getByRole('link', { name: /Ação/ })
    expect(link).toHaveAttribute('href', `/nota/${n2.id}`)
    expect(screen.queryByRole('link', { name: /França/ })).toBeNull()
  })

  it('filtra por baralho e por etiqueta', async () => {
    const user = userEvent.setup()
    const { ctx, b } = await setup()
    renderApp('/busca', ctx)
    await screen.findByText(t.search.results(2))
    await user.selectOptions(screen.getByLabelText(t.search.deckLabel), b.id)
    expect(await screen.findByText(t.search.results(1))).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText(t.search.deckLabel), '')
    await user.selectOptions(screen.getByLabelText(t.search.tagLabel), 'geo')
    expect(screen.getByRole('link', { name: /França/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Ação/ })).toBeNull()
  })

  it('sem resultado mostra a mensagem', async () => {
    const user = userEvent.setup()
    const { ctx } = await setup()
    renderApp('/busca', ctx)
    await user.type(await screen.findByRole('searchbox'), 'zzz')
    expect(await screen.findByText(t.search.empty)).toBeInTheDocument()
  })
})
