import { createDeck, createNote, reviewCard, saveSettings } from '@kioku/data'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { setCtxForTests } from '../../data/app-data'
import { t } from '../../strings/pt-BR'
import { makeTestCtx } from '../../test-utils'
import { SessionEnd } from './session-end'

function view(
  summary: { reviewed: number; totalMs: number; goalMetNow: boolean },
  ctx = makeTestCtx(),
) {
  setCtxForTests(ctx)
  const root = createRootRoute()
  const index = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => <SessionEnd summary={summary} deckName="Inglês" />,
  })
  const router = createRouter({
    routeTree: root.addChildren([index]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  return render(<RouterProvider router={router as never} />)
}

describe('SessionEnd', () => {
  it('mostra o resumo, o carimbo decorativo e volta para Hoje', async () => {
    const { container } = view({ reviewed: 3, totalMs: 130_000, goalMetNow: false })
    expect(await screen.findByText(t.review.done)).toBeInTheDocument()
    expect(screen.getByText(t.review.endSummary('Inglês', 3, '2 min'))).toBeInTheDocument()
    expect(container.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    expect(container.querySelector('svg[role="img"]')).toBeNull()
    expect(screen.getByRole('link', { name: t.review.toToday })).toHaveAttribute('href', '/')
    expect(screen.queryByText(t.today.goalMet)).toBeNull()
  })

  it('"Meta do dia atingida" com goalMetNow', async () => {
    view({ reviewed: 1, totalMs: 1000, goalMetNow: true })
    expect(await screen.findByText(t.today.goalMet)).toBeInTheDocument()
  })

  it('"Meta do dia atingida" quando a meta de hoje já estava cumprida', async () => {
    const ctx = makeTestCtx()
    const d = await createDeck(ctx, 'X')
    await createNote(ctx, { deckId: d.id, type: 'basico', front: 'a', back: 'b', tags: [] })
    await saveSettings(ctx, { dailyGoal: { target: 1, orClearDue: false } })
    const card = (await ctx.db.cardState.toArray())[0]
    await reviewCard(ctx, card?.id as string, 1, 500)
    view({ reviewed: 0, totalMs: 0, goalMetNow: false }, ctx)
    expect(await screen.findByText(t.today.goalMet)).toBeInTheDocument()
  })

  async function metCtx() {
    const ctx = makeTestCtx()
    const d = await createDeck(ctx, 'X')
    await createNote(ctx, { deckId: d.id, type: 'basico', front: 'a', back: 'b', tags: [] })
    await saveSettings(ctx, { dailyGoal: { target: 1, orClearDue: false } })
    const card = (await ctx.db.cardState.toArray())[0]
    await reviewCard(ctx, card?.id as string, 1, 500)
    return ctx
  }

  it('com goalMetNow e meta gravada: "Continuar" abre a sequência e o segundo "Continuar" volta para Hoje', async () => {
    view({ reviewed: 1, totalMs: 1000, goalMetNow: true }, await metCtx())
    fireEvent.click(await screen.findByRole('button', { name: t.streak.continue }))
    expect(await screen.findByRole('heading', { name: t.streak.label(1) })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: t.streak.continue })).toHaveAttribute('href', '/')
  })

  it('com goalMetNow o "Continuar" já existe antes de a consulta ao vivo responder', async () => {
    view({ reviewed: 1, totalMs: 1000, goalMetNow: true }, await metCtx())
    // primeira pintura: assim que o resumo aparece, sem esperar a consulta ao vivo
    await screen.findByText(t.review.done)
    expect(screen.getByRole('button', { name: t.streak.continue })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: t.review.toToday })).toBeNull()
    await act(async () => {})
  })

  it('virada do dia (goalMetNow sem marca hoje): volta a mostrar "Voltar para Hoje", sem "Continuar"', async () => {
    view({ reviewed: 1, totalMs: 1000, goalMetNow: true })
    expect(await screen.findByRole('link', { name: t.review.toToday })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t.streak.continue })).toBeNull()
  })

  it('sem goalMetNow não há "Continuar": só "Voltar para Hoje"', async () => {
    view({ reviewed: 1, totalMs: 1000, goalMetNow: false })
    expect(await screen.findByRole('link', { name: t.review.toToday })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t.streak.continue })).toBeNull()
  })

  it('segunda sessão no mesmo dia (goalMetNow false, meta já cumprida): sem etapa de celebração', async () => {
    view({ reviewed: 1, totalMs: 1000, goalMetNow: false }, await metCtx())
    expect(await screen.findByRole('link', { name: t.review.toToday })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t.streak.continue })).toBeNull()
  })

  it('nenhum texto muda conforme as notas dadas: resumos idênticos geram o mesmo DOM', async () => {
    // O resumo não carrega as notas; revisões "Errei" e "Fácil" produzem o mesmo objeto.
    const same = { reviewed: 2, totalMs: 60_000, goalMetNow: false }
    const a = view(same)
    await screen.findByText(t.review.done)
    const htmlA = a.container.innerHTML
    a.unmount()
    const b = view({ ...same })
    await screen.findByText(t.review.done)
    expect(b.container.innerHTML).toBe(htmlA)
    await act(async () => {})
  })
})
