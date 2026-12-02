/** Variáveis que a função de produção exige (spec §5.6). Só nomes; valores vêm do ambiente. */
export const ENV_NAMES = [
  'DATABASE_URL',
  'BETTER_AUTH_SECRET',
  'BETTER_AUTH_URL',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'ADMIN_EMAIL',
] as const

export type EnvName = (typeof ENV_NAMES)[number]
export type Env = Record<EnvName, string>

/**
 * Lê e valida o ambiente. Vazio (ou só espaços) conta como ausente.
 * O erro lista apenas os NOMES que faltam: nunca imprime valores (segredos).
 */
export function loadEnv(source: Record<string, string | undefined>): Env {
  const missing: EnvName[] = []
  const env: Partial<Env> = {}
  for (const name of ENV_NAMES) {
    const value = source[name]?.trim()
    if (value) env[name] = value
    else missing.push(name)
  }
  if (missing.length > 0) {
    throw new Error(`Variáveis de ambiente ausentes: ${missing.join(', ')}`)
  }
  return env as Env
}
