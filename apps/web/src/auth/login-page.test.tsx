import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { t } from '../strings/pt-BR'
import { LoginPage } from './login-page'
import { SessionContext, type SessionValue } from './session'

function value(over: Partial<SessionValue> = {}): SessionValue {
  return {
    status: 'signed-out',
    user: null,
    offline: false,
    expired: false,
    verified: false,
    failed: false,
    retry: vi.fn(),
    signIn: vi.fn(async () => {}),
    signOut: vi.fn(async () => {}),
    ...over,
  }
}

function mount(v: SessionValue) {
  render(
    <SessionContext.Provider value={v}>
      <LoginPage />
    </SessionContext.Provider>,
  )
}

describe('LoginPage', () => {
  it('tem título, botão rotulado e chama signIn', async () => {
    const v = value()
    mount(v)
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: t.auth.signInGoogle }))
    expect(v.signIn).toHaveBeenCalled()
  })

  it('offline: avisa que o primeiro acesso precisa de internet', () => {
    mount(value({ offline: true }))
    expect(screen.getByText(t.auth.needsInternet)).toBeInTheDocument()
  })

  it('sessão expirada: avisa que os dados continuam no aparelho', () => {
    mount(value({ expired: true }))
    expect(screen.getByRole('status')).toHaveTextContent(t.auth.sessionExpired)
  })

  it('volta do Google sem convite: explica que o cadastro é só por convite e limpa a URL', () => {
    window.history.replaceState(null, '', '/?error=signup_requires_invite')
    mount(value())
    expect(screen.getByRole('alert')).toHaveTextContent(t.auth.notAllowed)
    expect(window.location.search).toBe('')
  })

  it('volta do Google com outro erro: mostra o erro genérico', () => {
    window.history.replaceState(null, '', '/?error=access_denied')
    mount(value())
    expect(screen.getByRole('alert')).toHaveTextContent(t.auth.signInError)
    expect(window.location.search).toBe('')
  })

  it('falha ao entrar mostra erro acessível', async () => {
    mount(value({ signIn: vi.fn(async () => Promise.reject(new Error('x'))) }))
    await userEvent.click(screen.getByRole('button', { name: t.auth.signInGoogle }))
    expect(await screen.findByRole('alert')).toHaveTextContent(t.auth.signInError)
  })
})
