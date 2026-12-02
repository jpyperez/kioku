import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '../../strings/pt-BR'
import {
  disablePush,
  enablePush,
  hasLocalSubscription,
  type PushEnv,
  PushError,
  pushSupport,
} from './push-client'

const baseEnv: PushEnv = {
  serviceWorker: true,
  pushManager: true,
  notification: true,
  permission: 'default',
  ios: false,
  standalone: false,
}

describe('pushSupport', () => {
  it('unsupported sem serviceWorker, PushManager ou Notification', () => {
    expect(pushSupport({ ...baseEnv, serviceWorker: false })).toBe('unsupported')
    expect(pushSupport({ ...baseEnv, pushManager: false })).toBe('unsupported')
    expect(pushSupport({ ...baseEnv, notification: false })).toBe('unsupported')
  })

  it('needs-install em iOS fora do modo standalone', () => {
    expect(pushSupport({ ...baseEnv, ios: true, standalone: false })).toBe('needs-install')
    expect(pushSupport({ ...baseEnv, ios: true, standalone: true })).toBe('ready')
  })

  it('denied quando a permissão está negada', () => {
    expect(pushSupport({ ...baseEnv, permission: 'denied' })).toBe('denied')
  })

  it('ready no caso comum', () => {
    expect(pushSupport(baseEnv)).toBe('ready')
    expect(pushSupport({ ...baseEnv, permission: 'granted' })).toBe('ready')
  })
})

type Sub = { endpoint: string; toJSON(): unknown; unsubscribe: ReturnType<typeof vi.fn> }

