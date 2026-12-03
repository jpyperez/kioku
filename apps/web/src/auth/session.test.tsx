import { createDeck } from '@kioku/data'
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setCtxForTests } from '../data/app-data'
import { disablePush } from '../features/settings/push-client'
import { createAppRouter } from '../router'
import { t } from '../strings/pt-BR'
import { captureDownloads } from '../test-downloads'
import { makeTestCtx } from '../test-utils'
import { ThemeProvider } from '../theme/theme-provider'
import { authClient } from './auth-client'
import { SESSION_KEY, SessionProvider, SIGNED_OUT_KEY, useSession } from './session'

vi.mock('./auth-client', () => ({
  authClient: { signIn: { social: vi.fn(async () => ({})) }, signOut: vi.fn(async () => ({})) },
}))

vi.mock('../features/settings/push-client', async (orig) => ({
  ...(await orig<typeof import('../features/settings/push-client')>()),
  disablePush: vi.fn(async () => {}),
}))

const stored = { accountId: 'acc-A', name: 'Ana', email: 'ana@x.com', role: 'user' as const }

type MeBody = { accountId: string; role: 'admin' | 'user'; name?: string; email?: string }

function stubNetwork(me: 'down' | 401 | MeBody) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (me === 'down') throw new TypeError('Failed to fetch')
    if (url.endsWith('/api/me')) {
      return me === 401
        ? new Response('{}', { status: 401 })
        : new Response(JSON.stringify(me), { status: 200 })
    }
    return new Response('{}', { status: 404 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function VerifiedProbe() {
  const { verified, signOut } = useSession()
  return (
    <>
      <output data-testid="verified">{String(verified)}</output>
      <button type="button" data-testid="probe-signout" onClick={() => void signOut()}>
        sair (teste)
      </button>
    </>
  )
}

/** Web Locks falsa: um mutex por nome, que registra os pedidos (nome e opções). */
function fakeLocks() {
  const tails = new Map<string, Promise<unknown>>()
  const requests: { name: string; options: LockOptions }[] = []
  const request = (
    name: string,
    a: LockOptions | ((lock: Lock | null) => Promise<unknown>),
    b?: (lock: Lock | null) => Promise<unknown>,
  ) => {
    const fn = typeof a === 'function' ? a : (b as (lock: Lock | null) => Promise<unknown>)
    const options = typeof a === 'function' ? {} : a
    requests.push({ name, options })
    const run = (tails.get(name) ?? Promise.resolve()).then(() => fn({ name, mode: 'exclusive' }))
    tails.set(
      name,
      run.then(
        () => undefined,
        () => undefined,
      ),
    )
    return run
  }
  Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true })
  return { requests, request }
}

