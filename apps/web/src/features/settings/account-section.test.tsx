import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SessionContext } from '../../auth/session'
import { t } from '../../strings/pt-BR'
import { SyncContext } from '../../sync/sync-provider'
import type { SyncStatus } from '../../sync/sync-runner'
import { signedInSession } from '../../test-render'
import { AccountSection } from './account-section'

function view(status: Partial<SyncStatus>, session = signedInSession) {
  const trigger = vi.fn()
  const value = {
    status: {
      state: 'idle',
      lastSyncAt: null,
      pending: 0,
      rejectedCount: 0,
      ...status,
    } as SyncStatus,
    trigger,
  }
  render(
    <SessionContext.Provider value={session}>
      <SyncContext.Provider value={value}>
        <AccountSection />
      </SyncContext.Provider>
    </SessionContext.Provider>,
  )
  return { trigger }
}

describe('AccountSection', () => {
  it('mostra nome, e-mail e pendências', () => {
    view({ pending: 3 })
    expect(screen.getByText('Teste')).toBeInTheDocument()
    expect(screen.getByText('teste@example.com')).toBeInTheDocument()
    expect(screen.getByText(t.settings.account.pending(3))).toBeInTheDocument()
  })

  it('mostra quantas alterações o servidor recusou, só quando há alguma', () => {
    view({ rejectedCount: 2 })
    expect(screen.getByText(t.settings.account.rejected(2))).toBeInTheDocument()
    expect(t.settings.account.rejected(2)).toBe('2 alterações não puderam ser sincronizadas')
    expect(t.settings.account.rejected(1)).toBe('1 alteração não pôde ser sincronizada')
  })

  it('sem recusas não mostra o aviso', () => {
    view({})
    expect(screen.queryByText(/não puderam ser sincronizadas|não pôde ser/)).not.toBeInTheDocument()
  })

  it('"Sincronizar agora" chama trigger', async () => {
    const { trigger } = view({})
    await userEvent.setup().click(screen.getByRole('button', { name: t.settings.account.syncNow }))
    expect(trigger).toHaveBeenCalledTimes(1)
  })

  it('mostra nunca sincronizado ou a data da última sincronização', () => {
    view({ lastSyncAt: null })
    expect(screen.getByText(t.settings.account.neverSynced)).toBeInTheDocument()
  })

  it('"Sair" chama signOut da sessão', async () => {
    const signOut = vi.fn(async () => {})
    view({}, { ...signedInSession, signOut })
    await userEvent.setup().click(screen.getByRole('button', { name: t.settings.account.signOut }))
    expect(signOut).toHaveBeenCalled()
  })

  it('unauthorized mostra o aviso e "Entrar de novo" chama signIn', async () => {
    const signIn = vi.fn(async () => {})
    view({ state: 'unauthorized' }, { ...signedInSession, signIn })
    expect(screen.getByRole('alert')).toHaveTextContent(t.settings.account.unauthorized)
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: t.settings.account.signInAgain }))
    expect(signIn).toHaveBeenCalled()
  })

  it('durante o sync o botão fica desabilitado', () => {
    view({ state: 'syncing' })
    expect(screen.getByRole('button', { name: t.settings.account.syncing })).toBeDisabled()
  })
})
