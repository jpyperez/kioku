import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { createTestApp } from '../../test/harness'
import { pushSubscriptions } from '../db/schema'
import type { PushConfig } from '../push/config'

const config: PushConfig = {
  publicKey: 'chave-publica',
  privateKey: 'chave-privada',
  subject: 'mailto:admin@example.test',
  cronSecret: 'segredo-cron',
}
const push = { config, send: async () => 'ok' as const }

const sub = (endpoint = 'https://push.example.test/abc') => ({
  endpoint,
  keys: { p256dh: 'p256dh-valor', auth: 'auth-valor' },
})
const json = (method: string, body: unknown) => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

describe('rotas de push', () => {
  it('vapid-key devolve a chave pública sem login', async () => {
    const { app } = await createTestApp({ push })
    const res = await app.request('/api/push/vapid-key')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ publicKey: 'chave-publica' })
  })

  it('subscribe sem login → 401', async () => {
    const { app } = await createTestApp({ push })
    const res = await app.request('/api/push/subscribe', json('POST', sub()))
    expect(res.status).toBe(401)
  })

  it('subscribe grava e é idempotente por endpoint (duas chamadas, uma linha)', async () => {
    const { db, asUser } = await createTestApp({ push })
    const u = asUser('u1')
    expect((await u.fetch('/api/push/subscribe', json('POST', sub()))).status).toBe(204)
    expect((await u.fetch('/api/push/subscribe', json('POST', sub()))).status).toBe(204)
    const rows = await db.select().from(pushSubscriptions)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      userId: 'u1',
      endpoint: 'https://push.example.test/abc',
      p256dh: 'p256dh-valor',
      auth: 'auth-valor',
      lastSentStudyDay: null,
    })
  })

  it('subscribe rejeita endpoint http:// → 400', async () => {
    const { asUser } = await createTestApp({ push })
    const res = await asUser('u1').fetch(
      '/api/push/subscribe',
      json('POST', sub('http://push.example.test/abc')),
    )
    expect(res.status).toBe(400)
  })

  it('subscribe do mesmo endpoint por outro usuário reatribui a linha', async () => {
    const { db, asUser } = await createTestApp({ push })
    await asUser('u1').fetch('/api/push/subscribe', json('POST', sub()))
    await db.update(pushSubscriptions).set({ lastSentStudyDay: '2026-12-01' })
    await asUser('u2').fetch('/api/push/subscribe', json('POST', sub()))
    const rows = await db.select().from(pushSubscriptions)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.userId).toBe('u2')
    expect(rows[0]?.lastSentStudyDay).toBeNull()
  })

  it('DELETE remove só do dono (outro usuário → 204 sem apagar)', async () => {
    const { db, asUser } = await createTestApp({ push })
    await asUser('u1').fetch('/api/push/subscribe', json('POST', sub()))
    const body = json('DELETE', { endpoint: sub().endpoint })
    expect((await asUser('u2').fetch('/api/push/subscribe', body)).status).toBe(204)
    expect(await db.select().from(pushSubscriptions)).toHaveLength(1)
    expect((await asUser('u1').fetch('/api/push/subscribe', body)).status).toBe(204)
    expect(
      await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, 'u1')),
    ).toHaveLength(0)
  })

  it('sem push configurado → 503', async () => {
    const { app, asUser } = await createTestApp()
    const pub = await app.request('/api/push/vapid-key')
    expect(pub.status).toBe(503)
    expect(await pub.json()).toEqual({ error: 'push_not_configured' })
    const u = asUser('u1')
    expect((await u.fetch('/api/push/subscribe', json('POST', sub()))).status).toBe(503)
    expect(
      (await u.fetch('/api/push/subscribe', json('DELETE', { endpoint: 'https://x.test/a' })))
        .status,
    ).toBe(503)
  })
})
