import { describe, expect, it } from 'vitest'
import { createTestApp } from '../test/harness'
import { createInvite, findUsableInvite, revokeInvite } from './auth/invites'

describe('api', () => {
  it('GET /api/health responde 200 sem login', async () => {
    const { app } = await createTestApp()
    const res = await app.request('/api/health')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })

  it('corpo acima de 4 MB responde 413 antes de chegar à rota (limite da Vercel é ~4,5 MB)', async () => {
    const { app, asUser } = await createTestApp()
    const big = JSON.stringify({ x: 'a'.repeat(4 * 1024 * 1024) })
    const sync = await asUser('u1').fetch('/api/sync', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: big,
    })
    expect(sync.status).toBe(413)
    expect(await sync.json()).toEqual({ error: 'payload_too_large' })
    const accept = await app.request('/api/invites/accept', { method: 'POST', body: big })
    expect(accept.status).toBe(413)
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

  it('GET /api/me inclui nome e e-mail quando a sessão os traz', async () => {
    const { asUser } = await createTestApp()
    const res = await asUser('u1', 'admin', { name: 'Ana', email: 'ana@example.test' }).fetch(
      '/api/me',
    )
    expect(await res.json()).toEqual({
      accountId: 'u1',
      role: 'admin',
      name: 'Ana',
      email: 'ana@example.test',
    })
  })

  it('/api/auth/* e POST /api/invites/accept respondem sem sessão (antes do grupo protegido)', async () => {
    const seen: string[] = []
    const { app } = await createTestApp({
      authHandler: async (req) => {
        seen.push(`${req.method} ${new URL(req.url).pathname}`)
        return Response.json({ fromAuth: true })
      },
    })
    const get = await app.request('/api/auth/get-session')
    expect(get.status).toBe(200)
    expect(await get.json()).toEqual({ fromAuth: true })
    const post = await app.request('/api/auth/sign-in/social', { method: 'POST', body: '{}' })
    expect(post.status).toBe(200)
    expect(seen).toEqual(['GET /api/auth/get-session', 'POST /api/auth/sign-in/social'])

    const accept = await app.request('/api/invites/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: 'nao-existe' }),
    })
    expect(accept.status).toBe(400)
    expect(await accept.json()).toEqual({ error: 'invalid_invite' })
  })
})

describe('convites', () => {
  const json = (body: unknown): RequestInit => ({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

  it('rotas de admin respondem 403 para user', async () => {
    const { asUser } = await createTestApp()
    const u = asUser('u1', 'user')
    for (const [path, init] of [
      ['/api/invites', { method: 'GET' }],
      ['/api/invites', { method: 'POST' }],
      ['/api/invites/qualquer', { method: 'DELETE' }],
    ] as const) {
      const res = await u.fetch(path, init)
      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({ error: 'forbidden' })
    }
  })

  it('rotas de admin respondem 401 sem sessão', async () => {
    const { app } = await createTestApp()
    expect((await app.request('/api/invites')).status).toBe(401)
    expect((await app.request('/api/invites', { method: 'POST' })).status).toBe(401)
  })

  it('admin cria convite e recebe o link uma única vez', async () => {
    const { asUser, db } = await createTestApp()
    const admin = asUser('admin-1', 'admin')
    const res = await admin.fetch('/api/invites', { method: 'POST' })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { id: string; link: string; expiresAt: string }
    expect(body.link).toMatch(/^https:\/\/kioku\.test\/convite\/[A-Za-z0-9_-]{43}$/)
    const token = body.link.split('/').pop() ?? ''
    expect(await findUsableInvite(db, token)).toEqual({ id: body.id })
    expect(new Date(body.expiresAt).getTime()).toBeGreaterThan(Date.now() + 6.9 * 24 * 3600 * 1000)

    // A listagem nunca devolve o token nem o link.
    const list = await admin.fetch('/api/invites')
    expect(list.status).toBe(200)
    const text = await list.text()
    expect(text).not.toContain(token)
    expect(JSON.parse(text)).toEqual({
      invites: [
        {
          id: body.id,
          createdAt: expect.any(String),
          expiresAt: body.expiresAt,
          status: 'pendente',
          usedByEmail: null,
        },
      ],
    })
  })

  it('admin revoga convite; segunda revogação responde 404', async () => {
    const { asUser, db } = await createTestApp()
    const admin = asUser('admin-1', 'admin')
    const { id, token } = await createInvite(db, 'admin-1')
    const res = await admin.fetch(`/api/invites/${id}`, { method: 'DELETE' })
    expect(res.status).toBe(200)
    expect(await findUsableInvite(db, token)).toBeNull()
    expect((await admin.fetch(`/api/invites/${id}`, { method: 'DELETE' })).status).toBe(404)
  })

  it('POST /api/invites/accept com convite válido grava o cookie kioku_invite', async () => {
    const { app, db } = await createTestApp()
    const { token } = await createInvite(db, 'admin-1')
    const res = await app.request('/api/invites/accept', json({ token }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    const cookie = res.headers.get('set-cookie') ?? ''
    expect(cookie.split('; ').sort()).toEqual(
      [
        `kioku_invite=${token}`,
        'HttpOnly',
        'Secure',
        'SameSite=Lax',
        'Path=/',
        'Max-Age=900',
      ].sort(),
    )
    // Aceitar não consome o convite.
    expect(await findUsableInvite(db, token)).not.toBeNull()
  })

  it('POST /api/invites/accept recusa convite inválido ou corpo malformado', async () => {
    const { app, db } = await createTestApp()
    const { id, token } = await createInvite(db, 'admin-1')
    await revokeInvite(db, id)
    for (const init of [
      json({ token }),
      json({}),
      json({ token: 42 }),
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'nao-json' },
    ]) {
      const res = await app.request('/api/invites/accept', init)
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: 'invalid_invite' })
      expect(res.headers.get('set-cookie')).toBeNull()
    }
  })

  it('POST /api/invites/accept sem content-type application/json responde 415 sem cookie', async () => {
    const { app, db } = await createTestApp()
    const { token } = await createInvite(db, 'admin-1')
    for (const headers of [{}, { 'content-type': 'text/plain' }] as Record<string, string>[]) {
      const res = await app.request('/api/invites/accept', {
        method: 'POST',
        headers,
        body: JSON.stringify({ token }),
      })
      expect(res.status).toBe(415)
      expect(await res.json()).toEqual({ error: 'unsupported_media_type' })
      expect(res.headers.get('set-cookie')).toBeNull()
    }
  })
})
