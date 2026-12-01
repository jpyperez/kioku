import type { KiokuDb } from './db'

export const LOCAL_USER_ID = 'local'

export interface Ctx {
  db: KiokuDb
  now: () => number
}
