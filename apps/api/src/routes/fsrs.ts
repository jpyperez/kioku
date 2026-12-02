import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import type { AppDeps } from '../app'
import type { Db } from '../db/client'
import { runOptimizations } from '../fsrs/run-optimizations'
import { errorTag } from '../log'
import { bearerMatches } from './push'

const notConfigured = createMiddleware(async (c) => c.json({ error: 'fsrs_not_configured' }, 503))

/**
 * Agendador (Vercel Schedule) da otimização FSRS: fora do grupo protegido, autenticado só pelo
 * segredo em `Authorization: Bearer`. Sem segredo válido nada toca o banco.
 */
export function fsrsRunRoute(db: Db, fsrs: AppDeps['fsrs']): Hono {
  const app = new Hono()
  if (!fsrs) {
    app.on(['GET', 'POST'], '/fsrs/run', notConfigured)
    return app
  }
  app.on(['GET', 'POST'], '/fsrs/run', async (c) => {
    if (!bearerMatches(c.req.header('authorization'), fsrs.cronSecret)) {
      return c.json({ error: 'unauthorized' }, 401)
    }
    try {
      return c.json(await runOptimizations(db, (fsrs.now ?? Date.now)(), fsrs.optimize))
    } catch (err) {
      console.error('fsrs run failed', errorTag(err))
      return c.json({ error: 'server' }, 500)
    }
  })
  return app
}
