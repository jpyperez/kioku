import type { SyncRequest, SyncResponse } from '@kioku/core'
import { type Ctx, KiokuDb, type SyncTransport, syncOnce } from '@kioku/data'
import type { Hono } from 'hono'

let counter = 0
const opened: KiokuDb[] = []

/** Fecha os bancos IndexedDB dos aparelhos criados (chamar em `afterEach`). */
export function closeDevices(): void {
  for (const db of opened.splice(0)) db.close()
}

export const BASE_TIME = Date.UTC(2026, 0, 5, 12, 0, 0)

export type Device = {
  ctx: Ctx
  sync(): Promise<void>
  transport: SyncTransport
  /** Relógio próprio do aparelho. */
  clock: { advance(ms: number): void; set(t: number): void }
}

/** Um aparelho: banco IndexedDB próprio, relógio controlável e transporte direto ao `app`. */
export async function createDevice(app: Hono, userId: string, name: string): Promise<Device> {
  counter += 1
  let t = BASE_TIME
  const ctx: Ctx = { db: new KiokuDb(`kioku-${name}-${counter}`), now: () => t }
  await ctx.db.open()
  opened.push(ctx.db)

  const call = (path: string, init?: RequestInit) =>
    Promise.resolve(
      app.request(path, {
        ...init,
        headers: { 'content-type': 'application/json', 'x-test-user': userId },
      }),
    )

  const transport: SyncTransport = {
    async me() {
      const res = await call('/api/me')
      if (!res.ok) throw new Error(`me: ${res.status}`)
      return (await res.json()) as { accountId: string }
    },
    async sync(req: SyncRequest) {
      const res = await call('/api/sync', { method: 'POST', body: JSON.stringify(req) })
      if (!res.ok) throw new Error(`sync: ${res.status}`)
      return (await res.json()) as SyncResponse
    },
  }

  return {
    ctx,
    transport,
    clock: {
      advance(ms) {
        t += ms
      },
      set(v) {
        t = v
      },
    },
    async sync() {
      await syncOnce(ctx, transport)
    },
  }
}
