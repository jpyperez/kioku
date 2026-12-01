import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { serve } from '@hono/node-server'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { type AuthPort, createApp } from './app'
import { createDb, type Db } from './db/client'
import * as schema from './db/schema'

// Servidor local. Sem DATABASE_URL usa PGlite em arquivo (apps/api/.dev-db).
// A autenticação real chega na Task 8; por ora o usuário de dev vem de `x-dev-user`.
async function openDb(): Promise<Db> {
  if (process.env.DATABASE_URL) return createDb(process.env.DATABASE_URL)
  const pg = drizzle({
    client: new PGlite(fileURLToPath(new URL('../.dev-db', import.meta.url))),
    schema,
  })
  await migrate(pg, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) })
  return pg
}

const auth: AuthPort = {
  async userFor(req) {
    const id = req.headers.get('x-dev-user')
    return id ? { id, role: 'admin' } : null
  },
}

const app = createApp({
  db: await openDb(),
  auth,
  env: { adminEmail: process.env.ADMIN_EMAIL ?? 'admin@example.test' },
})
serve({ fetch: app.fetch, port: 8787 }, (info) => {
  console.log(`api em http://localhost:${info.port}`)
})
