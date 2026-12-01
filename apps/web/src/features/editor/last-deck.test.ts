import { beforeEach, describe, expect, it } from 'vitest'
import { getLastDeckId, setLastDeckId } from './last-deck'

describe('last-deck', () => {
  beforeEach(() => localStorage.clear())
  it('ida e volta', () => {
    setLastDeckId('d1')
    expect(getLastDeckId()).toBe('d1')
    expect(localStorage.getItem('kioku.lastDeck')).toBe('d1')
  })
  it('ausente → undefined', () => {
    expect(getLastDeckId()).toBeUndefined()
  })
})
