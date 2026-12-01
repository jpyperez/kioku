import { canonicalStringify, mergeAppendOnly, mergeRecord, type Settings } from '@kioku/core'
import type { Table } from 'dexie'
import { LOCAL_USER_ID } from './ctx'

const same = (a: unknown, b: unknown) => canonicalStringify(a) === canonicalStringify(b)

/** Registros com LWW (`mergeRecord`): devolve só os que mudam em relação ao banco. */
export async function lwwChanges<T extends { id: string; updatedAt: number }>(
  table: Table<T, string>,
  incoming: T[],
): Promise<T[]> {
  // Duplicatas dentro do próprio lote são resolvidas pelo mesmo merge.
  const byId = new Map<string, T>()
  for (const r of incoming) {
    const prev = byId.get(r.id)
    byId.set(r.id, prev === undefined ? r : mergeRecord(prev, r))
  }
  const ids = [...byId.keys()]
  const existing = await table.bulkGet(ids)
  const out: T[] = []
  ids.forEach((key, i) => {
    const found = existing[i]
    const local = found === undefined ? undefined : found
    const r = byId.get(key) as T
    const merged = local === undefined ? r : mergeRecord(local, r)
    if (local === undefined || !same(local, merged)) out.push(merged)
  })
  return out
}

/** Registros append-only (`mergeAppendOnly`): devolve só os que mudam em relação ao banco. */
export async function appendOnlyChanges<T extends { id: string }>(
  table: Table<T, string>,
  incoming: T[],
): Promise<T[]> {
  const ids = [...new Set(incoming.map((r) => r.id))]
  const existing = (await table.bulkGet(ids)).filter((r): r is T => r !== undefined)
  const byIdLocal = new Map(existing.map((r) => [r.id, r]))
  return mergeAppendOnly(existing, incoming).filter((r) => {
    const local = byIdLocal.get(r.id)
    return local === undefined || !same(local, r)
  })
}

/** Configurações (uma linha, chave `LOCAL_USER_ID`) com LWW: devolve o resultado só se mudou. */
export async function settingsChange(
  table: Table<Settings, string>,
  incoming: Settings,
): Promise<Settings | null> {
  const local = await table.get(LOCAL_USER_ID)
  const merged = local === undefined ? incoming : mergeRecord(local, incoming)
  return local === undefined || !same(local, merged) ? merged : null
}
