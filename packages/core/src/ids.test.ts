import { expect, test } from 'vitest'
import { cardId, newId, noteIdOfCard } from './ids'

test('newId gera UUIDv7 ordenável', () => {
  const a = newId()
  const b = newId()
  expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  expect(a < b).toBe(true)
})

test('cardId é determinístico', () => {
  expect(cardId('n1', 2)).toBe('n1:2')
})

test('noteIdOfCard extrai o noteId do cardId e tolera id sem separador', () => {
  expect(noteIdOfCard('n1:0')).toBe('n1')
  expect(noteIdOfCard('n1:2')).toBe('n1')
  expect(noteIdOfCard('a:b:3')).toBe('a:b')
  expect(noteIdOfCard('sem-separador')).toBe('sem-separador')
})
