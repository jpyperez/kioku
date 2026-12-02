import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('web-push', () => ({
  setVapidDetails: vi.fn(),
  sendNotification: vi.fn(),
}))

import { sendNotification } from 'web-push'
import { createWebPushSender } from './web-push-sender'

const cfg = { publicKey: 'pub', privateKey: 'priv', subject: 'mailto:a@b.co' }
const sub = { endpoint: 'https://push.test/x', p256dh: 'p', auth: 'a' }
const mocked = vi.mocked(sendNotification)
// Lança de forma síncrona: uma Promise rejeitada devolvida pelo spy do vitest vaza como rejeição não tratada.
const failing = (err: unknown) => () => {
  throw err
}

describe('createWebPushSender', () => {
  beforeEach(() => {
    mocked.mockReset()
  })

  it('envia com TTL e timeout e devolve ok', async () => {
    mocked.mockResolvedValue({} as never)
    await expect(createWebPushSender(cfg)(sub, 'x')).resolves.toBe('ok')
    expect(mocked).toHaveBeenCalledWith(
      { endpoint: sub.endpoint, keys: { p256dh: 'p', auth: 'a' } },
      'x',
      expect.objectContaining({ TTL: 3600, timeout: 10_000 }),
    )
  })

  it.each([404, 410])('statusCode %i vira gone', async (statusCode) => {
    mocked.mockImplementation(failing(Object.assign(new Error('x'), { statusCode })))
    const sender = createWebPushSender(cfg)
    const result = await sender(sub, 'x')
    expect(result).toBe('gone')
  })

  it('outros erros são relançados', async () => {
    const err = Object.assign(new Error('x'), { statusCode: 500 })
    mocked.mockImplementation(failing(err))
    await expect(createWebPushSender(cfg)(sub, 'x')).rejects.toBe(err)
    mocked.mockImplementation(failing(new Error('rede')))
    await expect(createWebPushSender(cfg)(sub, 'x')).rejects.toThrow('rede')
  })
})
