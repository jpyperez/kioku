import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { Db } from './db/client'
import { inviteAcceptRoute, inviteAdminRoutes } from './routes/invites'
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
  /** Better Auth (`auth.handler`); sem ele `/api/auth/*` não é montado (harness). */
  authHandler?: (req: Request) => Promise<Response>
  env: { adminEmail: string; baseUrl: string }
}

type Env = { Variables: { user: AuthUser } }

export const MAX_BODY_BYTES = 4 * 1024 * 1024

export function createApp(deps: AppDeps): Hono {
  const api = new Hono<Env>()

  // Abaixo do limite de corpo da Vercel (~4,5 MB), para responder 413 em JSON e não um erro da borda.
  api.use(
    '*',
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => c.json({ error: 'payload_too_large' }, 413),
    }),
  )

  api.get('/health', (c) => c.json({ ok: true }))

  // Rotas públicas precisam vir antes do grupo protegido: o middleware dele é `use('*')` em '/'.
  const authHandler = deps.authHandler
  if (authHandler) api.on(['GET', 'POST'], '/auth/*', (c) => authHandler(c.req.raw))
  api.route('/', inviteAcceptRoute(deps.db))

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
  protectedApi.route('/', inviteAdminRoutes(deps.db, deps.env.baseUrl))
  api.route('/', protectedApi)

  return new Hono().route('/api', api)
}

function errorTag(err: unknown): string {
  if (!(err instanceof Error)) return 'unknown'
  const code = (err.cause as { code?: unknown } | undefined)?.code
  return typeof code === 'string' ? `${err.name} ${code}` : err.name
}
