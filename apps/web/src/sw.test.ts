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
      expect(options.body).toBe('Você tem cartões para revisar hoje.')
      expect(options.data).toEqual({ url: '/' })
    }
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
