import { Hono } from 'hono'
import type { Db } from './db/client'
import { applySync } from './sync/handler'
import { syncRequestSchema } from './sync/schemas'

export interface AuthUser {
  id: string
  role: 'admin' | 'user'
}

export interface AuthPort {
  userFor(req: Request): Promise<AuthUser | null>
}

export interface AppDeps {
  db: Db
  auth: AuthPort
  env: { adminEmail: string }
}

type Env = { Variables: { user: AuthUser } }

export function createApp(deps: AppDeps): Hono {
  const api = new Hono<Env>()

  api.get('/health', (c) => c.json({ ok: true }))

  const protectedApi = new Hono<Env>()
  protectedApi.use('*', async (c, next) => {
    const user = await deps.auth.userFor(c.req.raw)
    if (!user) return c.json({ error: 'unauthorized' }, 401)
    c.set('user', user)
    await next()
  })
  protectedApi.get('/me', (c) => {
    const user = c.get('user')
    return c.json({ accountId: user.id, role: user.role })
  })
  protectedApi.post('/sync', async (c) => {
    let body: unknown
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'invalid_request' }, 400)
    }
    const parsed = syncRequestSchema.safeParse(body)
    if (!parsed.success) return c.json({ error: 'invalid_request' }, 400)
    try {
      return c.json(await applySync(deps.db, c.get('user').id, parsed.data))
    } catch (err) {
      // Só nome e código: a mensagem do Drizzle traz os parâmetros (front/back) da consulta.
      console.error('sync failed', errorTag(err))
      return c.json({ error: 'server' }, 500)
    }
  })
  api.route('/', protectedApi)

  return new Hono().route('/api', api)
}

function errorTag(err: unknown): string {
  if (!(err instanceof Error)) return 'unknown'
  const code = (err.cause as { code?: unknown } | undefined)?.code
  return typeof code === 'string' ? `${err.name} ${code}` : err.name
}
