import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import config, { injectManifestOptions } from '../vite.config'

const read = (rel: string) => readFileSync(resolve(__dirname, rel), 'utf8')

describe('vite.config', () => {
  it('o plugin PWA usa injectManifest com o sw.ts próprio e o mesmo pré-cache', () => {
    const pwa = (config.plugins ?? [])
      .flat()
      .find((p) => p && 'name' in p && p.name === 'vite-plugin-pwa')
    expect(pwa).toBeDefined()
    const src = read('../vite.config.ts')
    expect(src).toContain("strategies: 'injectManifest'")
    expect(src).toContain("filename: 'sw.ts'")
    expect(injectManifestOptions.globPatterns).toEqual(['**/*.{js,css,html,woff2,png,svg}'])
  })

  it('fontes de kanji e hangul raros ficam fora do pré-cache e vão para um cache de execução', () => {
    expect(injectManifestOptions.globIgnores).toContain('**/fonts-lazy/**')
    const sw = read('./sw.ts')
    expect(sw).toContain('CacheFirst')
    expect(sw).toContain('ExpirationPlugin')
    expect(sw).toContain("request.destination === 'font'")
    expect(read('../vite.config.ts')).toContain('fonts-lazy')
  })

  it('o service worker não engole /api/ (o callback do OAuth é uma navegação)', () => {
    const sw = read('./sw.ts')
    const m = sw.match(/denylist:\s*\[(\/.+\/)\]/)
    expect(m).not.toBeNull()
    const re = new RegExp((m?.[1] ?? '').slice(1, -1))
    expect(re.test('/api/auth/callback/google')).toBe(true)
    expect(re.test('/baralhos')).toBe(false)
  })

  it('o /sw.js é servido com Cache-Control: no-cache', () => {
    const vercel = JSON.parse(read('../../../vercel.json'))
    const header = vercel.services.web.headers.find(
      (h: { source: string }) => h.source === '/sw.js',
    )
    expect(header?.headers).toContainEqual({ key: 'Cache-Control', value: 'no-cache' })
  })

  it('o servidor de desenvolvimento encaminha /api para a API local', () => {
    expect(config.server?.proxy?.['/api']).toBe('http://localhost:8787')
  })
})
