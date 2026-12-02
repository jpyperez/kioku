import { getSettings, saveSettings } from '@kioku/data'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SessionContext } from '../../auth/session'
import { setCtxForTests } from '../../data/app-data'
import { t } from '../../strings/pt-BR'
import { signedInSession } from '../../test-render'
import { makeTestCtx } from '../../test-utils'

const push = vi.hoisted(() => ({
  pushSupport: vi.fn(() => 'ready'),
  enablePush: vi.fn(async () => {}),
  disablePush: vi.fn(async () => {}),
  hasLocalSubscription: vi.fn(async () => true),
}))

vi.mock('./push-client', async (orig) => ({
  ...(await orig<typeof import('./push-client')>()),
  ...push,
}))

import { ReminderSection } from './reminder-section'

const r = t.settings.reminder

function view(session = signedInSession) {
  const ctx = makeTestCtx()
  setCtxForTests(ctx)
  render(
    <SessionContext.Provider value={session}>
      <ReminderSection />
    </SessionContext.Provider>,
  )
  return ctx
}

async function enabledToggle() {
  const toggle = await screen.findByLabelText(r.toggle)
  await waitFor(() => expect(toggle).toBeEnabled())
  return toggle
}

beforeEach(() => {
  push.pushSupport.mockReturnValue('ready')
  push.enablePush.mockReset().mockResolvedValue(undefined)
  push.disablePush.mockReset().mockResolvedValue(undefined)
  push.hasLocalSubscription.mockReset().mockResolvedValue(true)
})
afterEach(() => vi.clearAllMocks())

