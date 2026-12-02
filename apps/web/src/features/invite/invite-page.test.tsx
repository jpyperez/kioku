import { createMemoryHistory, RouterProvider } from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionContext, type SessionValue } from '../../auth/session'
import { createAppRouter } from '../../router'
import { t } from '../../strings/pt-BR'
import { signedInSession } from '../../test-render'

const signedOut = (signIn: SessionValue['signIn']): SessionValue => ({
  ...signedInSession,
  status: 'signed-out',
  user: null,
  verified: false,
  signIn,
})

function mount(signIn: SessionValue['signIn'] = vi.fn(async () => {})) {
  const router = createAppRouter(createMemoryHistory({ initialEntries: ['/convite/abc'] }))
  render(
    <SessionContext.Provider value={signedOut(signIn)}>
      <RouterProvider router={router} />
    </SessionContext.Provider>,
  )
  return signIn
}

afterEach(() => vi.unstubAllGlobals())

describe('InvitePage', () => {
  it('convite aceito inicia o login do Google, sem passar pelo portão de login', async () => {
    const fetchMock = vi.fn(async () => new Response('{"ok":true}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const signIn = mount()
    await waitFor(() => expect(signIn).toHaveBeenCalledTimes(1))
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/invites/accept',
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        body: JSON.stringify({ token: 'abc' }),
      }),
    )
    expect(screen.queryByRole('button', { name: t.auth.signInGoogle })).not.toBeInTheDocument()
  })

  it('convite recusado (400) mostra a mensagem e não faz login', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"error":"invalid_invite"}', { status: 400 })),
    )
    const signIn = mount()
    expect(await screen.findByRole('alert')).toHaveTextContent(t.invite.invalid)
    expect(screen.getByRole('link', { name: t.invite.back })).toBeInTheDocument()
    expect(signIn).not.toHaveBeenCalled()
  })

  it('falha de rede mostra aviso e "Tentar de novo" repete', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response('{"ok":true}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const signIn = mount()
    expect(await screen.findByRole('alert')).toHaveTextContent(t.invite.networkError)
    await userEvent.setup().click(screen.getByRole('button', { name: t.invite.retry }))
    await waitFor(() => expect(signIn).toHaveBeenCalledTimes(1))
  })

  it.each([500, 502, 429])(
    'status %i não é convite inválido: pede nova tentativa',
    async (status) => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response('{}', { status }))
        .mockResolvedValueOnce(new Response('{"ok":true}', { status: 200 }))
      vi.stubGlobal('fetch', fetchMock)
      const signIn = mount()
      expect(await screen.findByRole('alert')).toHaveTextContent(t.invite.networkError)
      expect(screen.queryByText(t.invite.invalid)).not.toBeInTheDocument()
      expect(signIn).not.toHaveBeenCalled()
      await userEvent.setup().click(screen.getByRole('button', { name: t.invite.retry }))
      await waitFor(() => expect(signIn).toHaveBeenCalledTimes(1))
    },
  )

  it('falha ao iniciar o login mostra erro', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"ok":true}', { status: 200 })),
    )
    mount(
      vi.fn(async () => {
        throw new Error('x')
      }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(t.invite.signInError)
  })
})