function mount(ctx = makeTestCtx()) {
  setCtxForTests(ctx)
  const router = createAppRouter(createMemoryHistory({ initialEntries: ['/'] }))
  render(
    <ThemeProvider>
      <SessionProvider>
        <VerifiedProbe />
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
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true })
})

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
    expect(authClient.signIn.social).toHaveBeenCalledWith({
      provider: 'google',
      callbackURL: '/',
      errorCallbackURL: '/',
    })
  })

  it('sessão confirmada online é gravada para abrir offline, com nome e e-mail do /api/me', async () => {
    const fetchMock = stubNetwork({
      accountId: 'acc-A',
      role: 'user',
      name: 'Ana',
      email: 'ana@x.com',
    })
    mount()
    await screen.findByRole('navigation')
    expect(JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null')).toEqual(stored)
    const urls = fetchMock.mock.calls.map(([u]) => String(u))
    expect(urls.some((u) => u.includes('get-session'))).toBe(false)
  })

  it('/api/me sem nome e e-mail: mantém os da sessão gravada da mesma conta', async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(stored))
    stubNetwork({ accountId: 'acc-A', role: 'admin' })
    mount()
    await waitFor(() => expect(screen.getByTestId('verified')).toHaveTextContent('true'))
    expect(JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null')).toEqual({
      ...stored,
      role: 'admin',
    })
  })

  it('o tempo limite da sondagem não usa AbortSignal.timeout (falta em Safari antigo)', async () => {
    const timeout = vi.fn()
    vi.stubGlobal(
      'AbortSignal',
      Object.assign(() => {}, { timeout }),
    )
    stubNetwork({ accountId: 'acc-A', role: 'user' })
    mount()
    await screen.findByRole('navigation')
    expect(timeout).not.toHaveBeenCalled()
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

  it('troca de conta com alterações não sincronizadas: avisa quantas e exporta backup antes', async () => {
    stubNetwork({ accountId: 'acc-B', role: 'user' })
    const files = captureDownloads()
    const ctx = makeTestCtx()
    await createDeck(ctx, 'Pendente')
    await createDeck(ctx, 'Outro')
    await ctx.db.meta.put({ key: 'accountId', value: 'acc-A' })
    await ctx.db.meta.put({ key: 'rejected', value: [{ table: 'decks', id: 'x', at: 1 }] })
    mount(ctx)
    const dialog = await screen.findByRole('alertdialog', { name: t.auth.switch.title })
    // 2 na fila + 1 recusada
    expect(dialog).toHaveTextContent(t.auth.switch.unsynced(3))
    await userEvent.click(screen.getByRole('button', { name: t.auth.switch.exportBackup }))
    await waitFor(() => expect(files).toHaveLength(1))
    expect(files[0]?.name).toMatch(/^kioku-backup-.*\.json$/)
    const backup = JSON.parse((await files[0]?.blob.text()) as string)
    expect(backup.decks.map((d: { name: string }) => d.name).sort()).toEqual(['Outro', 'Pendente'])
    // exportar não apaga nem fecha o diálogo
    expect(await ctx.db.decks.count()).toBe(2)
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: t.auth.switch.confirm }))
    expect(await screen.findByRole('navigation')).toBeInTheDocument()
    expect(await ctx.db.decks.count()).toBe(0)
  })

  it('troca de conta sem nada pendente não mostra aviso nem exportação', async () => {
    stubNetwork({ accountId: 'acc-B', role: 'user' })
    const ctx = makeTestCtx()
    await ctx.db.meta.put({ key: 'accountId', value: 'acc-A' })
    mount(ctx)
    await screen.findByRole('alertdialog', { name: t.auth.switch.title })
    expect(
      screen.queryByRole('button', { name: t.auth.switch.exportBackup }),
    ).not.toBeInTheDocument()
  })

  it('"Apagar e entrar" espera o lock do sync (sem ifAvailable) antes de apagar', async () => {
    stubNetwork({ accountId: 'acc-B', role: 'user' })
    const locks = fakeLocks()
    const ctx = makeTestCtx()
    await ctx.db.meta.put({ key: 'accountId', value: 'acc-A' })
    // um ciclo de sync em voo segura o lock
    let release!: () => void
    void locks.request(
      'kioku-sync',
      () =>
        new Promise<void>((r) => {
          release = r
        }),
    )
    mount(ctx)
    await userEvent.click(await screen.findByRole('button', { name: t.auth.switch.confirm }))
    await waitFor(() => expect(locks.requests).toHaveLength(2))
    expect(locks.requests[1]).toEqual({ name: 'kioku-sync', options: {} })
    await new Promise((r) => setTimeout(r, 30))
    expect((await ctx.db.meta.get('accountId'))?.value).toBe('acc-A')
    release()
    expect(await screen.findByRole('navigation')).toBeInTheDocument()
    expect(await ctx.db.meta.get('accountId')).toBeUndefined()
  })

  describe('saída offline', () => {
    it('signOut sem rede grava a marca e não reentra pelo cookie ainda válido', async () => {
      stubNetwork({ accountId: 'acc-A', role: 'user', name: 'Ana', email: 'ana@x.com' })
      mount()
      expect(await screen.findByRole('navigation')).toBeInTheDocument()
      vi.mocked(authClient.signOut).mockRejectedValueOnce(new TypeError('Failed to fetch'))
      await userEvent.click(screen.getByTestId('probe-signout'))
      expect(await screen.findByRole('button', { name: t.auth.signInGoogle })).toBeInTheDocument()
      expect(localStorage.getItem(SIGNED_OUT_KEY)).not.toBeNull()
    })

    it('com a marca, abrir o app não entra pelo cookie e repete o signOut; sucesso limpa a marca', async () => {
      const fetchMock = stubNetwork({ accountId: 'acc-A', role: 'user' })
      localStorage.setItem(SIGNED_OUT_KEY, '1')
      vi.mocked(authClient.signOut).mockRejectedValueOnce(new TypeError('Failed to fetch'))
      mount()
      expect(await screen.findByRole('button', { name: t.auth.signInGoogle })).toBeInTheDocument()
      await waitFor(() => expect(authClient.signOut).toHaveBeenCalledTimes(1))
      expect(localStorage.getItem(SIGNED_OUT_KEY)).not.toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
      // a rede volta: repete o signOut, que agora dá certo
      act(() => {
        fireEvent(window, new Event('online'))
      })
      await waitFor(() => expect(authClient.signOut).toHaveBeenCalledTimes(2))
      await waitFor(() => expect(localStorage.getItem(SIGNED_OUT_KEY)).toBeNull())
      expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    })

    it('novo login limpa a marca', async () => {
      stubNetwork(401)
      localStorage.setItem(SIGNED_OUT_KEY, '1')
      vi.mocked(authClient.signOut).mockRejectedValueOnce(new TypeError('Failed to fetch'))
      mount()
      await userEvent.click(await screen.findByRole('button', { name: t.auth.signInGoogle }))
      await waitFor(() => expect(authClient.signIn.social).toHaveBeenCalled())
      expect(localStorage.getItem(SIGNED_OUT_KEY)).toBeNull()
    })
  })

  it('sair cancela a assinatura push do aparelho antes de encerrar a sessão', async () => {
    const order: string[] = []
    vi.mocked(disablePush).mockImplementationOnce(async () => {
      order.push('push')
    })
    vi.mocked(authClient.signOut).mockImplementationOnce(async () => {
      order.push('signOut')
      return {} as never
    })
    stubNetwork({ accountId: 'acc-A', role: 'user' })
    mount()
    await userEvent.click(await screen.findByTestId('probe-signout'))
    await waitFor(() => expect(order).toEqual(['push', 'signOut']))
  })

  it('sair segue mesmo se cancelar o push falhar', async () => {
    vi.mocked(disablePush).mockRejectedValueOnce(new Error('sem rede'))
    stubNetwork({ accountId: 'acc-A', role: 'user' })
    mount()
    await userEvent.click(await screen.findByTestId('probe-signout'))
    expect(await screen.findByRole('button', { name: t.auth.signInGoogle })).toBeInTheDocument()
    expect(authClient.signOut).toHaveBeenCalled()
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

  describe('abertura otimista com sessão gravada', () => {
    function deferredMe() {
      let resolve!: (r: Response) => void
      const pending = new Promise<Response>((r) => {
        resolve = r
      })
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
          const url = String(input)
          if (url.endsWith('/api/me')) return pending
          return new Response('{}', { status: 404 })
        }),
      )
      return resolve
    }

    it('fetch que nunca responde: abre o app pela sessão gravada, sem login e sem verificar', async () => {
      localStorage.setItem(SESSION_KEY, JSON.stringify(stored))
      vi.stubGlobal(
        'fetch',
        vi.fn(() => new Promise<Response>(() => {})),
      )
      mount()
      expect(await screen.findByRole('navigation')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: t.auth.signInGoogle })).not.toBeInTheDocument()
      expect(screen.getByTestId('verified')).toHaveTextContent('false')
    })

    it('verified só vira true depois do /api/me confirmar', async () => {
      localStorage.setItem(SESSION_KEY, JSON.stringify(stored))
      const resolve = deferredMe()
      const ctx = makeTestCtx()
      await ctx.db.meta.put({ key: 'accountId', value: 'acc-A' })
      mount(ctx)
      await screen.findByRole('navigation')
      expect(screen.getByTestId('verified')).toHaveTextContent('false')
      resolve(new Response(JSON.stringify({ accountId: 'acc-A', role: 'user' })))
      await waitFor(() => expect(screen.getByTestId('verified')).toHaveTextContent('true'))
    })

    it('401 tardio leva ao login e mantém os dados', async () => {
      localStorage.setItem(SESSION_KEY, JSON.stringify(stored))
      const resolve = deferredMe()
      const ctx = makeTestCtx()
      await ctx.db.meta.put({ key: 'accountId', value: 'acc-A' })
      mount(ctx)
      await screen.findByRole('navigation')
      resolve(new Response('{}', { status: 401 }))
      expect(await screen.findByRole('button', { name: t.auth.signInGoogle })).toBeInTheDocument()
      expect((await ctx.db.meta.get('accountId'))?.value).toBe('acc-A')
    })

    it('conta diferente tardia bloqueia o app com o diálogo', async () => {
      localStorage.setItem(SESSION_KEY, JSON.stringify(stored))
      const resolve = deferredMe()
      const ctx = makeTestCtx()
      await ctx.db.meta.put({ key: 'accountId', value: 'acc-A' })
      mount(ctx)
      await screen.findByRole('navigation')
      resolve(new Response(JSON.stringify({ accountId: 'acc-B', role: 'user' })))
      expect(await screen.findByRole('alertdialog')).toBeInTheDocument()
      expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
      expect(screen.getByTestId('verified')).toHaveTextContent('false')
    })

    it('navigator.onLine falso: não consulta /api/me', async () => {
      localStorage.setItem(SESSION_KEY, JSON.stringify(stored))
      const fetchMock = stubNetwork({ accountId: 'acc-A', role: 'user' })
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      mount()
      await screen.findByRole('navigation')
      expect(fetchMock).not.toHaveBeenCalled()
    })
  })

  it('troca de conta: falha ao apagar mostra erro e reabilita; enquanto apaga, desabilita', async () => {
    stubNetwork({ accountId: 'acc-B', role: 'user' })
    const ctx = makeTestCtx()
    await ctx.db.meta.put({ key: 'accountId', value: 'acc-A' })
    let fail!: (e: Error) => void
    vi.spyOn(ctx.db.notes, 'clear').mockImplementation(
      () =>
        new Promise<void>((_, rej) => {
          fail = rej
        }) as never,
    )
    mount(ctx)
    await userEvent.click(await screen.findByRole('button', { name: t.auth.switch.confirm }))
    expect(screen.getByRole('button', { name: t.auth.switch.confirm })).toBeDisabled()
    expect(screen.getByRole('button', { name: t.auth.switch.cancel })).toBeDisabled()
    fail(new Error('idb'))
    expect(await screen.findByRole('alert')).toHaveTextContent(t.auth.switch.error)
    expect(screen.getByRole('button', { name: t.auth.switch.confirm })).toBeEnabled()
  })

  it('falha do IndexedDB na abertura: mostra erro com nova tentativa', async () => {
    stubNetwork({ accountId: 'acc-B', role: 'user' })
    const ctx = makeTestCtx()
    vi.spyOn(ctx.db.meta, 'get').mockRejectedValueOnce(new Error('idb'))
    mount(ctx)
    expect(await screen.findByRole('alert')).toHaveTextContent(t.auth.loadError)
    await userEvent.click(screen.getByRole('button', { name: t.auth.retry }))
    expect(await screen.findByRole('navigation')).toBeInTheDocument()
  })
})
