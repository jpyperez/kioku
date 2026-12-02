import { describe, expect, it, vi } from 'vitest'
import { createTestApp } from '../../test/harness'
import type { OptimizeFn } from '../fsrs/optimizer'

const optimize: OptimizeFn = async () => {
  throw new Error('não deve ser chamado sem usuários elegíveis')
}
const fsrs = { cronSecret: 'segredo-cron', optimize }
const auth = (secret: string) => ({ headers: { authorization: `Bearer ${secret}` } })

describe('rota do cron da otimização FSRS', () => {
  it('sem configuração responde 503', async () => {
    const { app } = await createTestApp()
    const res = await app.request('/api/fsrs/run')
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'fsrs_not_configured' })
  })

  it('sem segredo, com segredo errado ou esquema errado responde 401', async () => {
    const { app } = await createTestApp({ fsrs })
    expect((await app.request('/api/fsrs/run')).status).toBe(401)
    expect((await app.request('/api/fsrs/run', auth('errado'))).status).toBe(401)
    expect(
      (await app.request('/api/fsrs/run', { headers: { authorization: 'Basic segredo-cron' } }))
        .status,
    ).toBe(401)
  })

  it('com o segredo certo devolve o resultado (GET e POST)', async () => {
    const { app } = await createTestApp({ fsrs })
    const res = await app.request('/api/fsrs/run', auth('segredo-cron'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ users: 0, applied: 0, skipped: 0, failed: 0 })
    const post = await app.request('/api/fsrs/run', { method: 'POST', ...auth('segredo-cron') })
    expect(post.status).toBe(200)
  })

  it('exceção inesperada vira 500 sem vazar a mensagem', async () => {
    const { app, db } = await createTestApp({ fsrs })
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(db, 'select').mockImplementation(() => {
      throw new Error('segredo-do-banco')
    })
    const res = await app.request('/api/fsrs/run', auth('segredo-cron'))
    spy.mockRestore()
    expect(res.status).toBe(500)
    expect(JSON.stringify(await res.json())).not.toContain('segredo-do-banco')
  })
})
