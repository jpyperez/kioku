import { afterEach, describe, expect, it, vi } from 'vitest'
import { generateVAPIDKeys } from 'web-push'
import { buildPushDeps } from './build-push-deps'

const keys = generateVAPIDKeys()
const valid = {
  VAPID_PUBLIC_KEY: keys.publicKey,
  VAPID_PRIVATE_KEY: keys.privateKey,
  VAPID_SUBJECT: 'mailto:voce@exemplo.com',
  CRON_SECRET: 'segredo-do-cron-123',
}

afterEach(() => vi.restoreAllMocks())

describe('buildPushDeps', () => {
  it('configuração válida devolve config e sender', () => {
    const deps = buildPushDeps(valid)
    expect(deps?.config.cronSecret).toBe(valid.CRON_SECRET)
    expect(typeof deps?.send).toBe('function')
  })

  it('variável ausente devolve null', () => {
    expect(buildPushDeps({ ...valid, CRON_SECRET: undefined })).toBeNull()
  })

  it.each([
    ['subject sem mailto/https', { VAPID_SUBJECT: 'voce@exemplo.com' }],
    ['chave pública inválida', { VAPID_PUBLIC_KEY: 'curta' }],
    ['chave privada inválida', { VAPID_PRIVATE_KEY: 'curta' }],
  ])('%s devolve null sem lançar e sem logar os valores', (_name, override) => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const env = { ...valid, ...override }
    expect(buildPushDeps(env)).toBeNull()
    const logged = JSON.stringify([...err.mock.calls, ...warn.mock.calls])
    expect(logged).not.toBe('[]')
    for (const v of Object.values(env)) expect(logged).not.toContain(v)
  })
})
