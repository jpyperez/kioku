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

  it('sonda: sem segredo 401; com segredo roda a otimização sintética e devolve ok e o tempo', async () => {
    const calls: number[] = []
    const probeFsrs = {
      cronSecret: 'segredo-cron',
      optimize: (async (items) => {
        calls.push(items.length)
        return { params: Array.from({ length: 21 }, () => 1), lossBefore: 0.5, lossAfter: 0.4 }
      }) as OptimizeFn,
    }
    const { app } = await createTestApp({ fsrs: probeFsrs })
    expect((await app.request('/api/fsrs/probe')).status).toBe(401)
    const res = await app.request('/api/fsrs/probe', auth('segredo-cron'))
    expect(res.status).toBe(200)
    const body = (await res.json()) as { ok: boolean; ms: number; items: number }
    expect(body.ok).toBe(true)
    expect(body.items).toBeGreaterThan(1000)
    expect(typeof body.ms).toBe('number')
    expect(calls).toHaveLength(1)
  })

  it('sonda: falha do binding vira ok:false com 500, com mensagem e runtime', async () => {
    const bad = {
      cronSecret: 'segredo-cron',
      optimize: (async () => {
        throw new Error('caminho-secreto')
      }) as OptimizeFn,
    }
    const { app } = await createTestApp({ fsrs: bad })
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await app.request('/api/fsrs/probe', auth('segredo-cron'))
    spy.mockRestore()
    expect(res.status).toBe(500)
    const text = JSON.stringify(await res.json())
    expect(text).toContain('"ok":false')
    // A sonda é protegida por segredo e não toca em dados: devolve a mensagem para diagnóstico.
    expect(text).toContain('caminho-secreto')
    expect(JSON.parse(text)).toMatchObject({ node: process.version, platform: expect.any(String) })
  })
})
