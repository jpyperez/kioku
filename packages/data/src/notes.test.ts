import { applyReview, type ReviewLog } from '@kioku/core'
import { describe, expect, it } from 'vitest'
import { schedulerFor } from './cards'
import { LOCAL_USER_ID } from './ctx'
import { createDeck, deleteDeck } from './decks'
import { DataError } from './errors'
import {
  convertDeckBasicToTwoWay,
  createNote,
  deleteNote,
  getNote,
  listNotes,
  type NoteInput,
  updateNote,
} from './notes'
import { getSettings } from './settings'
import { createTestCtx } from './test-utils'

async function setup() {
  const ctx = createTestCtx()
  const deck = await createDeck(ctx, 'Bio')
  const input = (over: Partial<NoteInput> = {}): NoteInput => ({
    deckId: deck.id,
    type: 'basico',
    front: 'frente',
    back: 'verso',
    tags: [],
    ...over,
  })
  const rows = async (noteId: string) =>
    (await ctx.db.cardState.where('noteId').equals(noteId).toArray()).sort(
      (a, b) => a.ordinal - b.ordinal,
    )
  return { ctx, deck, input, rows }
}

describe('createNote', () => {
  it('básica gera 1 linha de cardState nova e ativa', async () => {
    const { ctx, deck, input, rows } = await setup()
    const note = await createNote(ctx, input())
    expect(note.userId).toBe(LOCAL_USER_ID)
    expect(note.createdAt).toBe(ctx.now())
    expect(note.updatedAt).toBe(ctx.now())
    expect(note.deletedAt).toBeNull()
    expect(await ctx.db.notes.get(note.id)).toEqual(note)
    const r = await rows(note.id)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({
      id: `${note.id}:0`,
      noteId: note.id,
      ordinal: 0,
      isNew: true,
      active: true,
      deckId: deck.id,
      due: note.createdAt,
    })
    expect(r[0]?.memory.reps).toBe(0)
  })

  it('ida_e_volta gera 2 linhas', async () => {
    const { ctx, input, rows } = await setup()
    const note = await createNote(ctx, input({ type: 'ida_e_volta' }))
    expect((await rows(note.id)).map((r) => r.id)).toEqual([`${note.id}:0`, `${note.id}:1`])
  })

  it('lacuna gera uma linha por cN, com ordinal = índice cN', async () => {
    const { ctx, input, rows } = await setup()
    const note = await createNote(ctx, input({ type: 'lacuna', front: '{{c1::a}} {{c2::b}}' }))
    const r = await rows(note.id)
    expect(r.map((x) => x.id)).toEqual([`${note.id}:1`, `${note.id}:2`])
    expect(r.map((x) => x.ordinal)).toEqual([1, 2])
  })

  it('normaliza as tags', async () => {
    const { ctx, input } = await setup()
    const note = await createNote(ctx, input({ tags: ['a b', ' a  b ', ''] }))
    expect(note.tags).toEqual(['a-b'])
  })

  it('frente vazia ou lacuna sem cN lança invalid_note', async () => {
    const { ctx, input } = await setup()
    await expect(createNote(ctx, input({ front: '   ' }))).rejects.toMatchObject({
      code: 'invalid_note',
    })
    await expect(
      createNote(ctx, input({ type: 'lacuna', front: 'sem lacuna' })),
    ).rejects.toBeInstanceOf(DataError)
    await expect(
      createNote(ctx, input({ type: 'lacuna', front: 'sem lacuna' })),
    ).rejects.toMatchObject({ code: 'invalid_note' })
    expect(await ctx.db.notes.count()).toBe(0)
    expect(await ctx.db.cardState.count()).toBe(0)
  })

  it('texto acima dos limites do servidor ou mal formado lança invalid_note sem gravar', async () => {
    const { ctx, input } = await setup()
    const bad = [
      input({ front: 'x'.repeat(100_001) }),
      input({ back: 'x'.repeat(100_001) }),
      input({ tags: Array.from({ length: 51 }, (_, i) => `t${i}`) }),
      input({ tags: ['t'.repeat(201)] }),
      input({ front: 'a\u0000b' }),
      input({ back: 'a\uD800' }),
      input({ tags: ['ok', 'x\uDC00'] }),
    ]
    for (const b of bad) {
      const err = await createNote(ctx, b).catch((e: unknown) => e)
      expect(err).toBeInstanceOf(DataError)
      expect(err).toMatchObject({ code: 'invalid_note' })
    }
    expect(await ctx.db.notes.count()).toBe(0)
    // limites exatos passam
    const ok = await createNote(
      ctx,
      input({
        front: 'x'.repeat(100_000),
        back: 'y'.repeat(100_000),
        tags: Array.from({ length: 50 }, (_, i) => `${i}`.padEnd(200, 't')),
      }),
    )
    expect(ok.tags).toHaveLength(50)
  })

  it('updateNote também recusa texto acima do limite', async () => {
    const { ctx, input } = await setup()
    const n = await createNote(ctx, input())
    await expect(updateNote(ctx, n.id, { back: 'x'.repeat(100_001) })).rejects.toMatchObject({
      code: 'invalid_note',
    })
    expect((await ctx.db.notes.get(n.id))?.back).toBe(n.back)
  })

  it('baralho inexistente ou apagado lança deck_not_found', async () => {
    const { ctx, deck, input } = await setup()
    await expect(createNote(ctx, input({ deckId: 'nada' }))).rejects.toMatchObject({
      code: 'deck_not_found',
    })
    await deleteDeck(ctx, deck.id)
    await expect(createNote(ctx, input())).rejects.toMatchObject({ code: 'deck_not_found' })
  })
})

