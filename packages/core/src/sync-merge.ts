import { canonicalStringify } from './canonical'

const isDeleted = (x: object): boolean =>
  'deletedAt' in x && (x as { deletedAt: number | null }).deletedAt != null

/** LWW por registro: devolve sempre um dos dois registros inteiros (comutativo, idempotente, associativo). */
export function mergeRecord<T extends { updatedAt: number }>(a: T, b: T): T {
  const aDel = isDeleted(a)
  const bDel = isDeleted(b)
  if (aDel !== bDel) return aDel ? a : b
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b
  return canonicalStringify(a) >= canonicalStringify(b) ? a : b
}

/** União por id; conflito no mesmo id fica com o maior `canonicalStringify`; ordenado por id. */
export function mergeAppendOnly<T extends { id: string }>(a: T[], b: T[]): T[] {
  const byId = new Map<string, T>()
  for (const item of [...a, ...b]) {
    const prev = byId.get(item.id)
    if (prev === undefined || canonicalStringify(item) > canonicalStringify(prev))
      byId.set(item.id, item)
  }
  return [...byId.values()].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
}
