import { createMiddleware } from 'hono/factory'

/** POST com corpo JSON: sem `content-type: application/json` responde 415 antes de ler o corpo. */
export const requireJson = createMiddleware(async (c, next) => {
  const type = c.req.header('content-type')?.split(';')[0]?.trim().toLowerCase()
  if (type !== 'application/json') return c.json({ error: 'unsupported_media_type' }, 415)
  await next()
})
