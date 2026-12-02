import { neonConfig, Pool } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-serverless'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import ws from 'ws'
import { errorTag } from '../log'
import * as schema from './schema'

// Tipo comum aos drivers Neon (produção) e PGlite (testes e dev).
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>

/**
 * Pool WebSocket do Neon. Uma conexão ociosa derrubada (scale-to-zero, timeout do pooler) emite
 * `'error'` no pool; sem ouvinte, o evento derrubaria o processo. O pool descarta a conexão e
 * abre outra na próxima consulta; o log leva só nome/código.
 */
export function createPool(url: string): Pool {
  neonConfig.webSocketConstructor = ws
  const pool = new Pool({ connectionString: url })
  pool.on('error', (err: Error) => {
    console.error('db pool', errorTag(err))
  })
  return pool
}

export function createDb(url: string): Db {
  return drizzle({ client: createPool(url), schema })
}
