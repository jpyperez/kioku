import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPool } from './client'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('createPool', () => {
  it("'error' de conexão ociosa não derruba o processo e só registra nome/código", async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    // Sem conectar: o Pool só abre conexão na primeira consulta.
    const pool = createPool('postgres://u:segredo@127.0.0.1:1/db')
    const err = Object.assign(new Error('terminating connection, user=bia@example.test'), {
      code: '57P01',
    })
    expect(() => pool.emit('error', err)).not.toThrow()
    expect(errors.mock.calls).toEqual([['db pool', 'Error 57P01']])
    await pool.end()
  })
})
