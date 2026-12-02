import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SessionContext, type SessionValue } from '../../auth/session'
import { t } from '../../strings/pt-BR'
import { signedInSession } from '../../test-render'
import { InvitesSection } from './invites-section'

const admin: SessionValue = {
  ...signedInSession,
  user: { name: 'Ada', email: 'ada@x.com', role: 'admin' },
}

const LINK = 'https://kioku.test/convite/tok123'

type Row = {
  id: string
  createdAt: string
  expiresAt: string
  status: string
  usedByEmail: string | null
}
const row = (id: string, status: string, usedByEmail: string | null = null): Row => ({
  id,
  createdAt: '2026-11-01T10:00:00.000Z',
  expiresAt: '2026-11-08T10:00:00.000Z',
  status,
  usedByEmail,
})

function mount(session: SessionValue = admin) {
  return render(
    <SessionContext.Provider value={session}>
      <InvitesSection />
    </SessionContext.Provider>,
  )
}

let rows: Row[]
let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  rows = [
    row('1', 'pendente'),
    row('2', 'usado', 'bia@x.com'),
    row('3', 'expirado'),
    row('4', 'revogado'),
  ]
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (method === 'POST') {
      rows = [row('5', 'pendente'), ...rows]
      return new Response(
        JSON.stringify({ id: '5', link: LINK, expiresAt: '2026-12-08T00:00:00.000Z' }),
      )
    }
    if (method === 'DELETE') {
      const id = url.split('/').pop()
      rows = rows.map((r) => (r.id === id ? { ...r, status: 'revogado' } : r))
      return new Response('{"ok":true}')
    }
    return new Response(JSON.stringify({ invites: rows }))
  })
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('InvitesSection', () => {
  it('não aparece para usuário comum nem busca nada', () => {
    mount(signedInSession)
    expect(screen.queryByText(t.settings.invites.heading)).not.toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('admin vê os quatro estados e "Revogar" só no pendente', async () => {
    mount()
    const list = await screen.findByRole('list')
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(4)
    for (const s of ['pendente', 'usado', 'expirado', 'revogado'] as const) {
      expect(within(list).getByText(t.settings.invites.status[s])).toBeInTheDocument()
    }
    expect(within(list).getByText(t.settings.invites.usedBy('bia@x.com'))).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Revogar/ })).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/invites',
      expect.objectContaining({ credentials: 'same-origin' }),
    )
  })

  it('criar mostra o link uma vez, copia, e recarregar a lista não mostra link', async () => {
    const writeText = vi.fn(async () => {})
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    mount()
    await screen.findByRole('list')
    await user.click(screen.getByRole('button', { name: t.settings.invites.create }))
    const field = await screen.findByLabelText(t.settings.invites.linkLabel)
    expect(field).toHaveValue(LINK)
    await user.click(screen.getByRole('button', { name: t.settings.invites.copy }))
    expect(writeText).toHaveBeenCalledWith(LINK)
    expect(await screen.findByText(t.settings.invites.copied)).toBeInTheDocument()
    // a lista foi recarregada com o novo convite e sem link algum
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(5))
    expect(within(screen.getByRole('list')).queryByText(LINK, { exact: false })).toBeNull()
  })

  it('ao remontar a seção (nova carga) não há link nenhum', async () => {
    const first = mount()
    await screen.findByRole('list')
    await userEvent.setup().click(screen.getByRole('button', { name: t.settings.invites.create }))
    await screen.findByLabelText(t.settings.invites.linkLabel)
    first.unmount()
    mount()
    await screen.findByRole('list')
    expect(screen.queryByLabelText(t.settings.invites.linkLabel)).not.toBeInTheDocument()
  })

  it('sem clipboard mostra a mensagem de fallback', async () => {
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    mount()
    await screen.findByRole('list')
    await user.click(screen.getByRole('button', { name: t.settings.invites.create }))
    await screen.findByLabelText(t.settings.invites.linkLabel)
    await user.click(screen.getByRole('button', { name: t.settings.invites.copy }))
    expect(await screen.findByText(t.settings.invites.copyFailed)).toBeInTheDocument()
  })

  it('revogar chama DELETE e atualiza o estado', async () => {
    const user = userEvent.setup()
    mount()
    await user.click(await screen.findByRole('button', { name: /Revogar/ }))
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/invites/1',
        expect.objectContaining({ method: 'DELETE', credentials: 'same-origin' }),
      ),
    )
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Revogar/ })).not.toBeInTheDocument(),
    )
  })

  it('403, 401 e rede mostram mensagens visíveis', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 403 }))
    const a = mount()
    expect(await screen.findByRole('alert')).toHaveTextContent(t.settings.invites.forbidden)
    a.unmount()
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 401 }))
    const b = mount()
    expect(await screen.findByRole('alert')).toHaveTextContent(t.settings.invites.unauthorized)
    b.unmount()
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    mount()
    expect(await screen.findByRole('alert')).toHaveTextContent(t.settings.invites.offline)
  })

  it('200 que não é JSON mostra erro genérico, não "sem conexão"', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>portal</html>', { status: 200 }))
    mount()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(t.settings.invites.loadError)
    expect(alert).not.toHaveTextContent(t.settings.invites.offline)
  })
})
