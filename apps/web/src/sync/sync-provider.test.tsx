import { render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionContext, type SessionValue } from '../auth/session'
import { setCtxForTests } from '../data/app-data'
import { signedInSession } from '../test-render'
import { makeTestCtx } from '../test-utils'
import { SyncProvider } from './sync-provider'

afterEach(() => vi.unstubAllGlobals())

function mount(session: SessionValue) {
  setCtxForTests(makeTestCtx())
  const fetchMock = vi.fn(async () => new Response('{}', { status: 401 }))
  vi.stubGlobal('fetch', fetchMock)
  const view = render(
    <SessionContext.Provider value={session}>
      <SyncProvider>
        <p>filho</p>
      </SyncProvider>
    </SessionContext.Provider>,
  )
  return { fetchMock, view }
}

describe('SyncProvider', () => {
  it('sessão lembrada sem confirmação do servidor não sincroniza', async () => {
    const { fetchMock } = mount({ ...signedInSession, verified: false })
    await new Promise((r) => setTimeout(r, 50))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sessão deslogada não sincroniza', async () => {
    const { fetchMock } = mount({ ...signedInSession, status: 'signed-out', user: null })
    await new Promise((r) => setTimeout(r, 50))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sessão que deixa de ser verified para o runner: gatilhos e eventos não sincronizam mais', async () => {
    const ctx = makeTestCtx()
    setCtxForTests(ctx)
    const fetchMock = vi.fn(async () => new Response('{}', { status: 500 }))
    vi.stubGlobal('fetch', fetchMock)
    const tree = (session: SessionValue) => (
      <SessionContext.Provider value={session}>
        <SyncProvider>
          <p>filho</p>
        </SyncProvider>
      </SessionContext.Provider>
    )
    const view = render(tree(signedInSession))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 30))
    view.rerender(tree({ ...signedInSession, verified: false }))
    const calls = fetchMock.mock.calls.length
    window.dispatchEvent(new Event('online'))
    document.dispatchEvent(new Event('visibilitychange'))
    await new Promise((r) => setTimeout(r, 50))
    expect(fetchMock.mock.calls.length).toBe(calls)
  })

  it('unauthorized do runner chama retry() da sessão uma vez', async () => {
    const retry = vi.fn()
    mount({ ...signedInSession, retry })
    await waitFor(() => expect(retry).toHaveBeenCalledTimes(1))
    await new Promise((r) => setTimeout(r, 50))
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('account_mismatch do runner chama retry() da sessão uma vez', async () => {
    const retry = vi.fn()
    setCtxForTests(makeTestCtx())
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url === '/api/me'
          ? new Response(JSON.stringify({ accountId: 'outra' }), { status: 200 })
          : new Response('{}', { status: 500 }),
      ),
    )
    const ctx = makeTestCtx()
    await ctx.db.meta.put({ key: 'accountId', value: 'minha' })
    setCtxForTests(ctx)
    render(
      <SessionContext.Provider value={{ ...signedInSession, retry }}>
        <SyncProvider>
          <p>filho</p>
        </SyncProvider>
      </SessionContext.Provider>,
    )
    await waitFor(() => expect(retry).toHaveBeenCalledTimes(1))
    await new Promise((r) => setTimeout(r, 50))
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('sessão confirmada sincroniza ao montar', async () => {
    const { fetchMock } = mount(signedInSession)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const first = fetchMock.mock.calls[0] as unknown as [string]
    expect(first[0]).toBe('/api/me')
  })
})
