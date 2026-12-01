import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestPersistentStorage } from './register'

const original = Object.getOwnPropertyDescriptor(navigator, 'storage')

afterEach(() => {
  if (original) Object.defineProperty(navigator, 'storage', original)
  else Reflect.deleteProperty(navigator, 'storage')
})

describe('requestPersistentStorage', () => {
  it('devolve false sem lançar quando navigator.storage não existe', async () => {
    Object.defineProperty(navigator, 'storage', { configurable: true, value: undefined })
    await expect(requestPersistentStorage()).resolves.toBe(false)
  })
  it('devolve true quando persist resolve true', async () => {
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { persist: vi.fn().mockResolvedValue(true) },
    })
    await expect(requestPersistentStorage()).resolves.toBe(true)
  })
  it('devolve false quando persist lança', async () => {
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { persist: vi.fn().mockRejectedValue(new Error('x')) },
    })
    await expect(requestPersistentStorage()).resolves.toBe(false)
  })
})
