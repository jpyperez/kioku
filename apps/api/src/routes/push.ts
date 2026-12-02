import { createHash } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import { z } from 'zod'
import type { AuthUser } from '../app'
import type { Db } from '../db/client'
import { pushSubscriptions } from '../db/schema'
import type { PushConfig } from '../push/config'
import { requireJson } from '../require-json'

type UserEnv = { Variables: { user: AuthUser } }

const endpointSchema = z
  .string()
  .max(2048)
  .refine((v) => v.startsWith('https://'), 'endpoint deve ser https://')

const subscribeSchema = z.strictObject({
  endpoint: endpointSchema,
  keys: z.strictObject({ p256dh: z.string().min(1).max(256), auth: z.string().min(1).max(64) }),
})
const unsubscribeSchema = z.strictObject({ endpoint: endpointSchema })

const notConfigured = createMiddleware(async (c) => c.json({ error: 'push_not_configured' }, 503))

/** Id estável da assinatura: o sha256 hex do endpoint. */
export const subscriptionId = (endpoint: string): string =>
  createHash('sha256').update(endpoint).digest('hex')

/** Público: a chave VAPID pública que o navegador usa em `pushManager.subscribe`. */
export function pushPublicRoute(config: PushConfig | undefined): Hono {
  const app = new Hono()
  if (!config) app.get('/push/vapid-key', notConfigured)
  else app.get('/push/vapid-key', (c) => c.json({ publicKey: config.publicKey }))
  return app
}

/** Dentro do grupo protegido (a sessão já foi exigida). */
export function pushSubscribeRoutes(db: Db, enabled: boolean, now: () => number): Hono<UserEnv> {
  const app = new Hono<UserEnv>()
  if (!enabled) {
    app.on(['POST', 'DELETE'], '/push/subscribe', notConfigured)
    return app
  }

  app.post('/push/subscribe', requireJson, async (c) => {
    const parsed = subscribeSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid_request' }, 400)
    const { endpoint, keys } = parsed.data
    const row = {
      userId: c.get('user').id,
      p256dh: keys.p256dh,
      auth: keys.auth,
      // Reassinar (inclusive por outra conta) recomeça o ciclo de envio.
      lastSentStudyDay: null,
    }
    await db
      .insert(pushSubscriptions)
      .values({ id: subscriptionId(endpoint), endpoint, createdAt: now(), ...row })
      .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: row })
    return c.body(null, 204)
  })

  app.delete('/push/subscribe', requireJson, async (c) => {
    const parsed = unsubscribeSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid_request' }, 400)
    await db
      .delete(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.endpoint, parsed.data.endpoint),
          eq(pushSubscriptions.userId, c.get('user').id),
        ),
      )
    return c.body(null, 204)
  })
  return app
}
