import { describe, expect, it } from 'vitest'
import { ENV_NAMES, loadEnv } from './env'
import { loadPushConfig } from './push/config'

const full = {
  DATABASE_URL: 'postgres://u:segredo-db@host-pooler/db',
  BETTER_AUTH_SECRET: 'segredo-auth',
  BETTER_AUTH_URL: 'https://kioku.example',
  GOOGLE_CLIENT_ID: 'id-google',
  GOOGLE_CLIENT_SECRET: 'segredo-google',
  ADMIN_EMAIL: 'admin@example.test',
}

describe('loadEnv', () => {
  it('sem nenhuma variável lança listando todos os nomes', () => {
    expect(() => loadEnv({})).toThrowError(
      'Variáveis de ambiente ausentes: DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, ADMIN_EMAIL',
    )
  })

  it('com todas presentes devolve o objeto tipado', () => {
    expect(loadEnv(full)).toEqual(full)
    expect(ENV_NAMES).toEqual(Object.keys(full))
  })

  it('string vazia (ou só espaços) conta como ausente', () => {
    expect(() => loadEnv({ ...full, GOOGLE_CLIENT_SECRET: '', ADMIN_EMAIL: '  ' })).toThrowError(
      'Variáveis de ambiente ausentes: GOOGLE_CLIENT_SECRET, ADMIN_EMAIL',
    )
  })

  it('a mensagem de erro nunca traz valores', () => {
    const { BETTER_AUTH_URL: _, ...partial } = full
    let message = ''
    try {
      loadEnv(partial)
    } catch (err) {
      message = (err as Error).message
    }
    expect(message).toBe('Variáveis de ambiente ausentes: BETTER_AUTH_URL')
    for (const value of Object.values(full)) expect(message).not.toContain(value)
  })

  it('ignora variáveis extras', () => {
    expect(loadEnv({ ...full, PATH: '/usr/bin' })).toEqual(full)
  })
})

describe('loadPushConfig', () => {
  const vars = {
    VAPID_PUBLIC_KEY: 'pub',
    VAPID_PRIVATE_KEY: 'priv',
    VAPID_SUBJECT: 'mailto:admin@example.test',
    CRON_SECRET: 'cron',
  }

  it('devolve null se faltar uma variável', () => {
    expect(loadPushConfig({})).toBeNull()
    expect(loadPushConfig({ ...vars, CRON_SECRET: undefined })).toBeNull()
    expect(loadPushConfig({ ...vars, VAPID_SUBJECT: '  ' })).toBeNull()
  })

  it('devolve a config completa', () => {
    expect(loadPushConfig(vars)).toEqual({
      publicKey: 'pub',
      privateKey: 'priv',
      subject: 'mailto:admin@example.test',
      cronSecret: 'cron',
    })
  })
})
