import { createMemoryHistory, RouterProvider } from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import { SessionContext } from './auth/session'
import { createAppRouter } from './router'
import { t } from './strings/pt-BR'
import { signedInSession } from './test-render'
import { ThemeProvider } from './theme/theme-provider'

async function renderAt(path: string) {
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }))
  render(
    <ThemeProvider>
      <SessionContext.Provider value={signedInSession}>
        <RouterProvider router={router} />
      </SessionContext.Provider>
    </ThemeProvider>,
  )
  await screen.findByRole('heading', { level: 1 })
}

describe('rotas', () => {
  it('/baralhos', async () => {
    await renderAt('/baralhos')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t.nav.decks)
  })
  it('/ajustes', async () => {
    await renderAt('/ajustes')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t.nav.settings)
  })
  it('/', async () => {
    await renderAt('/')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t.nav.today)
  })
  it('/revisao', async () => {
    await renderAt('/revisao')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t.review.title)
  })
  it('/nota/novo', async () => {
    await renderAt('/nota/novo')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t.editor.titleNew)
  })
})
