import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import type { AppDeps } from '../app'
import type { Db } from '../db/client'
import { syntheticItems } from '../fsrs/probe-items'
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
    app.on(['GET', 'POST'], '/fsrs/probe', notConfigured)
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
  // Sonda: prova que o binding nativo carrega e otimiza dentro da função (sem tocar no banco).
  app.on(['GET', 'POST'], '/fsrs/probe', async (c) => {
    if (!bearerMatches(c.req.header('authorization'), fsrs.cronSecret)) {
      return c.json({ error: 'unauthorized' }, 401)
    }
    const items = syntheticItems()
    const t0 = Date.now()
    try {
      const res = await fsrs.optimize(items, null)
      return c.json({
        ok: true,
        items: items.length,
        ms: Date.now() - t0,
        lossBefore: res.lossBefore,
        lossAfter: res.lossAfter,
      })
    } catch (err) {
      console.error('fsrs probe failed', errorTag(err))
      return c.json(
        {
          ok: false,
          error: errorTag(err),
          message: err instanceof Error ? err.message.slice(0, 500) : String(err).slice(0, 500),
          node: process.version,
          platform: `${process.platform}-${process.arch}`,
          ms: Date.now() - t0,
        },
        500,
      )
    }
  })
  return app
}
