import { expect, test } from 'vitest'
import { cardOrdinals, cardsForNote, clozeIndices, renderCard } from './notes'

const cz = 'A {{c1::mitocôndria}} produz {{c2::ATP::molécula}}; {{c1::ela}} respira'

test('clozeIndices ignora repetição e ordena', () => {
  expect(clozeIndices(cz)).toEqual([1, 2])
  expect(clozeIndices('sem lacuna')).toEqual([])
})

test('ordinais por tipo', () => {
  expect(cardOrdinals({ type: 'basico', front: 'x' })).toEqual([0])
  expect(cardOrdinals({ type: 'ida_e_volta', front: 'x' })).toEqual([0, 1])
  expect(cardOrdinals({ type: 'lacuna', front: cz })).toEqual([1, 2])
})

test('cardsForNote usa ids determinísticos', () => {
  expect(cardsForNote({ id: 'n', type: 'lacuna', front: cz }).map((c) => c.id)).toEqual([
    'n:1',
    'n:2',
  ])
})

test('render da lacuna c1', () => {
  expect(renderCard({ type: 'lacuna', front: cz, back: '' }, 1)).toEqual({
    front: 'A [...] produz ATP; [...] respira',
    back: 'A **mitocôndria** produz ATP; **ela** respira',
  })
})

test('render da lacuna com dica e extra', () => {
  const card = renderCard({ type: 'lacuna', front: cz, back: 'Ciclo de Krebs' }, 2)
  expect(card.front).toBe('A mitocôndria produz [molécula]; ela respira')
  expect(card.back).toBe('A mitocôndria produz **ATP**; ela respira\n\nCiclo de Krebs')
})

test('ida e volta inverte no ordinal 1', () => {
  expect(renderCard({ type: 'ida_e_volta', front: '犬', back: 'cachorro' }, 1)).toEqual({
    front: 'cachorro',
    back: '犬',
  })
})

test('dica vazia na lacuna mostra [...]', () => {
  expect(renderCard({ type: 'lacuna', front: 'a {{c1::x::}} b', back: '' }, 1).front).toBe(
    'a [...] b',
  )
})

test('clozeIndices ordena numericamente', () => {
  expect(clozeIndices('{{c10::a}} {{c2::b}}')).toEqual([2, 10])
})

test('lacuna com quebra de linha dentro vale como uma lacuna só', () => {
  const multi = 'Lista:\n{{c1::primeira linha\nsegunda linha}} fim\n{{c2::outra::dica\ncom linha}}'
  expect(clozeIndices(multi)).toEqual([1, 2])
  expect(renderCard({ type: 'lacuna', front: multi, back: '' }, 1)).toEqual({
    front: 'Lista:\n[...] fim\noutra',
    back: 'Lista:\n**primeira linha\nsegunda linha** fim\noutra',
  })
})
