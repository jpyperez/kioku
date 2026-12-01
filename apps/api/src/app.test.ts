import { describe, expect, it } from 'vitest'
import { createTestApp } from '../test/harness'

describe('api', () => {
  it('GET /api/health responde 200 sem login', async () => {
    const { app } = await createTestApp()
    const res = await app.request('/api/health')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })

  it('GET /api/me sem cabeçalho responde 401', async () => {
    const { app } = await createTestApp()
    const res = await app.request('/api/me')
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'unauthorized' })
  })

  it('GET /api/me com usuário responde a conta e o papel', async () => {
    const { asUser } = await createTestApp()
    const res = await asUser('u1').fetch('/api/me')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ accountId: 'u1', role: 'user' })
  })
})
