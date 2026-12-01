import type { Ctx } from './ctx'
import { KiokuDb } from './db'

let counter = 0

export function createTestCtx(
  startAt: number = Date.UTC(2026, 0, 5, 12, 0, 0),
): Ctx & { advance(ms: number): void; set(t: number): void } {
  let t = startAt
  counter += 1
  return {
    db: new KiokuDb(`kioku-test-${counter}`),
    now: () => t,
    advance(ms: number) {
      t += ms
    },
    set(v: number) {
      t = v
    },
  }
}
