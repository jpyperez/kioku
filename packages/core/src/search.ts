/** Minúsculas, sem diacríticos, espaços internos colapsados e aparado. */
export function foldText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Cada termo da consulta (separados por espaço) precisa ser substring de algum item de `haystack`.
 * Consulta vazia casa sempre. Texto literal: sem regex.
 */
export function matchesQuery(haystack: string[], query: string): boolean {
  const terms = foldText(query).split(' ').filter(Boolean)
  if (terms.length === 0) return true
  const folded = haystack.map(foldText)
  return terms.every((term) => folded.some((h) => h.includes(term)))
}
