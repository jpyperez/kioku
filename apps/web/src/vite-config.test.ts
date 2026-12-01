import { describe, expect, it } from 'vitest'
import config, { workboxOptions } from '../vite.config'

describe('vite.config', () => {
  it('o service worker não engole /api/ (o callback do OAuth é uma navegação)', () => {
    const deny = workboxOptions.navigateFallbackDenylist ?? []
    expect(deny.some((re) => re.test('/api/auth/callback/google'))).toBe(true)
    expect(deny.some((re) => re.test('/baralhos'))).toBe(false)
  })

  it('o servidor de desenvolvimento encaminha /api para a API local', () => {
    expect(config.server?.proxy?.['/api']).toBe('http://localhost:8787')
  })
})
