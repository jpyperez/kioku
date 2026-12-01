import { createMemoryHistory, RouterProvider } from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setCtxForTests } from '../data/app-data'
import { createAppRouter } from '../router'
import { t } from '../strings/pt-BR'
import { makeTestCtx } from '../test-utils'
import { ThemeProvider } from '../theme/theme-provider'
import { authClient } from './auth-client'
import { SESSION_KEY, SessionProvider } from './session'

vi.mock('./auth-client', () => ({
  authClient: { signIn: { social: vi.fn(async () => ({})) }, signOut: vi.fn(async () => ({})) },
}))

const stored = { accountId: 'acc-A', name: 'Ana', email: 'ana@x.com', role: 'user' as const }

function stubNetwork(me: 'down' | 401 | { accountId: string; role: 'admin' | 'user' }) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (me === 'down') throw new TypeError('Failed to fetch')
    if (url.endsWith('/api/me')) {
      return me === 401
        ? new Response('{}', { status: 401 })
        : new Response(JSON.stringify(me), { status: 200 })
    }
    if (url.endsWith('/api/auth/get-session')) {
      return new Response(JSON.stringify({ user: { name: 'Ana', email: 'ana@x.com' } }), {
        status: 200,
      })
    }
    return new Response('{}', { status: 404 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function mount(ctx = makeTestCtx()) {
  setCtxForTests(ctx)
  const router = createAppRouter(createMemoryHistory({ initialEntries: ['/'] }))
  render(
    <ThemeProvider>
      <SessionProvider>
        <RouterProvider router={router} />
      </SessionProvider>
    </ThemeProvider>,
  )
  return ctx
}

beforeEach(() => {
  localStorage.clear()
  vi.mocked(authClient.signOut).mockClear()
})
afterEach(() => vi.unstubAllGlobals())

describe('sessão', () => {
  it('sem sessão gravada e /api/me 401: mostra o botão de entrar', async () => {
    stubNetwork(401)
    mount()
    expect(await screen.findByRole('button', { name: t.auth.signInGoogle })).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })

  it('o botão chama o login social do Google voltando para a raiz', async () => {
    stubNetwork(401)
    mount()
    await userEvent.click(await screen.findByRole('button', { name: t.auth.signInGoogle }))
    expect(authClient.signIn.social).toHaveBeenCalledWith({ provider: 'google', callbackURL: '/' })
  })

  it('sessão confirmada online é gravada para abrir offline', async () => {
    stubNetwork({ accountId: 'acc-A', role: 'user' })
    mount()
    await screen.findByRole('navigation')
    expect(JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null')).toEqual(stored)
  })

  it('com sessão gravada e rede caída: entra no app sem login e sem apagar dados', async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(stored))
    stubNetwork('down')
    const ctx = makeTestCtx()
    await ctx.db.meta.put({ key: 'accountId', value: 'acc-A' })
    await ctx.db.meta.put({ key: 'syncCursor', value: 7 })
    mount(ctx)
    expect(await screen.findByRole('navigation')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t.auth.signInGoogle })).not.toBeInTheDocument()
    expect((await ctx.db.meta.get('syncCursor'))?.value).toBe(7)
    expect((await ctx.db.meta.get('accountId'))?.value).toBe('acc-A')
  })

  it('sem sessão gravada e sem rede: explica que o primeiro acesso precisa de internet', async () => {
    stubNetwork('down')
    mount()
    expect(await screen.findByText(t.auth.needsInternet)).toBeInTheDocument()
  })

  it('401 online com sessão gravada: pede novo login e mantém os dados locais', async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(stored))
    stubNetwork(401)
    const ctx = makeTestCtx()
    await ctx.db.meta.put({ key: 'accountId', value: 'acc-A' })
    await ctx.db.meta.put({ key: 'syncCursor', value: 7 })
    mount(ctx)
    expect(await screen.findByRole('button', { name: t.auth.signInGoogle })).toBeInTheDocument()
    expect(screen.getByText(t.auth.sessionExpired)).toBeInTheDocument()
    expect((await ctx.db.meta.get('syncCursor'))?.value).toBe(7)
    expect((await ctx.db.meta.get('accountId'))?.value).toBe('acc-A')
  })

  it('conta diferente da vinculada: pergunta e só "Apagar e entrar" apaga', async () => {
    stubNetwork({ accountId: 'acc-B', role: 'user' })
    const ctx = makeTestCtx()
    await ctx.db.meta.put({ key: 'accountId', value: 'acc-A' })
    await ctx.db.meta.put({ key: 'syncCursor', value: 7 })
    mount(ctx)
    expect(
      await screen.findByRole('alertdialog', { name: t.auth.switch.title }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    expect((await ctx.db.meta.get('accountId'))?.value).toBe('acc-A')

    await userEvent.click(screen.getByRole('button', { name: t.auth.switch.confirm }))
    expect(await screen.findByRole('navigation')).toBeInTheDocument()
    expect(await ctx.db.meta.get('accountId')).toBeUndefined()
    expect(await ctx.db.meta.get('syncCursor')).toBeUndefined()
    expect(JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null')).toMatchObject({
      accountId: 'acc-B',
    })
  })

  it('cancelar a troca sai da conta e mantém os dados', async () => {
    stubNetwork({ accountId: 'acc-B', role: 'user' })
    const ctx = makeTestCtx()
    await ctx.db.meta.put({ key: 'accountId', value: 'acc-A' })
    mount(ctx)
    await userEvent.click(await screen.findByRole('button', { name: t.auth.switch.cancel }))
    expect(await screen.findByRole('button', { name: t.auth.signInGoogle })).toBeInTheDocument()
    expect(authClient.signOut).toHaveBeenCalled()
    expect((await ctx.db.meta.get('accountId'))?.value).toBe('acc-A')
    expect(localStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('banco ainda sem vínculo entra direto (será adotado no primeiro sync)', async () => {
    stubNetwork({ accountId: 'acc-B', role: 'user' })
    mount()
    expect(await screen.findByRole('navigation')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
  })
})