describe('updateNote', () => {
  it('ida_e_volta → basico desativa :1; voltar reativa a mesma linha', async () => {
    const { ctx, input, rows } = await setup()
    const note = await createNote(ctx, input({ type: 'ida_e_volta' }))
    ctx.advance(1000)
    const upd = await updateNote(ctx, note.id, { type: 'basico' })
    expect(upd.type).toBe('basico')
    expect(upd.updatedAt).toBe(ctx.now())
    expect(upd.createdAt).toBe(note.createdAt)
    let r = await rows(note.id)
    expect(r.map((x) => [x.id, x.active])).toEqual([
      [`${note.id}:0`, true],
      [`${note.id}:1`, false],
    ])
    const before = r[1]
    await updateNote(ctx, note.id, { type: 'ida_e_volta' })
    r = await rows(note.id)
    expect(r).toHaveLength(2)
    expect(r[1]?.active).toBe(true)
    expect(r[1]?.memory).toEqual(before?.memory)
  })

  it('mudar deckId atualiza o deckId das linhas', async () => {
    const { ctx, input, rows } = await setup()
    const other = await createDeck(ctx, 'Química')
    const note = await createNote(ctx, input({ type: 'ida_e_volta' }))
    const upd = await updateNote(ctx, note.id, { deckId: other.id })
    expect(upd.deckId).toBe(other.id)
    expect((await rows(note.id)).every((r) => r.deckId === other.id)).toBe(true)
  })

  it('valida o resultado, normaliza tags e rejeita nota inexistente', async () => {
    const { ctx, input } = await setup()
    const note = await createNote(ctx, input())
    await expect(updateNote(ctx, note.id, { front: ' ' })).rejects.toMatchObject({
      code: 'invalid_note',
    })
    await expect(updateNote(ctx, note.id, { type: 'lacuna' })).rejects.toMatchObject({
      code: 'invalid_note',
    })
    await expect(updateNote(ctx, note.id, { deckId: 'nada' })).rejects.toMatchObject({
      code: 'deck_not_found',
    })
    await expect(updateNote(ctx, 'nada', { front: 'x' })).rejects.toMatchObject({
      code: 'note_not_found',
    })
    expect((await updateNote(ctx, note.id, { tags: ['x y'] })).tags).toEqual(['x-y'])
  })

  describe('(Foco 2) remover e recolocar uma lacuna preserva o histórico', () => {
    async function reviewedC2() {
      const s = await setup()
      const { ctx, input } = s
      const note = await createNote(ctx, input({ type: 'lacuna', front: '{{c1::a}} {{c2::b}}' }))
      ctx.advance(60_000)
      const log: ReviewLog = {
        id: 'log-1',
        userId: LOCAL_USER_ID,
        cardId: `${note.id}:2`,
        rating: 3,
        reviewedAt: ctx.now(),
        durationMs: 1000,
        studyDay: '2026-01-05',
      }
      await ctx.db.reviewLogs.put(log)
      const row = await ctx.db.cardState.get(`${note.id}:2`)
      if (!row) throw new Error('linha :2 ausente')
      const memory = applyReview(schedulerFor(await getSettings(ctx)), row.memory, 3, ctx.now())
      await ctx.db.cardState.put({
        ...row,
        memory,
        due: memory.due.getTime(),
        isNew: false,
      })
      ctx.advance(60_000)
      return { ...s, note }
    }

    it('linha mantida inativa é reativada com a memória intacta', async () => {
      const { ctx, note, rows } = await reviewedC2()
      await updateNote(ctx, note.id, { front: '{{c1::a}} b' })
      let r = await rows(note.id)
      expect(r.map((x) => [x.ordinal, x.active])).toEqual([
        [1, true],
        [2, false],
      ])
      await updateNote(ctx, note.id, { front: '{{c1::a}} {{c2::b}}' })
      r = await rows(note.id)
      expect(r[1]?.active).toBe(true)
      expect(r[1]?.memory.reps).toBe(1)
      expect(r[1]?.isNew).toBe(false)
    })

    it('linha apagada manualmente é recriada a partir do log', async () => {
      const { ctx, note, rows } = await reviewedC2()
      await updateNote(ctx, note.id, { front: '{{c1::a}} b' })
      const removed = await ctx.db.cardState.get(`${note.id}:2`)
      await ctx.db.cardState.delete(`${note.id}:2`)
      await updateNote(ctx, note.id, { front: '{{c1::a}} {{c2::b}}' })
      const r = await rows(note.id)
      expect(r).toHaveLength(2)
      expect(r[1]).toMatchObject({ id: `${note.id}:2`, ordinal: 2, active: true, isNew: false })
      expect(r[1]?.memory.reps).toBe(1)
      expect(r[1]?.due).toBe(r[1]?.memory.due.getTime())
      expect(r[1]?.memory.state).toBe(removed?.memory.state)
    })
  })
})

