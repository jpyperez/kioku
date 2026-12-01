import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ThemeProvider, useTheme } from './theme-provider'

function mockMedia(dark: boolean) {
  const listeners = new Set<() => void>()
  let matches = dark
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({
    media: q,
    get matches() {
      return matches
    },
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  })) as unknown as typeof window.matchMedia
  return {
    set(v: boolean) {
      matches = v
      for (const l of listeners) l()
    },
  }
}

const wrapper = ({ children }: { children: ReactNode }) => <ThemeProvider>{children}</ThemeProvider>

describe('ThemeProvider', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-mode')
    document.documentElement.removeAttribute('data-theme')
  })

  it('sem preferência salva segue o sistema (escuro)', () => {
    mockMedia(true)
    const { result } = renderHook(() => useTheme(), { wrapper })
    expect(result.current.mode).toBe('system')
    expect(result.current.resolved).toBe('dark')
    expect(document.documentElement.dataset.mode).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('washi')
  })

  it('setMode grava e troca o atributo; system volta a seguir o sistema', () => {
    const media = mockMedia(true)
    const { result } = renderHook(() => useTheme(), { wrapper })
    act(() => result.current.setMode('light'))
    expect(localStorage.getItem('kioku.theme')).toBe('light')
    expect(document.documentElement.dataset.mode).toBe('light')
    act(() => result.current.setMode('system'))
    expect(document.documentElement.dataset.mode).toBe('dark')
    act(() => media.set(false))
    expect(document.documentElement.dataset.mode).toBe('light')
  })

  it('lê a preferência salva', () => {
    mockMedia(false)
    localStorage.setItem('kioku.theme', 'dark')
    const { result } = renderHook(() => useTheme(), { wrapper })
    expect(result.current.mode).toBe('dark')
    expect(document.documentElement.dataset.mode).toBe('dark')
  })
})
