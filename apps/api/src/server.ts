// Montagem de PRODUÇÃO da API (Vercel, runtime Node): Neon + Better Auth reais, variáveis validadas.
// É empacotado por `pnpm --filter @kioku/api build` em dist/server.mjs, que apps/api/vercel-entry.mjs reexporta.
// Nunca importar ./dev: ele tem autenticação falsa.
import { createApp } from './app'
import { authPortFor, createAuth } from './auth/auth'
import { createDb } from './db/client'
import { loadEnv } from './env'
import { bindingOptimize } from './fsrs/optimizer'
import { buildPushDeps } from './push/build-push-deps'

const env = loadEnv(process.env)
const db = createDb(env.DATABASE_URL)
const auth = createAuth({
  db,
  env: {
    secret: env.BETTER_AUTH_SECRET,
    baseUrl: env.BETTER_AUTH_URL,
    googleClientId: env.GOOGLE_CLIENT_ID,
    googleClientSecret: env.GOOGLE_CLIENT_SECRET,
    adminEmail: env.ADMIN_EMAIL,
  },
})

// Push é opcional: sem as quatro variáveis (VAPID_* e CRON_SECRET) as rotas respondem 503, e um
// valor malformado desliga o push (idem) em vez de derrubar a API na importação.
const push = buildPushDeps(process.env)

const app = createApp({
  db,
  auth: authPortFor(auth),
  authHandler: (req) => auth.handler(req),
  env: { adminEmail: env.ADMIN_EMAIL, baseUrl: env.BETTER_AUTH_URL },
  ...(push ? { push } : {}),
  // Sem CRON_SECRET a rota da otimização FSRS responde 503.
  ...(process.env.CRON_SECRET?.trim()
    ? { fsrs: { cronSecret: process.env.CRON_SECRET.trim(), optimize: bindingOptimize } }
    : {}),
})

// Formato da Vercel para Hono: o app como export default (objeto com `fetch`, assinatura Web).
export default app
