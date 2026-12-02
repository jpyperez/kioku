import { eq, sql } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestApp } from '../../test/harness'
import { createApp } from '../app'
import type { Db } from '../db/client'
import { invites, user } from '../db/schema'
import { type Auth, authPortFor, createAuth } from './auth'
import { claimInvite, createInvite, findUsableInvite, revokeInvite } from './invites'

// Portão de cadastro com o Better Auth de verdade (PGlite). O Google é simulado só na borda:
// o endpoint de token (fetch) devolve um id_token com o perfil escolhido pelo `code`.
const BASE = 'http://localhost:3000'
const ENV = {
  secret: 'segredo-so-de-teste-0123456789abcdef',
  baseUrl: BASE,
  googleClientId: 'client-de-teste',
  googleClientSecret: 'secret-de-teste',
  adminEmail: 'Admin@Example.test',
}

interface Profile {
  sub: string
  email: string
  name: string
  emailVerified: boolean
}
const profiles = new Map<string, Profile>()

function fakeIdToken({ emailVerified, ...p }: Profile): string {
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const claims = { ...p, email_verified: emailVerified, iss: 'https://accounts.google.com' }
  return `${part({ alg: 'none', typ: 'JWT' })}.${part(claims)}.sig`
}

beforeEach(() => {
  profiles.clear()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    if (!url.startsWith('https://oauth2.googleapis.com/token')) {
      throw new Error(`fetch inesperado: ${url}`)
    }
    const body =
      init?.body instanceof URLSearchParams ? init.body : new URLSearchParams(String(init?.body))
    const profile = profiles.get(body.get('code') ?? '')
    if (!profile) return Response.json({ error: 'invalid_grant' }, { status: 400 })
    return Response.json({
      access_token: 'access-de-teste',
      token_type: 'Bearer',
      expires_in: 3600,
      scope: 'openid email profile',
      id_token: fakeIdToken(profile),
    })
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

async function setup() {
  const { db } = await createTestApp()
  const auth = createAuth({ db, env: ENV })
  return { db, auth }
}

/** Tudo o que um argumento de log revelaria impresso: mensagem, causa e stack incluídas. */
function describeArg(arg: unknown): string {
  if (arg instanceof Error) {
    return `${arg.name} ${arg.message} ${arg.stack ?? ''} ${describeArg(arg.cause)}`
  }
  if (typeof arg === 'object' && arg !== null) {
    try {
      return JSON.stringify(arg)
    } catch {
      return String(arg)
    }
  }
  return String(arg)
}

function cookiePairs(setCookies: string[]): string[] {
  return setCookies.map((c) => c.split(';')[0] ?? '').filter((c) => !c.endsWith('='))
}

/** Login completo: início (state) → volta do Google em /callback, com ou sem o cookie do convite. */
async function googleLogin(auth: Auth, code: string, invite?: string) {
  const start = await auth.handler(
    new Request(`${BASE}/api/auth/sign-in/social`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: BASE },
      body: JSON.stringify({ provider: 'google', callbackURL: '/', errorCallbackURL: '/entrar' }),
    }),
  )
  expect(start.status).toBe(200)
  const { url } = (await start.json()) as { url: string }
  const state = new URL(url).searchParams.get('state') ?? ''
  const cookies = cookiePairs(start.headers.getSetCookie())
  if (invite !== undefined) cookies.push(`kioku_invite=${invite}`)
  const res = await auth.handler(
    new Request(`${BASE}/api/auth/callback/google?code=${code}&state=${state}`, {
      headers: { cookie: cookies.join('; ') },
    }),
  )
  const location = new URL(res.headers.get('location') ?? '', BASE)
  return {
    status: res.status,
    location,
    error: location.searchParams.get('error'),
    cookies: cookiePairs(res.headers.getSetCookie()),
  }
}

function google(code: string, email: string, emailVerified = true): string {
  profiles.set(code, {
    sub: `sub-${code}`,
    email,
    name: email.split('@')[0] ?? email,
    emailVerified,
  })
  return code
}

const users = (db: Db) => db.select().from(user)

