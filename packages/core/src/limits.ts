/**
 * Limites que o servidor aplica a cada registro do sync (`apps/api/src/sync/schemas.ts` importa
 * daqui). O cliente confere os mesmos valores nos caminhos de escrita, para que um registro nunca
 * chegue ao servidor só para ser recusado.
 */
export const LIMITS = {
  /** Registros por requisição de sync. */
  maxRecords: 1_000,
  /** `id` e referências (`deckId`, `cardId`). */
  idLength: 100,
  deckName: 500,
  /** Frente e verso da nota. */
  noteText: 100_000,
  tagLength: 200,
  maxTags: 50,
  timezone: 100,
  studyDay: 100,
  reminderAt: 100,
  /** Maior inteiro de uma coluna `integer` (int4) do Postgres. */
  int4Max: 2_147_483_647,
  rolloverHourMin: 0,
  rolloverHourMax: 23,
} as const

// `String#isWellFormed` ainda não está na lib do TS alvo: regex equivalente.
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/

/**
 * Texto que o Postgres grava: sem NUL (U+0000) e sem surrogates UTF-16 soltos (que quebrariam o
 * INSERT e envenenariam o lote do cliente).
 */
export function isWellFormedText(s: string): boolean {
  return !s.includes('\u0000') && !LONE_SURROGATE.test(s)
}

/** Inteiro de 0 até o máximo de uma coluna int4. */
export function isInt4NonNegative(n: number): boolean {
  return Number.isInteger(n) && n >= 0 && n <= LIMITS.int4Max
}
