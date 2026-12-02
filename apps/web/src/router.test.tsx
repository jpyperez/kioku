import { createMemoryHistory, RouterProvider } from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import { SessionContext } from './auth/session'
import { createAppRouter } from './router'
import { t } from './strings/pt-BR'
import { signedInSession } from './test-render'
import { ThemeProvider } from './theme/theme-provider'

async function renderAt(
  path: string,
  ready: () => Promise<unknown> = () => screen.findByRole('heading', { level: 1 }),
) {
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }))
  render(
    <ThemeProvider>
      <SessionContext.Provider value={signedInSession}>
        <RouterProvider router={router} />
      </SessionContext.Provider>
    </ThemeProvider>,
  )
  await ready()
}

describe('rotas', () => {
  it('/baralhos', async () => {
    await renderAt('/baralhos')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t.nav.decks)
  })
  it('/baralhos?novo=true abre o diálogo Novo baralho', async () => {
    await renderAt('/baralhos?novo=true', () =>
      screen.findByRole('dialog', { name: t.decks.newDeck }),
    )
    expect(screen.getByRole('dialog', { name: t.decks.newDeck })).toBeInTheDocument()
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
  it('/progresso', async () => {
    await renderAt('/progresso')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t.progress.title)
  })
  it('/nota/novo', async () => {
    await renderAt('/nota/novo')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t.editor.titleNew)
  })
})
