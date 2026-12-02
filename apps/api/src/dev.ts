import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { serve } from '@hono/node-server'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { type AuthPort, createApp } from './app'
import type { Db } from './db/client'
import * as schema from './db/schema'

// Servidor local SÓ de desenvolvimento: PGlite em arquivo (apps/api/.dev-db) e um usuário falso
// (admin) vindo de `x-dev-user`. Nunca importar em código de produção. Como a autenticação é
// falsa, ele se recusa a subir com DATABASE_URL para nunca expor um banco real.
if (process.env.DATABASE_URL) {
  console.error('dev.ts usa autenticação falsa: remova DATABASE_URL para subir o servidor local.')
  process.exit(1)
}

async function openDb(): Promise<Db> {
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
  env: { adminEmail: 'admin@example.test', baseUrl: 'http://localhost:5173' },
})
// Só na interface local: o usuário falso não pode ficar exposto na rede.
serve({ fetch: app.fetch, port: 8787, hostname: '127.0.0.1' }, (info) => {
  console.log(`api em http://localhost:${info.port}`)
})
