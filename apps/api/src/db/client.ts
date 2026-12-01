import { neonConfig, Pool } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-serverless'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import ws from 'ws'
import * as schema from './schema'

// Tipo comum aos drivers Neon (produção) e PGlite (testes e dev).
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>

export function createDb(url: string): Db {
  neonConfig.webSocketConstructor = ws
  return drizzle({ client: new Pool({ connectionString: url }), schema })
}
