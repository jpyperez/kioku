/**
 * Identificação de um erro para log: só o nome e o código do Postgres (no erro ou na `cause` do
 * Drizzle). Nunca a mensagem, que traz parâmetros da consulta (e-mail, conteúdo das notas).
 */
export function errorTag(err: unknown): string {
  if (!(err instanceof Error)) return 'unknown'
  const code = codeOf(err) ?? codeOf(err.cause)
  return code ? `${err.name} ${code}` : err.name
}

function codeOf(value: unknown): string | undefined {
  const code = (value as { code?: unknown } | null | undefined)?.code
  return typeof code === 'string' ? code : undefined
}
