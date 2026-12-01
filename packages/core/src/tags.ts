/** Etiqueta sem espaços: apara as pontas e troca qualquer sequência de espaços internos por '-'. */
export function normalizeTag(tag: string): string {
  return tag.trim().replace(/\s+/g, '-')
}

/** Normaliza, descarta vazias e remove duplicatas preservando a ordem. */
export function normalizeTags(tags: string[]): string[] {
  const out: string[] = []
  for (const t of tags) {
    const n = normalizeTag(t)
    if (n !== '' && !out.includes(n)) out.push(n)
  }
  return out
}
