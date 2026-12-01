import { createMemoryHistory, RouterProvider } from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createAppRouter } from '../router'
import { t } from '../strings/pt-BR'

describe('AppShell', () => {
  it('mostra os 4 destinos, marca o atual e tem uma única região de rolagem', async () => {
    const router = createAppRouter(createMemoryHistory({ initialEntries: ['/baralhos'] }))
    const { container } = render(<RouterProvider router={router} />)
    const nav = await screen.findByRole('navigation')
    for (const label of [t.nav.today, t.nav.decks, t.nav.new, t.nav.settings]) {
      expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument()
    }
    expect(within(nav).getByRole('link', { name: t.nav.decks })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(within(nav).getByRole('link', { name: t.nav.today })).not.toHaveAttribute('aria-current')
    expect(container.querySelectorAll('[data-scroll-root]')).toHaveLength(1)
  })
})
