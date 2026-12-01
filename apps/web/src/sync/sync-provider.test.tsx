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

  it('sessão confirmada sincroniza ao montar', async () => {
    const { fetchMock } = mount(signedInSession)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const first = fetchMock.mock.calls[0] as unknown as [string]
    expect(first[0]).toBe('/api/me')
  })
})
