import { describe, expect, it } from 'vitest'
import { createDeck, deleteDeck, listDecks, renameDeck } from './decks'
import { DataError } from './errors'
import { createNote, getNote, listNotes } from './notes'
import { createTestCtx } from './test-utils'

describe('createDeck', () => {
  it('apara o nome', async () => {
    const ctx = createTestCtx()
    const d = await createDeck(ctx, '  Bio ')
    expect(d.name).toBe('Bio')
    expect(d.updatedAt).toBe(ctx.now())
    expect(d.deletedAt).toBeNull()
    expect(await ctx.db.decks.get(d.id)).toEqual(d)
  })

  it('nome vazio lança invalid_name', async () => {
    const ctx = createTestCtx()
    await expect(createDeck(ctx, '  ')).rejects.toMatchObject({ code: 'invalid_name' })
    await expect(createDeck(ctx, '  ')).rejects.toBeInstanceOf(DataError)
  })
})

describe('limites do nome do baralho', () => {
  it('nome acima de 500 caracteres ou mal formado lança invalid_name (criar e renomear)', async () => {
    const ctx = createTestCtx()
    for (const name of ['x'.repeat(501), 'a\u0000b', 'a\uD800']) {
      await expect(createDeck(ctx, name)).rejects.toMatchObject({ code: 'invalid_name' })
    }
    expect(await ctx.db.decks.count()).toBe(0)
    const d = await createDeck(ctx, 'x'.repeat(500))
    await expect(renameDeck(ctx, d.id, 'y'.repeat(501))).rejects.toMatchObject({
      code: 'invalid_name',
    })
  })
})

describe('renameDeck', () => {
  it('troca o nome e atualiza updatedAt', async () => {
    const ctx = createTestCtx()
    const d = await createDeck(ctx, 'Bio')
    ctx.advance(1000)
    const r = await renameDeck(ctx, d.id, ' Química ')
    expect(r.name).toBe('Química')
    expect(r.updatedAt).toBe(ctx.now())
    expect(r.updatedAt).toBeGreaterThan(d.updatedAt)
    expect((await ctx.db.decks.get(d.id))?.name).toBe('Química')
  })

  it('nome vazio lança invalid_name; baralho inexistente lança deck_not_found', async () => {
    const ctx = createTestCtx()
    const d = await createDeck(ctx, 'Bio')
    await expect(renameDeck(ctx, d.id, ' ')).rejects.toMatchObject({ code: 'invalid_name' })
    await expect(renameDeck(ctx, 'nada', 'X')).rejects.toMatchObject({ code: 'deck_not_found' })
  })
})

describe('listDecks', () => {
  it('ordena por nome (pt-BR) e omite apagados', async () => {
    const ctx = createTestCtx()
    await createDeck(ctx, 'Bio')
    await createDeck(ctx, 'Ágata')
    const z = await createDeck(ctx, 'Zoologia')
    await deleteDeck(ctx, z.id)
    expect((await listDecks(ctx)).map((d) => d.name)).toEqual(['Ágata', 'Bio'])
  })
})

describe('deleteDeck', () => {
  it('apaga em cascata as notas e desativa os cartões', async () => {
    const ctx = createTestCtx()
    const d = await createDeck(ctx, 'Bio')
    const n1 = await createNote(ctx, {
      deckId: d.id,
      type: 'basico',
      front: 'a',
      back: 'b',
      tags: [],
    })
    const n2 = await createNote(ctx, {
      deckId: d.id,
      type: 'ida_e_volta',
      front: 'c',
      back: 'd',
      tags: [],
    })
    ctx.advance(5000)
    await deleteDeck(ctx, d.id)
    const deck = await ctx.db.decks.get(d.id)
    expect(deck?.deletedAt).toBe(ctx.now())
    expect(deck?.updatedAt).toBe(ctx.now())
    for (const id of [n1.id, n2.id]) {
      const n = await ctx.db.notes.get(id)
      expect(n?.deletedAt).toBe(ctx.now())
      expect(n?.updatedAt).toBe(ctx.now())
      expect(await getNote(ctx, id)).toBeUndefined()
    }
    const rows = await ctx.db.cardState.toArray()
    expect(rows).toHaveLength(3)
    expect(rows.every((r) => !r.active)).toBe(true)
    expect(await listNotes(ctx, d.id)).toEqual([])
  })

  it('baralho inexistente lança deck_not_found', async () => {
    const ctx = createTestCtx()
    await expect(deleteDeck(ctx, 'nada')).rejects.toMatchObject({ code: 'deck_not_found' })
  })
})
