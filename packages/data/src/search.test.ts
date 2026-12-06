import { describe, expect, it } from 'vitest'
import { createDeck, deleteDeck } from './decks'
import { createNote, deleteNote } from './notes'
import { reviewCard } from './review'
import { filterSearchEntries, listSearchEntries, listSearchTags } from './search'
import { createTestCtx } from './test-utils'

async function setup() {
  const ctx = createTestCtx()
  const a = await createDeck(ctx, 'A')
  const b = await createDeck(ctx, 'B')
  return { ctx, a, b }
}

describe('listSearchEntries', () => {
  it('nota nova tem status new e traz o nome do baralho', async () => {
    const { ctx, a } = await setup()
    const n = await createNote(ctx, {
      deckId: a.id,
      type: 'basico',
      front: 'f',
      back: 'v',
      tags: ['x'],
    })
    const [e] = await listSearchEntries(ctx)
    expect(e).toMatchObject({ noteId: n.id, deckName: 'A', statuses: ['new'], tags: ['x'] })
  })

  it('ida e volta com um cartão revisado e outro vencido aparece uma vez, com due', async () => {
    const { ctx, a } = await setup()
    const n = await createNote(ctx, {
      deckId: a.id,
      type: 'ida_e_volta',
      front: 'f',
      back: 'v',
      tags: [],
    })
    await reviewCard(ctx, `${n.id}:0`, 1, 1000)
    ctx.advance(30 * 86_400_000)
    const entries = await listSearchEntries(ctx)
    expect(entries).toHaveLength(1)
    expect(entries[0]?.statuses).toContain('due')
  })

  it('não lista nota apagada nem nota de baralho apagado', async () => {
    const { ctx, a, b } = await setup()
    const n1 = await createNote(ctx, {
      deckId: a.id,
      type: 'basico',
      front: '1',
      back: 'v',
      tags: [],
    })
    await createNote(ctx, { deckId: b.id, type: 'basico', front: '2', back: 'v', tags: [] })
    await deleteNote(ctx, n1.id)
    await deleteDeck(ctx, b.id)
    expect(await listSearchEntries(ctx)).toHaveLength(0)
  })
})

describe('filterSearchEntries / listSearchTags', () => {
  it('filtra por texto sem acento, baralho, etiqueta e estado; vazio devolve tudo', async () => {
    const { ctx, a, b } = await setup()
    await createNote(ctx, {
      deckId: a.id,
      type: 'basico',
      front: 'Capital',
      back: 'Paris',
      tags: ['geo'],
    })
    await createNote(ctx, {
      deckId: b.id,
      type: 'basico',
      front: 'Ação',
      back: 'v',
      tags: ['lit', 'geo'],
    })
    const all = await listSearchEntries(ctx)
    expect(filterSearchEntries(all, { query: '' })).toHaveLength(2)
    expect(filterSearchEntries(all, { query: 'acao' }).map((e) => e.front)).toEqual(['Ação'])
    expect(filterSearchEntries(all, { query: '', deckId: a.id })).toHaveLength(1)
    expect(filterSearchEntries(all, { query: '', tag: 'lit' })).toHaveLength(1)
    expect(filterSearchEntries(all, { query: '', status: 'due' })).toHaveLength(0)
    expect(filterSearchEntries(all, { query: '', status: 'new' })).toHaveLength(2)
    expect(listSearchTags(all)).toEqual(['geo', 'lit'])
  })

  it('detecta e filtra notas difíceis (leech)', async () => {
    const { ctx, a } = await setup()
    const hard = await createNote(ctx, {
      deckId: a.id,
      type: 'basico',
      front: 'シ',
      back: 'shi',
      tags: [],
    })
    await createNote(ctx, {
      deckId: a.id,
      type: 'basico',
      front: 'あ',
      back: 'a',
      tags: [],
    })
    await reviewCard(ctx, `${hard.id}:0`, 3, 1000)
    const row = await ctx.db.cardState.get(`${hard.id}:0`)
    if (!row) throw new Error('missing row')
    await ctx.db.cardState.update(`${hard.id}:0`, { memory: { ...row.memory, lapses: 8 } })
    const all = await listSearchEntries(ctx)
    const leeches = filterSearchEntries(all, { query: '', status: 'leech' })
    expect(leeches.map((e) => e.noteId)).toEqual([hard.id])
    expect(leeches[0]?.statuses).toContain('leech')
  })
})
