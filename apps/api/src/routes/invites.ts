import { Hono } from 'hono'
import { setCookie } from 'hono/cookie'
import { createMiddleware } from 'hono/factory'
import { z } from 'zod'
import type { AuthUser } from '../app'
import { INVITE_COOKIE } from '../auth/auth'
import { createInvite, findUsableInvite, listInvites, revokeInvite } from '../auth/invites'
import type { Db } from '../db/client'
import { requireJson } from '../require-json'

type UserEnv = { Variables: { user: AuthUser } }

const acceptSchema = z.strictObject({ token: z.string().min(1).max(200) })

/** Público: valida o convite e guarda o token num cookie curto que atravessa o login do Google. */
export function inviteAcceptRoute(db: Db): Hono {
  const app = new Hono()
  app.post('/invites/accept', requireJson, async (c) => {
    const parsed = acceptSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success || !(await findUsableInvite(db, parsed.data.token))) {
      return c.json({ error: 'invalid_invite' }, 400)
    }
    setCookie(c, INVITE_COOKIE, parsed.data.token, {
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
      path: '/',
      maxAge: 900,
    })
    return c.json({ ok: true })
  })
  return app
}

/** Só admin; montado dentro do grupo protegido (que já garante a sessão). */
export function inviteAdminRoutes(db: Db, baseUrl: string): Hono<UserEnv> {
  const app = new Hono<UserEnv>()
  app.use('/invites', adminOnly)
  app.use('/invites/*', adminOnly)

  app.get('/invites', async (c) => c.json({ invites: await listInvites(db) }))

  app.post('/invites', async (c) => {
    const { id, token, expiresAt } = await createInvite(db, c.get('user').id)
    // Única vez em que o token sai do servidor.
    return c.json({ id, link: `${baseUrl}/convite/${token}`, expiresAt })
  })

  app.delete('/invites/:id', async (c) => {
    if (!(await revokeInvite(db, c.req.param('id')))) return c.json({ error: 'not_found' }, 404)
    return c.json({ ok: true })
  })
  return app
}

const adminOnly = createMiddleware<UserEnv>(async (c, next) => {
  if (c.get('user').role !== 'admin') return c.json({ error: 'forbidden' }, 403)
  await next()
})
