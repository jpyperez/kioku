import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { Db } from './db/client'
import type { OptimizeFn } from './fsrs/optimizer'
import { errorTag } from './log'
import type { PushConfig } from './push/config'
import type { PushSender } from './push/types'
import { requireJson } from './require-json'
import { fsrsRunRoute } from './routes/fsrs'
import { inviteAcceptRoute, inviteAdminRoutes } from './routes/invites'
import { pushPublicRoute, pushRunRoute, pushSubscribeRoutes } from './routes/push'
import { applySync } from './sync/handler'
import { syncRequestSchema } from './sync/schemas'

export interface AuthUser {
  id: string
  role: 'admin' | 'user'
  name?: string
  email?: string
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
  /** Lembrete por Web Push; sem ele as rotas de push respondem 503. */
  push?: { config: PushConfig; send: PushSender; now?: () => number }
  /** Otimização automática dos pesos FSRS (cron semanal); sem ela a rota responde 503. */
  fsrs?: { cronSecret: string; optimize: OptimizeFn; now?: () => number }
}

type Env = { Variables: { user: AuthUser } }

export const MAX_BODY_BYTES = 4 * 1024 * 1024

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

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
  api.route('/', pushPublicRoute(deps.push?.config))
  api.route('/', pushRunRoute(deps.db, deps.push))
  api.route('/', fsrsRunRoute(deps.db, deps.fsrs))

  const protectedApi = new Hono<Env>()
  protectedApi.use('*', async (c, next) => {
    const user = await deps.auth.userFor(c.req.raw)
    if (!user) return c.json({ error: 'unauthorized' }, 401)
    c.set('user', user)
    await next()
  })
  protectedApi.get('/me', (c) => {
    const user = c.get('user')
    return c.json({
      accountId: user.id,
      role: user.role,
      ...(user.name !== undefined ? { name: user.name } : {}),
      ...(user.email !== undefined ? { email: user.email } : {}),
    })
  })
  protectedApi.post('/sync', requireJson, async (c) => {
    let body: unknown
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'invalid_request' }, 400)
    }
    // Conta antes da validação: um aparelho de outra conta nunca deve ver um 400 (que o faria
    // isolar registros) nem gravar nada.
    const claimed = isRecord(body) ? body.accountId : undefined
    if (typeof claimed === 'string' && claimed !== '' && claimed !== c.get('user').id) {
      return c.json({ error: 'account_mismatch' }, 409)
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
  protectedApi.route(
    '/',
    pushSubscribeRoutes(deps.db, deps.push !== undefined, deps.push?.now ?? Date.now),
  )
  protectedApi.route('/', inviteAdminRoutes(deps.db, deps.env.baseUrl))
  api.route('/', protectedApi)

  return new Hono().route('/api', api)
}
