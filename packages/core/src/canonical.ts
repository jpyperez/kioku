/**
 * `JSON.stringify` com as chaves de objetos em ordem alfabética (recursivo); arrays mantêm a ordem.
 *
 * Só aceita dados JSON simples (objetos literais, arrays, strings, números, booleanos, `null`).
 * `undefined`, funções, `Date`, `Map`/`Set` e `toJSON` NÃO recebem o tratamento do
 * `JSON.stringify`: o objeto é reconstruído por `Object.fromEntries` antes de serializar, então
 * instâncias de classe viram objetos simples e `toJSON` é ignorado.
 */
export function canonicalStringify(value: unknown): string {
  return JSON.stringify(sortKeys(value))
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys)
  if (typeof v !== 'object' || v === null) return v
  const o = v as Record<string, unknown>
  return Object.fromEntries(
    Object.keys(o)
      .sort()
      .map((k) => [k, sortKeys(o[k])]),
  )
}