function setup(opts: { permission?: NotificationPermission; existing?: Sub | null } = {}) {
  const requestPermission = vi.fn(async () => opts.permission ?? 'granted')
  vi.stubGlobal('Notification', { permission: 'default', requestPermission })
  const sub: Sub = {
    endpoint: 'https://push.example/abc',
    toJSON: () => ({ endpoint: 'https://push.example/abc', keys: { p256dh: 'P', auth: 'A' } }),
    unsubscribe: vi.fn(async () => true),
  }
  const subscribe = vi.fn(async (_o: unknown) => sub)
  const getSubscription = vi.fn(async () => opts.existing ?? null)
  vi.stubGlobal('navigator', {
    serviceWorker: { ready: Promise.resolve({ pushManager: { subscribe, getSubscription } }) },
  })
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/push/vapid-key' && init?.method === 'GET') {
      return new Response(JSON.stringify({ publicKey: 'AQID' }), { status: 200 })
    }
    return new Response('{}', { status: 200 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return { requestPermission, subscribe, getSubscription, fetchMock, sub }
}

beforeEach(() => vi.unstubAllGlobals())
afterEach(() => vi.unstubAllGlobals())

describe('enablePush', () => {
  it('pede permissão, busca a chave, assina e envia ao servidor', async () => {
    const m = setup()
    await enablePush()
    expect(m.requestPermission).toHaveBeenCalledTimes(1)
    const opts = m.subscribe.mock.calls[0]?.[0] as {
      userVisibleOnly: boolean
      applicationServerKey: Uint8Array
    }
    expect(opts.userVisibleOnly).toBe(true)
    expect(Array.from(opts.applicationServerKey)).toEqual([1, 2, 3])
    const calls = m.fetchMock.mock.calls
    expect(calls[0]?.[0]).toBe('/api/push/vapid-key')
    expect(calls[1]?.[0]).toBe('/api/push/subscribe')
    const init = calls[1]?.[1] as RequestInit
    expect(init.method).toBe('POST')
    expect(init.credentials).toBe('same-origin')
    expect(JSON.parse(init.body as string)).toEqual({
      endpoint: 'https://push.example/abc',
      keys: { p256dh: 'P', auth: 'A' },
    })
  })

  it('permissão negada lança em pt-BR e não chama a API', async () => {
    const m = setup({ permission: 'denied' })
    await expect(enablePush()).rejects.toThrow(t.settings.reminder.permissionDenied)
    expect(m.fetchMock).not.toHaveBeenCalled()
    expect(m.subscribe).not.toHaveBeenCalled()
  })

  it('sem sessão (401) lança a mensagem de sessão e não assina', async () => {
    const m = setup()
    m.fetchMock.mockResolvedValueOnce(new Response('{}', { status: 401 }))
    const err = await enablePush().catch((e) => e)
    expect(err).toBeInstanceOf(PushError)
    expect(err.message).toBe(t.settings.reminder.unauthorized)
    expect(m.subscribe).not.toHaveBeenCalled()
  })

  it('401 ao registrar a assinatura desfaz a assinatura local', async () => {
    const m = setup()
    m.fetchMock.mockImplementation(async (url: string) =>
      url === '/api/push/vapid-key'
        ? new Response(JSON.stringify({ publicKey: 'AQID' }), { status: 200 })
        : new Response('{}', { status: 401 }),
    )
    await expect(enablePush()).rejects.toThrow(t.settings.reminder.unauthorized)
    expect(m.sub.unsubscribe).toHaveBeenCalled()
  })

  it('falha de rede ou do servidor vira a mensagem genérica de ativação', async () => {
    const m = setup()
    m.fetchMock.mockRejectedValueOnce(new TypeError('offline'))
    await expect(enablePush()).rejects.toThrow(t.settings.reminder.failed)
    m.fetchMock.mockResolvedValueOnce(new Response('x', { status: 500 }))
    await expect(enablePush()).rejects.toThrow(t.settings.reminder.failed)
  })
})

describe('disablePush', () => {
  it('apaga no servidor e cancela a assinatura local', async () => {
    const existing = {
      endpoint: 'https://push.example/abc',
      toJSON: () => ({}),
      unsubscribe: vi.fn(async () => true),
    }
    const m = setup({ existing })
    await disablePush()
    const [url, init] = m.fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/push/subscribe')
    expect(init.method).toBe('DELETE')
    expect(JSON.parse(init.body as string)).toEqual({ endpoint: 'https://push.example/abc' })
    expect(existing.unsubscribe).toHaveBeenCalled()
  })

  it('tolera a falta de assinatura', async () => {
    const m = setup({ existing: null })
    await expect(disablePush()).resolves.toBeUndefined()
    expect(m.fetchMock).not.toHaveBeenCalled()
  })
})

function existingSub(key: number[]) {
  return {
    endpoint: 'https://push.example/old',
    options: { applicationServerKey: new Uint8Array(key).buffer },
    toJSON: () => ({ endpoint: 'https://push.example/old', keys: { p256dh: 'P0', auth: 'A0' } }),
    unsubscribe: vi.fn(async () => true),
  }
}

describe('assinatura existente', () => {
  it('reaproveita a assinatura com a mesma chave, sem assinar de novo', async () => {
    const existing = existingSub([1, 2, 3])
    const m = setup({ existing })
    await enablePush()
    expect(m.subscribe).not.toHaveBeenCalled()
    const init = m.fetchMock.mock.calls[1]?.[1] as RequestInit
    expect(JSON.parse(init.body as string).endpoint).toBe('https://push.example/old')
  })

  it('chave diferente: cancela a antiga e assina de novo', async () => {
    const existing = existingSub([9, 9, 9])
    const m = setup({ existing })
    await enablePush()
    expect(existing.unsubscribe).toHaveBeenCalled()
    expect(m.subscribe).toHaveBeenCalledTimes(1)
  })

  it('falha no POST não cancela uma assinatura que já existia', async () => {
    const existing = existingSub([1, 2, 3])
    const m = setup({ existing })
    m.fetchMock.mockImplementation(async (url: string) =>
      url === '/api/push/vapid-key'
        ? new Response(JSON.stringify({ publicKey: 'AQID' }), { status: 200 })
        : new Response('x', { status: 500 }),
    )
    await expect(enablePush()).rejects.toThrow(t.settings.reminder.failed)
    expect(existing.unsubscribe).not.toHaveBeenCalled()
  })
})

describe('service worker ausente', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  function hang() {
    const m = setup()
    vi.stubGlobal('navigator', { serviceWorker: { ready: new Promise(() => {}) } })
    return m
  }

  it('enablePush expira com mensagem em pt-BR', async () => {
    hang()
    const p = enablePush()
    const assertion = expect(p).rejects.toThrow(t.settings.reminder.noWorker)
    await vi.advanceTimersByTimeAsync(5001)
    await assertion
  })

  it('disablePush expira em silêncio e hasLocalSubscription dá false', async () => {
    const m = hang()
    const p = Promise.all([disablePush(), hasLocalSubscription()])
    await vi.advanceTimersByTimeAsync(5001)
    expect(await p).toEqual([undefined, false])
    expect(m.fetchMock).not.toHaveBeenCalled()
  })
})

describe('hasLocalSubscription', () => {
  it('reflete a existência da assinatura', async () => {
    setup({ existing: existingSub([1]) })
    expect(await hasLocalSubscription()).toBe(true)
    setup({ existing: null })
    expect(await hasLocalSubscription()).toBe(false)
  })
})