describe('ReminderSection', () => {
  it('ligar grava reminderAt só depois do enablePush ok', async () => {
    const ctx = view()
    const toggle = await enabledToggle()
    let release = () => {}
    push.enablePush.mockImplementation(
      () =>
        new Promise<void>((res) => {
          release = res
        }),
    )
    await userEvent.setup().click(toggle)
    expect(push.enablePush).toHaveBeenCalledTimes(1)
    expect((await getSettings(ctx)).reminderAt).toBeNull()
    release()
    await waitFor(async () => expect((await getSettings(ctx)).reminderAt).toBe('20:00'))
    await waitFor(() => expect(toggle).toBeChecked())
  })

  it('falha em enablePush deixa o interruptor desligado e mostra o erro', async () => {
    const { PushError } = await import('./push-client')
    push.enablePush.mockRejectedValue(new PushError(r.permissionDenied))
    const ctx = view()
    const toggle = await enabledToggle()
    await userEvent.setup().click(toggle)
    expect(await screen.findByRole('alert')).toHaveTextContent(r.permissionDenied)
    expect(toggle).not.toBeChecked()
    expect((await getSettings(ctx)).reminderAt).toBeNull()
  })

  it('erro inesperado mostra a mensagem genérica', async () => {
    push.enablePush.mockRejectedValue(new Error('boom'))
    view()
    await userEvent.setup().click(await enabledToggle())
    expect(await screen.findByRole('alert')).toHaveTextContent(t.errors.generic)
  })

  it('desligar grava null e chama disablePush', async () => {
    const ctx = makeTestCtx()
    await saveSettings(ctx, { reminderAt: '07:30' })
    setCtxForTests(ctx)
    render(
      <SessionContext.Provider value={signedInSession}>
        <ReminderSection />
      </SessionContext.Provider>,
    )
    const toggle = await enabledToggle()
    await waitFor(() => expect(toggle).toBeChecked())
    await userEvent.setup().click(toggle)
    await waitFor(async () => expect((await getSettings(ctx)).reminderAt).toBeNull())
    expect(push.disablePush).toHaveBeenCalledTimes(1)
  })

  it('mudar horário com o interruptor ligado grava o novo valor', async () => {
    const ctx = makeTestCtx()
    await saveSettings(ctx, { reminderAt: '07:30' })
    setCtxForTests(ctx)
    render(
      <SessionContext.Provider value={signedInSession}>
        <ReminderSection />
      </SessionContext.Provider>,
    )
    const time = await screen.findByLabelText(r.time)
    await waitFor(() => expect(time).toHaveValue('07:30'))
    fireEvent.change(time, { target: { value: '09:15' } })
    await waitFor(async () => expect((await getSettings(ctx)).reminderAt).toBe('09:15'))
    expect(push.enablePush).not.toHaveBeenCalled()
  })

  it('mudar horário com o interruptor desligado não grava, mas vale ao ligar', async () => {
    const ctx = view()
    await enabledToggle()
    const time = screen.getByLabelText(r.time)
    fireEvent.change(time, { target: { value: '06:00' } })
    expect((await getSettings(ctx)).reminderAt).toBeNull()
    await userEvent.setup().click(screen.getByLabelText(r.toggle))
    await waitFor(async () => expect((await getSettings(ctx)).reminderAt).toBe('06:00'))
  })

  it('needs-install desabilita os controles e mostra a instrução', async () => {
    push.pushSupport.mockReturnValue('needs-install')
    view()
    expect(await screen.findByText(r.needsInstall)).toBeInTheDocument()
    expect(screen.getByLabelText(r.toggle)).toBeDisabled()
    expect(screen.getByLabelText(r.time)).toBeDisabled()
  })

  it('unsupported mostra o texto explicativo com controles desabilitados', async () => {
    push.pushSupport.mockReturnValue('unsupported')
    view()
    expect(await screen.findByText(r.unsupported)).toBeInTheDocument()
    expect(screen.getByLabelText(r.toggle)).toBeDisabled()
  })

  it('denied mostra como liberar nas configurações do aparelho', async () => {
    push.pushSupport.mockReturnValue('denied')
    view()
    expect(await screen.findByText(r.denied)).toBeInTheDocument()
    expect(screen.getByLabelText(r.toggle)).toBeDisabled()
  })

  it('sem conta o interruptor fica desabilitado com aviso e nada é pedido', async () => {
    view({ ...signedInSession, status: 'signed-out', user: null } as typeof signedInSession)
    expect(await screen.findByText(r.signedOut)).toBeInTheDocument()
    expect(screen.getByLabelText(r.toggle)).toBeDisabled()
    expect(push.enablePush).not.toHaveBeenCalled()
  })

  async function viewOn(session = signedInSession) {
    const ctx = makeTestCtx()
    await saveSettings(ctx, { reminderAt: '07:30' })
    setCtxForTests(ctx)
    render(
      <SessionContext.Provider value={session}>
        <ReminderSection />
      </SessionContext.Provider>,
    )
    return ctx
  }

  it.each([['unsupported'], ['denied'], ['needs-install']])(
    'com o lembrete ligado e suporte perdido (%s) ainda dá para desligar',
    async (state) => {
      push.pushSupport.mockReturnValue(state)
      const ctx = await viewOn()
      const toggle = await screen.findByLabelText(r.toggle)
      await waitFor(() => expect(toggle).toBeChecked())
      expect(toggle).toBeEnabled()
      await userEvent.setup().click(toggle)
      await waitFor(async () => expect((await getSettings(ctx)).reminderAt).toBeNull())
    },
  )

  it('ligado e sem sessão ainda dá para desligar', async () => {
    const ctx = await viewOn({
      ...signedInSession,
      status: 'signed-out',
      user: null,
    } as typeof signedInSession)
    const toggle = await screen.findByLabelText(r.toggle)
    await waitFor(() => expect(toggle).toBeChecked())
    expect(toggle).toBeEnabled()
    await userEvent.setup().click(toggle)
    await waitFor(async () => expect((await getSettings(ctx)).reminderAt).toBeNull())
  })

  it('ligado sem assinatura neste aparelho mostra o aviso e ativa sem mudar o horário', async () => {
    push.hasLocalSubscription.mockResolvedValue(false)
    const ctx = await viewOn()
    expect(await screen.findByText(r.notOnDevice)).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: r.activateHere }))
    expect(push.enablePush).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.queryByText(r.notOnDevice)).not.toBeInTheDocument())
    expect((await getSettings(ctx)).reminderAt).toBe('07:30')
  })

  it('com assinatura neste aparelho, ou desligado, não mostra o aviso', async () => {
    await viewOn()
    const toggle = await screen.findByLabelText(r.toggle)
    await waitFor(() => expect(toggle).toBeChecked())
    expect(screen.queryByText(r.notOnDevice)).not.toBeInTheDocument()
  })
})
