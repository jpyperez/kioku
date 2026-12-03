import { describe, expect, it, vi } from 'vitest'
import { focusOrOpen, pushNotification, renewSubscription } from './sw'

describe('pushNotification', () => {
  it('com payload válido usa título e corpo do servidor', () => {
    const { title, options } = pushNotification({
      title: 'Hora de revisar',
      body: '12 cartões',
      url: '/revisar',
    })
    expect(title).toBe('Hora de revisar')
    expect(options.body).toBe('12 cartões')
    expect(options.data).toEqual({ url: '/revisar' })
  })

  it('com payload inválido cai no texto padrão em pt-BR', () => {
    for (const bad of [undefined, null, 'x', 42, {}, { title: 3 }]) {
      const { title, options } = pushNotification(bad)
      expect(title).toBe('Kioku')
      expect(options.body).toBe('Hora de estudar — sua meta de hoje ainda está aberta.')
      expect(options.data).toEqual({ url: '/' })
    }
  })
})

describe('pushNotification: url do payload', () => {
  const origin = 'https://kioku.hyoou.dev'
  const urlOf = (url: string) => pushNotification({ url }, origin).options.data

  it('rejeita URL externa e javascript:, caindo em /', () => {
    expect(urlOf('https://evil.example/x')).toEqual({ url: '/' })
    expect(urlOf('//evil.example')).toEqual({ url: '/' })
    expect(urlOf('javascript:alert(1)')).toEqual({ url: '/' })
  })

  it('mantém caminho relativo e URL absoluta da mesma origem (como caminho)', () => {
    expect(urlOf('/revisar?x=1#a')).toEqual({ url: '/revisar?x=1#a' })
    expect(urlOf('https://kioku.hyoou.dev/revisar?x=1#a')).toEqual({ url: '/revisar?x=1#a' })
  })
})

describe('renewSubscription', () => {
  const key = new Uint8Array([1, 2, 3]).buffer
  const sub = (endpoint: string) => ({
    toJSON: () => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } }),
  })
  const pushManager = (next: ReturnType<typeof sub>) => ({ subscribe: vi.fn(async () => next) })

  it('assina de novo com a chave antiga e registra a nova assinatura', async () => {
    const pm = pushManager(sub('https://push.test/novo'))
    const fetchFn = vi.fn(async () => new Response(null, { status: 204 }))
    await renewSubscription(
      pm,
      { oldSubscription: { options: { applicationServerKey: key }, toJSON: () => ({}) } },
      fetchFn,
    )
    expect(pm.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: key })
    expect(fetchFn).toHaveBeenCalledWith(
      '/api/push/subscribe',
      expect.objectContaining({ method: 'POST', credentials: 'same-origin' }),
    )
    const body = JSON.parse(
      (fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1].body as string,
    )
    expect(body).toEqual({ endpoint: 'https://push.test/novo', keys: { p256dh: 'p', auth: 'a' } })
  })

  it('usa a assinatura nova que o navegador já entregou, sem assinar outra vez', async () => {
    const pm = pushManager(sub('https://push.test/outra'))
    const fetchFn = vi.fn(async () => new Response(null, { status: 204 }))
    await renewSubscription(pm, { newSubscription: sub('https://push.test/dada') }, fetchFn)
    expect(pm.subscribe).not.toHaveBeenCalled()
    expect(fetchFn).toHaveBeenCalledOnce()
  })

  it('sem a chave antiga não faz nada', async () => {
    const pm = pushManager(sub('https://push.test/x'))
    const fetchFn = vi.fn()
    await renewSubscription(pm, { oldSubscription: null }, fetchFn)
    expect(pm.subscribe).not.toHaveBeenCalled()
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('nunca lança: falha de rede ou de assinatura é engolida', async () => {
    const pm = { subscribe: vi.fn(async () => Promise.reject(new Error('x'))) }
    await expect(
      renewSubscription(
        pm,
        { oldSubscription: { options: { applicationServerKey: key }, toJSON: () => ({}) } },
        vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
      ),
    ).resolves.toBeUndefined()
    await expect(
      renewSubscription(
        pushManager(sub('https://push.test/y')),
        { newSubscription: sub('https://push.test/y') },
        vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
      ),
    ).resolves.toBeUndefined()
  })
})

describe('focusOrOpen', () => {
  it('foca a janela existente', async () => {
    const focus = vi.fn().mockResolvedValue(undefined)
    const openWindow = vi.fn()
    const clients = { matchAll: vi.fn().mockResolvedValue([{ focus }]), openWindow }
    await focusOrOpen(clients, '/')
    expect(focus).toHaveBeenCalled()
    expect(openWindow).not.toHaveBeenCalled()
  })

  it('abre / sem janelas', async () => {
    const openWindow = vi.fn().mockResolvedValue(null)
    const clients = { matchAll: vi.fn().mockResolvedValue([]), openWindow }
    await focusOrOpen(clients, '/')
    expect(openWindow).toHaveBeenCalledWith('/')
  })
})
