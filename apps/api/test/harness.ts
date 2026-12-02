import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import type { Hono } from 'hono'
import { type AppDeps, type AuthPort, createApp } from '../src/app'
import type { Db } from '../src/db/client'
import * as schema from '../src/db/schema'

export const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url))

export async function createTestApp(
  opts: {
    authHandler?: (req: Request) => Promise<Response>
    push?: AppDeps['push']
    fsrs?: AppDeps['fsrs']
  } = {},
): Promise<{
  app: Hono
  db: Db
  asUser(
    id: string,
    role?: 'admin' | 'user',
    profile?: { name?: string; email?: string },
  ): { id: string; fetch(path: string, init?: RequestInit): Promise<Response> }
}> {
  const pg = drizzle({ client: new PGlite(), schema })
  await migrate(pg, { migrationsFolder })
  const db: Db = pg

  const auth: AuthPort = {
    async userFor(req) {
      const id = req.headers.get('x-test-user')
      if (!id) return null
      const name = req.headers.get('x-test-name')
      const email = req.headers.get('x-test-email')
      return {
        id,
        role: req.headers.get('x-test-role') === 'admin' ? 'admin' : 'user',
        ...(name !== null ? { name } : {}),
        ...(email !== null ? { email } : {}),
      }
    },
  }
  const app = createApp({
    db,
    auth,
    ...(opts.authHandler ? { authHandler: opts.authHandler } : {}),
    ...(opts.push ? { push: opts.push } : {}),
    ...(opts.fsrs ? { fsrs: opts.fsrs } : {}),
    env: { adminEmail: 'admin@example.test', baseUrl: 'https://kioku.test' },
  })

  return {
    app,
    db,
    asUser(id, role = 'user', profile = {}) {
      return {
        id,
        fetch(path, init = {}) {
          const headers = new Headers(init.headers)
          headers.set('x-test-user', id)
          headers.set('x-test-role', role)
          if (profile.name !== undefined) headers.set('x-test-name', profile.name)
          if (profile.email !== undefined) headers.set('x-test-email', profile.email)
          return Promise.resolve(app.request(path, { ...init, headers }))
        },
      }
    },
  }
}
