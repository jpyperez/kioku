import { createMemoryHistory, RouterProvider } from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SessionContext } from '../auth/session'
import { createAppRouter } from '../router'
import { t } from '../strings/pt-BR'
import { signedInSession } from '../test-render'
import { isPublicPath } from './app-shell'

describe('AppShell', () => {
  it('mostra os 4 destinos, marca o atual e tem uma única região de rolagem', async () => {
    const router = createAppRouter(createMemoryHistory({ initialEntries: ['/baralhos'] }))
    const { container } = render(
      <SessionContext.Provider value={signedInSession}>
        <RouterProvider router={router} />
      </SessionContext.Provider>,
    )
    const nav = await screen.findByRole('navigation')
    for (const label of [t.nav.today, t.nav.decks, t.nav.progress, t.nav.settings]) {
      expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument()
    }
    expect(within(nav).getByRole('link', { name: t.nav.decks })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(within(nav).getByRole('link', { name: t.nav.today })).not.toHaveAttribute('aria-current')
    expect(container.querySelectorAll('[data-scroll-root]')).toHaveLength(1)
  })

  it('cada destino tem um ícone decorativo e a barra usa o material translúcido', async () => {
    const router = createAppRouter(createMemoryHistory({ initialEntries: ['/baralhos'] }))
    render(
      <SessionContext.Provider value={signedInSession}>
        <RouterProvider router={router} />
      </SessionContext.Provider>,
    )
    const nav = await screen.findByRole('navigation')
    expect(nav).toHaveClass('nav-bar')
    for (const label of [t.nav.today, t.nav.decks, t.nav.progress, t.nav.settings]) {
      const link = within(nav).getByRole('link', { name: label })
      expect(link.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    }
  })

  it('a região de rolagem trava a rolagem horizontal', async () => {
    const router = createAppRouter(createMemoryHistory({ initialEntries: ['/baralhos'] }))
    const { container } = render(
      <SessionContext.Provider value={signedInSession}>
        <RouterProvider router={router} />
      </SessionContext.Provider>,
    )
    await screen.findByRole('navigation')
    expect(container.querySelector('[data-scroll-root]')).toHaveClass('overflow-x-hidden')
  })

  it('rotas públicas (convite) ficam fora do portão de login', () => {
    expect(isPublicPath('/convite/abc')).toBe(true)
    expect(isPublicPath('/baralhos')).toBe(false)
    expect(isPublicPath('/')).toBe(false)
  })
})
