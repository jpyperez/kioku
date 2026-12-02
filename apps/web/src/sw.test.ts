import { describe, expect, it, vi } from 'vitest'
import { focusOrOpen, pushNotification } from './sw'

describe('pushNotification', () => {
  it('com payload válido usa título e corpo do servidor', () => {
    const { title, options } = pushNotification({
      title: 'Hora de revisar',
      body: '12 cartões',
      url: '/revisar',
    })
    expect(title).toBe('Hora de revisar')
    expect(options.body).toBe('12 cartões')
    expect(options.data).toEqual({ url: '/revisar' })
  })

  it('com payload inválido cai no texto padrão em pt-BR', () => {
    for (const bad of [undefined, null, 'x', 42, {}, { title: 3 }]) {
      const { title, options } = pushNotification(bad)
      expect(title).toBe('Kioku')
      expect(options.body).toBe('Hora de estudar — sua meta de hoje ainda está aberta.')
      expect(options.data).toEqual({ url: '/' })
    }
  })
})

describe('pushNotification: url do payload', () => {
  const origin = 'https://kioku.hyoou.dev'
  const urlOf = (url: string) => pushNotification({ url }, origin).options.data

  it('rejeita URL externa e javascript:, caindo em /', () => {
    expect(urlOf('https://evil.example/x')).toEqual({ url: '/' })
    expect(urlOf('//evil.example')).toEqual({ url: '/' })
    expect(urlOf('javascript:alert(1)')).toEqual({ url: '/' })
  })

  it('mantém caminho relativo e URL absoluta da mesma origem (como caminho)', () => {
    expect(urlOf('/revisar?x=1#a')).toEqual({ url: '/revisar?x=1#a' })
    expect(urlOf('https://kioku.hyoou.dev/revisar?x=1#a')).toEqual({ url: '/revisar?x=1#a' })
  })
})

describe('focusOrOpen', () => {
  it('foca a janela existente', async () => {
    const focus = vi.fn().mockResolvedValue(undefined)
    const openWindow = vi.fn()
    const clients = { matchAll: vi.fn().mockResolvedValue([{ focus }]), openWindow }
    await focusOrOpen(clients, '/')
    expect(focus).toHaveBeenCalled()
    expect(openWindow).not.toHaveBeenCalled()
  })

  it('abre / sem janelas', async () => {
    const openWindow = vi.fn().mockResolvedValue(null)
    const clients = { matchAll: vi.fn().mockResolvedValue([]), openWindow }
    await focusOrOpen(clients, '/')
    expect(openWindow).toHaveBeenCalledWith('/')
  })
})
