import { randomUUID } from 'node:crypto'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { eq } from 'drizzle-orm'
import type { AuthPort } from '../app'
import type { Db } from '../db/client'
import * as schema from '../db/schema'
import { claimInvite, findUsableInvite, releaseInvite } from './invites'

export const INVITE_COOKIE = 'kioku_invite'

export interface AuthEnv {
  secret: string
  baseUrl: string
  googleClientId: string
  googleClientSecret: string
  adminEmail: string
}

/**
 * Better Auth com Google e o portão de convites (spec §5.1, §9).
 *
 * Criação de usuário (`databaseHooks.user.create.before`):
 * - e-mail igual a `adminEmail` (sem diferenciar caixa) → `admin`, sem convite;
 * - senão o cookie `kioku_invite` precisa trazer um convite usável, que é reservado
 *   atomicamente (`claimInvite`) para o id do usuário que vai ser criado → `user`;
 * - senão recusa com `signup_requires_invite`.
 * Se a gravação do usuário falhar depois da reserva, o hook `after` do endpoint devolve o convite.
 * Usuário já existente não passa por aqui, então entra sem convite.
 */
export function createAuth(deps: { db: Db; env: AuthEnv }) {
  const { db, env } = deps
  const adminEmail = env.adminEmail.trim().toLowerCase()
  // Reserva feita nesta requisição: { convite, id do usuário que seria criado }.
  const reservations = new WeakMap<Request, { inviteId: string; userId: string }>()

  return betterAuth({
    secret: env.secret,
    baseURL: env.baseUrl,
    database: drizzleAdapter(db, { provider: 'pg', schema }),
    socialProviders: {
      google: { clientId: env.googleClientId, clientSecret: env.googleClientSecret },
    },
    user: {
      additionalFields: {
        role: { type: 'string', required: true, defaultValue: 'user', input: false },
      },
    },
    advanced: { defaultCookieAttributes: { sameSite: 'lax' } },
    // O logger padrão imprime o erro inteiro do Drizzle ("Unable to create OAuth user"), que traz
    // os parâmetros da consulta (e-mail). Aqui só sai a mensagem fixa e nome/código dos erros.
    logger: { level: 'warn', log: safeAuthLog },
    databaseHooks: {
      user: {
        create: {
          before: async (newUser, ctx) => {
            // Só e-mail verificado pelo Google vira admin; sem verificação vale a regra do convite.
            if (
              adminEmail !== '' &&
              newUser.emailVerified === true &&
              newUser.email.toLowerCase() === adminEmail
            ) {
              return { data: { ...newUser, role: 'admin' } }
            }
            const token = ctx?.getCookie(INVITE_COOKIE)
            const invite = token ? await findUsableInvite(db, token) : null
            const userId = randomUUID()
            if (!invite || !(await claimInvite(db, invite.id, userId))) {
              throw new APIError('FORBIDDEN', {
                code: 'signup_requires_invite',
                message: 'Cadastro só com convite válido.',
              })
            }
            if (ctx?.request) reservations.set(ctx.request, { inviteId: invite.id, userId })
            return { data: { ...newUser, id: userId, role: 'user' } }
          },
        },
      },
    },
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        const reserved = ctx.request ? reservations.get(ctx.request) : undefined
        if (!reserved) return
        const [created] = await db
          .select({ id: schema.user.id })
          .from(schema.user)
          .where(eq(schema.user.id, reserved.userId))
        if (created) return
        try {
          await releaseInvite(db, reserved.inviteId, reserved.userId)
        } catch (err) {
          // Só nome/código: a mensagem do Drizzle traz os parâmetros da consulta.
          console.error('invite release failed', errorTag(err))
        }
      }),
    },
  })
}

export type Auth = ReturnType<typeof createAuth>

export function authPortFor(auth: Auth): AuthPort {
  return {
    async userFor(req) {
      const session = await auth.api.getSession({ headers: req.headers })
      if (!session) return null
      return { id: session.user.id, role: session.user.role === 'admin' ? 'admin' : 'user' }
    },
  }
}

/** Log do Better Auth sem dados: argumentos viram só nome/código (erros) ou o tipo (o resto). */
export function safeAuthLog(
  level: 'debug' | 'info' | 'warn' | 'error',
  message: string,
  ...args: unknown[]
): void {
  const tags = args.map((a) => (a instanceof Error ? errorTag(a) : `<${typeof a}>`))
  const line = ['[better-auth]', message, ...tags].join(' ')
  if (level === 'error') console.error(line)
  else if (level === 'warn') console.warn(line)
  else console.log(line)
}

function errorTag(err: unknown): string {
  if (!(err instanceof Error)) return 'unknown'
  const code = (err.cause as { code?: unknown } | undefined)?.code
  return typeof code === 'string' ? `${err.name} ${code}` : err.name
}