describe('transações', () => {
  it('createNote aninha numa transação externa e desfaz tudo se ela falhar', async () => {
    const { ctx, input } = await setup()
    const db = ctx.db
    const tables = [db.cardState, db.reviewLogs, db.settings, db.notes, db.decks]
    await expect(
      db.transaction('rw', tables, async () => {
        await createNote(ctx, input({ type: 'ida_e_volta' }))
        throw new Error('falha')
      }),
    ).rejects.toThrow('falha')
    expect(await db.notes.count()).toBe(0)
    expect(await db.cardState.count()).toBe(0)
  })

  it('DataError lançado dentro de transação mantém classe e code', async () => {
    const { ctx, input } = await setup()
    const err = await updateNote(ctx, 'nada', input()).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(DataError)
    expect(err).toMatchObject({ code: 'note_not_found' })
  })
})

describe('deleteNote / getNote / listNotes', () => {
  it('deleteNote faz soft delete e desativa as linhas', async () => {
    const { ctx, input, rows } = await setup()
    const note = await createNote(ctx, input({ type: 'ida_e_volta' }))
    ctx.advance(1000)
    await deleteNote(ctx, note.id)
    const stored = await ctx.db.notes.get(note.id)
    expect(stored?.deletedAt).toBe(ctx.now())
    expect(stored?.updatedAt).toBe(ctx.now())
    expect((await rows(note.id)).every((r) => !r.active)).toBe(true)
    expect(await getNote(ctx, note.id)).toBeUndefined()
    await expect(updateNote(ctx, note.id, { front: 'x' })).rejects.toMatchObject({
      code: 'note_not_found',
    })
  })

  it('getNote de id inexistente devolve undefined', async () => {
    const { ctx } = await setup()
    expect(await getNote(ctx, 'nada')).toBeUndefined()
  })

  it('listNotes devolve as não apagadas do baralho, por createdAt', async () => {
    const { ctx, deck, input } = await setup()
    const other = await createDeck(ctx, 'Outro')
    const a = await createNote(ctx, input({ front: 'a' }))
    ctx.advance(1000)
    const b = await createNote(ctx, input({ front: 'b' }))
    ctx.advance(1000)
    const c = await createNote(ctx, input({ front: 'c' }))
    await createNote(ctx, input({ front: 'x', deckId: other.id }))
    await deleteNote(ctx, b.id)
    // atualizar `a` não muda a ordem (createdAt)
    await updateNote(ctx, a.id, { back: 'novo' })
    expect((await listNotes(ctx, deck.id)).map((n) => n.id)).toEqual([a.id, c.id])
  })
})

describe('convertDeckBasicToTwoWay', () => {
  it('converte apenas notas basico vivas do baralho, preservando cartão 0 e criando cartão 1', async () => {
    const { ctx, deck, input, rows } = await setup()
    const other = await createDeck(ctx, 'Outro')
    const b1 = await createNote(ctx, input({ front: 'あ', back: 'a' }))
    const b2 = await createNote(ctx, input({ front: 'い', back: 'i' }))
    const del = await createNote(ctx, input({ front: 'apagada', back: 'x' }))
    await deleteNote(ctx, del.id)
    const cloze = await createNote(ctx, input({ type: 'lacuna', front: '{{c1::う}}', back: '' }))
    const otherNote = await createNote(ctx, input({ deckId: other.id, front: 'k', back: 'v' }))

    // Simula cartão :0 já estudado antes da conversão
    const r0Before = (await rows(b1.id))[0]
    if (!r0Before) throw new Error('missing row')
    await ctx.db.cardState.update(r0Before.id, { isNew: false, due: ctx.now() + 86_400_000 })

    ctx.advance(5000)
    const count = await convertDeckBasicToTwoWay(ctx, deck.id)
    expect(count).toBe(2)

    expect((await getNote(ctx, b1.id))?.type).toBe('ida_e_volta')
    expect((await getNote(ctx, b2.id))?.type).toBe('ida_e_volta')
    expect((await getNote(ctx, cloze.id))?.type).toBe('lacuna')
    expect((await getNote(ctx, otherNote.id))?.type).toBe('basico')

    const b1Rows = await rows(b1.id)
    expect(b1Rows).toHaveLength(2)
    expect(b1Rows[0]?.isNew).toBe(false)
    expect(b1Rows[1]?.id).toBe(`${b1.id}:1`)
    expect(b1Rows[1]?.isNew).toBe(true)
    expect(b1Rows[1]?.active).toBe(true)

    // Segunda execução não converte mais nada
    expect(await convertDeckBasicToTwoWay(ctx, deck.id)).toBe(0)
  })
})
