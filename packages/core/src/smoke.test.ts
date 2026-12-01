import { fsrs } from 'ts-fsrs'
import { expect, test } from 'vitest'

test('ts-fsrs carrega com 21 pesos (FSRS-6)', () => {
  expect(fsrs().parameters.w.length).toBe(21)
})
