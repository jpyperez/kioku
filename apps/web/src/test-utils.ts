import { type Ctx, KiokuDb } from '@kioku/data'

let counter = 0

/** Ctx isolado (um IndexedDB falso por teste) com relógio controlável. */
export function makeTestCtx(
  startAt: number = Date.UTC(2026, 0, 5, 12, 0, 0),
): Ctx & { advance(ms: number): void; set(t: number): void } {
  let t = startAt
  counter += 1
  return {
    db: new KiokuDb(`web-test-${counter}`),
    now: () => t,
    advance(ms: number) {
      t += ms
    },
    set(v: number) {
      t = v
    },
  }
}
