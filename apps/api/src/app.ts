import { Hono } from 'hono'
import type { Db } from './db/client'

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
  api.route('/', protectedApi)

  return new Hono().route('/api', api)
}
