import { createDeck, listDecks } from '@kioku/data'
import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { makeTestCtx } from '../test-utils'
import { setCtxForTests, useLiveData } from './app-data'

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
}

describe('useLiveData', () => {
  it('começa undefined, depois a lista vazia; reage a createDeck', async () => {
    const c = makeTestCtx()
    setCtxForTests(c)
    const { result } = renderHook(() => useLiveData(listDecks))
    expect(result.current).toBeUndefined()
    await waitFor(() => expect(result.current).toEqual([]))
    await act(async () => {
      await createDeck(c, 'Inglês')
    })
    await waitFor(() => expect(result.current?.map((d) => d.name)).toEqual(['Inglês']))
  })

  it('reassina ao voltar a aba para visível', async () => {
    const c = makeTestCtx()
    setCtxForTests(c)
    const query = vi.fn(listDecks)
    const { result } = renderHook(() => useLiveData(query))
    await waitFor(() => expect(result.current).toEqual([]))
    const before = query.mock.calls.length
    setVisibility('visible')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await waitFor(() => expect(query.mock.calls.length).toBe(before + 1))
  })

  it('não reassina com a aba oculta e cancela ao desmontar', async () => {
    const c = makeTestCtx()
    setCtxForTests(c)
    const query = vi.fn(listDecks)
    const { result, unmount } = renderHook(() => useLiveData(query))
    await waitFor(() => expect(result.current).toEqual([]))
    const before = query.mock.calls.length
    setVisibility('hidden')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(query.mock.calls.length).toBe(before)
    unmount()
    setVisibility('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    await createDeck(c, 'X')
    expect(query.mock.calls.length).toBe(before)
  })
})
