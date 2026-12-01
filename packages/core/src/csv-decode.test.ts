import { describe, expect, it } from 'vitest'
import { decodeCsvBytes } from './csv-decode'

describe('decodeCsvBytes', () => {
  it('cai para Windows-1252 quando os bytes não são UTF-8 válido', () => {
    expect(decodeCsvBytes(Uint8Array.of(0x61, 0xe7, 0xe3, 0x6f))).toBe('ação')
  })

  it('decodifica UTF-8', () => {
    expect(decodeCsvBytes(new TextEncoder().encode('ação 犬'))).toBe('ação 犬')
  })

  it('remove o BOM UTF-8', () => {
    expect(decodeCsvBytes(Uint8Array.of(0xef, 0xbb, 0xbf, 0x61))).toBe('a')
  })

  it('decodifica UTF-16LE com BOM (Texto Unicode do Excel)', () => {
    expect(decodeCsvBytes(Uint8Array.of(0xff, 0xfe, 0x61, 0x00, 0xe7, 0x00))).toBe('aç')
  })

  it('retorna string vazia para entrada vazia', () => {
    expect(decodeCsvBytes(new Uint8Array())).toBe('')
  })
})
