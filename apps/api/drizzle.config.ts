import { defineConfig } from 'drizzle-kit'

// Migrações usam a conexão direta (sem `-pooler`) quando existe; o pooler do Neon é para a API.
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  ...(url ? { dbCredentials: { url } } : {}),
})