describe('portão de cadastro (Better Auth + Google)', () => {
  it('spike: sem o cookie do convite o cadastro é recusado', async () => {
    const { db, auth } = await setup()
    const r = await googleLogin(auth, google('c1', 'bia@example.test'))
    expect(r.status).toBe(302)
    expect(r.location.pathname).toBe('/entrar')
    expect(r.error).toBe('signup_requires_invite')
    expect(r.cookies.some((c) => c.includes('session_token'))).toBe(false)
    expect(await users(db)).toEqual([])
  })

  it('spike: o hook enxerga o cookie kioku_invite e cria o usuário com papel user', async () => {
    const { db, auth } = await setup()
    const { id, token } = await createInvite(db, 'admin-1')
    const r = await googleLogin(auth, google('c1', 'bia@example.test'), token)
    expect(r.status).toBe(302)
    expect(r.error).toBeNull()
    expect(r.location.href).toBe(`${BASE}/`)
    expect(r.cookies.some((c) => c.includes('session_token'))).toBe(true)

    const created = await users(db)
    expect(created).toHaveLength(1)
    expect(created[0]?.email).toBe('bia@example.test')
    expect(created[0]?.role).toBe('user')
    const [inv] = await db.select().from(invites).where(eq(invites.id, id))
    expect(inv?.usedBy).toBe(created[0]?.id)
    expect(inv?.usedAt).toBeInstanceOf(Date)
    expect(await findUsableInvite(db, token)).toBeNull()
  })

  it.each([
    ['desconhecido', async (_db: Db) => 'token-que-nao-existe'],
    [
      'revogado',
      async (db: Db) => {
        const inv = await createInvite(db, 'admin-1')
        await revokeInvite(db, inv.id)
        return inv.token
      },
    ],
    [
      'expirado',
      async (db: Db) =>
        (await createInvite(db, 'admin-1', new Date(Date.now() - 8 * 24 * 3600 * 1000))).token,
    ],
    [
      'já usado',
      async (db: Db) => {
        const inv = await createInvite(db, 'admin-1')
        await claimInvite(db, inv.id, 'outro')
        return inv.token
      },
    ],
  ])('convite %s no cookie é recusado', async (_name, makeToken) => {
    const { db, auth } = await setup()
    const token = await makeToken(db)
    const r = await googleLogin(auth, google('c1', 'bia@example.test'), token)
    expect(r.error).toBe('signup_requires_invite')
    expect(await users(db)).toEqual([])
  })

  it('ADMIN_EMAIL (outra caixa) entra como admin sem convite', async () => {
    const { db, auth } = await setup()
    const r = await googleLogin(auth, google('c1', 'admin@EXAMPLE.test'))
    expect(r.error).toBeNull()
    const created = await users(db)
    expect(created).toHaveLength(1)
    expect(created[0]?.role).toBe('admin')

    const port = authPortFor(auth)
    const me = await port.userFor(
      new Request(`${BASE}/api/me`, { headers: { cookie: r.cookies.join('; ') } }),
    )
    expect(me).toEqual({
      id: created[0]?.id,
      role: 'admin',
      name: created[0]?.name,
      email: created[0]?.email,
    })
    expect(await port.userFor(new Request(`${BASE}/api/me`))).toBeNull()
  })

  it('ADMIN_EMAIL com e-mail não verificado e sem convite é recusado', async () => {
    const { db, auth } = await setup()
    const r = await googleLogin(auth, google('c1', 'admin@example.test', false))
    expect(r.error).toBe('signup_requires_invite')
    expect(await users(db)).toEqual([])
  })

  it('ADMIN_EMAIL com e-mail não verificado e convite válido vira user, não admin', async () => {
    const { db, auth } = await setup()
    const { id, token } = await createInvite(db, 'admin-1')
    const r = await googleLogin(auth, google('c1', 'admin@example.test', false), token)
    expect(r.error).toBeNull()
    const created = await users(db)
    expect(created).toHaveLength(1)
    expect(created[0]?.role).toBe('user')
    const [inv] = await db.select().from(invites).where(eq(invites.id, id))
    expect(inv?.usedBy).toBe(created[0]?.id)
  })

  it('usuário já existente entra de novo sem convite', async () => {
    const { db, auth } = await setup()
    const { token } = await createInvite(db, 'admin-1')
    expect((await googleLogin(auth, google('c1', 'bia@example.test'), token)).error).toBeNull()
    const again = await googleLogin(auth, google('c2', 'bia@example.test'))
    expect(again.error).toBeNull()
    expect(again.cookies.some((c) => c.includes('session_token'))).toBe(true)
    expect(await users(db)).toHaveLength(1)
  })

  it('mesmo convite em dois cadastros simultâneos (e-mails diferentes): só um é criado', async () => {
    const { db, auth } = await setup()
    const { id, token } = await createInvite(db, 'admin-1')
    const results = await Promise.all([
      googleLogin(auth, google('c1', 'bia@example.test'), token),
      googleLogin(auth, google('c2', 'caio@example.test'), token),
    ])
    expect(results.map((r) => r.error).sort()).toEqual([null, 'signup_requires_invite'])
    const created = await users(db)
    expect(created).toHaveLength(1)
    const [inv] = await db.select().from(invites).where(eq(invites.id, id))
    expect(inv?.usedBy).toBe(created[0]?.id)
  })

  it('erro do provedor no meio do login não consome o convite', async () => {
    const { db, auth } = await setup()
    const { id, token } = await createInvite(db, 'admin-1')
    // `code` sem perfil: o endpoint de token do Google responde invalid_grant.
    const r = await googleLogin(auth, 'code-invalido', token)
    expect(r.error).not.toBeNull()
    expect(await users(db)).toEqual([])
    expect(await findUsableInvite(db, token)).toEqual({ id })
    // E o convite continua servindo depois.
    expect((await googleLogin(auth, google('c1', 'bia@example.test'), token)).error).toBeNull()
  })

  it('falha ao gravar o usuário depois de reservar o convite devolve o convite', async () => {
    const { db, auth } = await setup()
    const { id, token } = await createInvite(db, 'admin-1')
    await db.execute(sql`
      create function recusa_usuario() returns trigger language plpgsql as $$
      begin raise exception 'falha simulada'; end $$
    `)
    await db.execute(sql`
      create trigger recusa_usuario before insert on "user"
        for each row when (new.email = 'bia@example.test') execute function recusa_usuario();
    `)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const r = await googleLogin(auth, google('c1', 'bia@example.test'), token)
    expect(r.error).not.toBeNull()
    expect(await users(db)).toEqual([])
    expect(await findUsableInvite(db, token)).toEqual({ id })
  })

  it('o logger do Better Auth não imprime o e-mail quando gravar o usuário falha', async () => {
    const { db, auth } = await setup()
    const { token } = await createInvite(db, 'admin-1')
    await db.execute(sql`
      create function recusa_log() returns trigger language plpgsql as $$
      begin raise exception 'falha simulada' using errcode = 'P0001'; end $$
    `)
    await db.execute(sql`
      create trigger recusa_log before insert on "user" for each row execute function recusa_log()
    `)
    const spies = (['error', 'warn', 'log', 'info', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    )
    const r = await googleLogin(auth, google('c1', 'bia@example.test'), token)
    expect(r.error).not.toBeNull()
    const printed = spies.flatMap((s) => s.mock.calls.flat().map(describeArg)).join('\n')
    expect(printed).toContain('Unable to create OAuth user')
    expect(printed).not.toContain('bia@example.test')
    expect(printed).not.toContain('falha simulada')
  })

  it('falha ao devolver o convite é registrada só com nome/código', async () => {
    const { db, auth } = await setup()
    const { token } = await createInvite(db, 'admin-1')
    await db.execute(sql`
      create function recusa() returns trigger language plpgsql as $$
      begin raise exception 'falha simulada' using errcode = 'P0001'; end $$
    `)
    await db.execute(sql`
      create trigger recusa_usuario before insert on "user"
        for each row execute function recusa()
    `)
    await db.execute(sql`
      create trigger recusa_devolucao before update on invites
        for each row when (new.used_by is null) execute function recusa()
    `)
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const r = await googleLogin(auth, google('c1', 'bia@example.test'), token)
    expect(r.status).toBe(302)
    expect(r.error).not.toBeNull()
    const logged = errors.mock.calls.filter((c) => c[0] === 'invite release failed')
    expect(logged).toHaveLength(1)
    expect(logged[0]).toEqual(['invite release failed', 'Error P0001'])
  })

  it('createApp com o Better Auth real: /api/auth/* responde e GET /api/me devolve o papel', async () => {
    const { db, auth } = await setup()
    const app = createApp({
      db,
      auth: authPortFor(auth),
      authHandler: (req) => auth.handler(req),
      env: { adminEmail: ENV.adminEmail, baseUrl: BASE },
    })
    const ok = await app.request(`${BASE}/api/auth/ok`)
    expect(ok.status).toBe(200)

    const { token } = await createInvite(db, 'admin-1')
    const r = await googleLogin(auth, google('c1', 'bia@example.test'), token)
    const me = await app.request(`${BASE}/api/me`, { headers: { cookie: r.cookies.join('; ') } })
    expect(me.status).toBe(200)
    const [created] = await users(db)
    expect(await me.json()).toEqual({
      accountId: created?.id,
      role: 'user',
      name: created?.name,
      email: created?.email,
    })
  })
})
