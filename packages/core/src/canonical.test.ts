import { expect, test } from 'vitest'
import { canonicalStringify } from './canonical'

test('ordena as chaves recursivamente', () => {
  expect(canonicalStringify({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}')
})
test('mesmas chaves em ordens diferentes dão a mesma string', () => {
  expect(canonicalStringify({ x: 1, y: [{ q: 1, p: 2 }] })).toBe(
    canonicalStringify({ y: [{ p: 2, q: 1 }], x: 1 }),
  )
})
test('arrays mantêm a ordem original', () => {
  expect(canonicalStringify([3, 1, 2])).toBe('[3,1,2]')
})
test('undefined em objetos é omitido; null e primitivos seguem o JSON', () => {
  expect(canonicalStringify({ a: undefined, b: null })).toBe('{"b":null}')
  expect(canonicalStringify('x')).toBe('"x"')
  expect(canonicalStringify(null)).toBe('null')
})
