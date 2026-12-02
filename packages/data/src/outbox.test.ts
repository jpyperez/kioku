import type { Deck } from '@kioku/core'
import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { exportBackup, importBackup } from './backup'
import { applyCsvImport, planCsvImport } from './csv-import'
import type { Ctx } from './ctx'
import { KiokuDb } from './db'
import { createDeck, deleteDeck } from './decks'
import { createNote } from './notes'
import { ackOutbox, captureSuppressed, enqueueAll, listOutbox } from './outbox'
import { reviewCard } from './review'
import { saveSettings } from './settings'
import { createTestCtx } from './test-utils'

const deck = (id: string, name = 'D'): Deck => ({
  id,
  userId: 'local',
  name,
  updatedAt: 1,
  deletedAt: null,
})

/** Chaves `tabela:id` da fila, em ordem. */
async function keys(ctx: Ctx): Promise<string[]> {
  return (await listOutbox(ctx, 10_000)).map((r) => `${r.table}:${r.id}`)
}

async function clearOutbox(ctx: Ctx): Promise<void> {
  await ackOutbox(ctx, await listOutbox(ctx, 10_000))
}

async function noteWithCard(ctx: Ctx, deckId: string) {
  const note = await createNote(ctx, { deckId, type: 'basico', front: 'f', back: 'v', tags: [] })
  const card = (await ctx.db.cardState.where('noteId').equals(note.id).toArray())[0]
  if (!card) throw new Error('nota sem cartão')
  return { note, cardId: card.id }
}

describe('captura na outbox pelos serviços', () => {
  it('createDeck e createNote enfileiram baralho e nota, em ordem de inserção', async () => {
    const ctx = createTestCtx()
    const d = await createDeck(ctx, 'Bio')
    const { note } = await noteWithCard(ctx, d.id)
    const rows = await listOutbox(ctx, 100)
    expect(rows.map((r) => [r.table, r.id])).toEqual([
      ['decks', d.id],
      ['notes', note.id],
    ])
    expect(rows[0]?.key).toBe(`decks:${d.id}`)
    expect(rows[1]?.key).toBe(`notes:${note.id}`)
  })

  it('listOutbox respeita o limite', async () => {
    const ctx = createTestCtx()
    const a = await createDeck(ctx, 'A')
    await createDeck(ctx, 'B')
    expect((await listOutbox(ctx, 1)).map((r) => r.id)).toEqual([a.id])
  })

  it('saveSettings enfileira settings com id "local"', async () => {
    const ctx = createTestCtx()
    await saveSettings(ctx, { newPerDay: 5 })
    expect(await keys(ctx)).toEqual(['settings:local'])
  })

  it('reviewCard enfileira o ReviewLog e, quando a meta fecha, o DayMark', async () => {
    const ctx = createTestCtx()
    await saveSettings(ctx, { dailyGoal: { target: 1, orClearDue: false } })
    const d = await createDeck(ctx, 'Bio')
    const { cardId } = await noteWithCard(ctx, d.id)
    await clearOutbox(ctx)

    const { log, dayMark } = await reviewCard(ctx, cardId, 3, 1000)
    expect(dayMark).not.toBeNull()
    expect((await keys(ctx)).sort()).toEqual(
      [`reviewLogs:${log.id}`, `dayMarks:${dayMark?.id}`].sort(),
    )
  })

  it('deleteDeck enfileira o baralho e as notas apagadas em cascata', async () => {
    const ctx = createTestCtx()
    const d = await createDeck(ctx, 'Bio')
    const { note: n1 } = await noteWithCard(ctx, d.id)
    const { note: n2 } = await noteWithCard(ctx, d.id)
    await clearOutbox(ctx)

    await deleteDeck(ctx, d.id)
    expect((await keys(ctx)).sort()).toEqual(
      [`decks:${d.id}`, `notes:${n1.id}`, `notes:${n2.id}`].sort(),
    )
  })

  it('importBackup enfileira o que gravou e nada de cardState', async () => {
    const src = createTestCtx()
    await saveSettings(src, { dailyGoal: { target: 1, orClearDue: false } })
    const d = await createDeck(src, 'Bio')
    const { note, cardId } = await noteWithCard(src, d.id)
    const { log, dayMark } = await reviewCard(src, cardId, 3, 1000)
    const backup = await exportBackup(src)

    const ctx = createTestCtx()
    await importBackup(ctx, JSON.parse(JSON.stringify(backup)))
    expect((await keys(ctx)).sort()).toEqual(
      [
        `decks:${d.id}`,
        `notes:${note.id}`,
        `reviewLogs:${log.id}`,
        `dayMarks:${dayMark?.id}`,
        'settings:local',
      ].sort(),
    )
    expect(await ctx.db.cardState.count()).toBeGreaterThan(0)
  })

  it('applyCsvImport enfileira baralhos e notas criados e nada de cardState', async () => {
    const ctx = createTestCtx()
    const csv = ['frente;verso;tipo;baralho;etiquetas', 'a;b;basico;Bio;', 'c;d;basico;Bio;'].join(
      '\n',
    )
    const plan = await planCsvImport(ctx, csv, { defaultDeckName: 'Geral', duplicates: 'skip' })
    await applyCsvImport(ctx, plan)
    const decks = await ctx.db.decks.toArray()
    const notes = await ctx.db.notes.toArray()
    expect(decks).toHaveLength(1)
    expect(notes).toHaveLength(2)
    expect((await keys(ctx)).sort()).toEqual(
      [...decks.map((x) => `decks:${x.id}`), ...notes.map((x) => `notes:${x.id}`)].sort(),
    )
  })
})

describe('mecânica da outbox', () => {
  it('duas gravações do mesmo registro dão uma linha com n maior', async () => {
    const ctx = createTestCtx()
    await ctx.db.decks.put(deck('d1'))
    const [first] = await listOutbox(ctx, 10)
    await ctx.db.decks.put(deck('d1', 'Outro'))
    const rows = await listOutbox(ctx, 10)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.key).toBe('decks:d1')
    expect(rows[0]?.n).toBeGreaterThan(first?.n ?? Number.POSITIVE_INFINITY)
  })

  it('ackOutbox não remove com n desatualizado e remove com n igual', async () => {
    const ctx = createTestCtx()
    await ctx.db.decks.put(deck('d1'))
    const sent = await listOutbox(ctx, 10)
    await ctx.db.decks.put(deck('d1', 'Editado durante o voo'))
    await ackOutbox(ctx, sent)
    const left = await listOutbox(ctx, 10)
    expect(left.map((r) => r.key)).toEqual(['decks:d1'])

    await ackOutbox(ctx, left)
    expect(await listOutbox(ctx, 10)).toEqual([])
  })

  it('escrita implícita, transação explícita multi-tabela e bulkPut capturam', async () => {
    const ctx = createTestCtx()
    const { db } = ctx
    await db.decks.put(deck('solto'))
    await db.transaction('rw', [db.decks, db.settings], async () => {
      await db.decks.put(deck('tx'))
      await saveSettings(ctx, { newPerDay: 3 })
    })
    await db.decks.bulkPut([deck('b1'), deck('b2')])
    expect(await keys(ctx)).toEqual([
      'decks:solto',
      'decks:tx',
      'settings:local',
      'decks:b1',
      'decks:b2',
    ])
  })

  it('exclusões (delete e clear) também capturam', async () => {
    const ctx = createTestCtx()
    await ctx.db.decks.bulkPut([deck('a'), deck('b'), deck('c')])
    await clearOutbox(ctx)
    await ctx.db.decks.delete('a')
    await ctx.db.decks.clear()
    expect(await keys(ctx)).toEqual(['decks:a', 'decks:b', 'decks:c'])
  })

  it('cardState e meta não entram na fila', async () => {
    const ctx = createTestCtx()
    await ctx.db.meta.put({ key: 'x', value: 1 })
    expect(await keys(ctx)).toEqual([])
  })

  it('escrita direta em cardState (put, update e delete) não é capturada', async () => {
    const ctx = createTestCtx()
    const d = await createDeck(ctx, 'D')
    const { cardId } = await noteWithCard(ctx, d.id)
    await clearOutbox(ctx)
    const card = await ctx.db.cardState.get(cardId)
    if (!card) throw new Error('sem cartão')
    await ctx.db.cardState.put({ ...card, due: card.due + 1 })
    await ctx.db.cardState.update(cardId, { active: false })
    await ctx.db.cardState.delete(cardId)
    expect(await keys(ctx)).toEqual([])
  })

  it('transação do usuário abortada não deixa linhas na fila nem dados', async () => {
    const ctx = createTestCtx()
    const { db } = ctx
    await expect(
      db.transaction('rw', [db.decks, db.settings], async () => {
        await db.decks.put(deck('vai-sumir'))
        await saveSettings(ctx, { newPerDay: 3 })
        throw new Error('aborta')
      }),
    ).rejects.toThrow('aborta')
    expect(await keys(ctx)).toEqual([])
    expect(await db.decks.get('vai-sumir')).toBeUndefined()
    expect(await db.settings.count()).toBe(0)
  })

  it('captureSuppressed não enfileira o que grava dentro, mas uma gravação concorrente de fora enfileira', async () => {
    const ctx = createTestCtx()
    const { db } = ctx
    const inside = captureSuppressed(db, async () => {
      await db.decks.put(deck('dentro'))
      await db.transaction('rw', [db.notes, db.decks], async () => {
        await db.decks.put(deck('dentro-aninhado'))
      })
      return 42
    })
    const outside = db.decks.put(deck('fora'))
    expect(await inside).toBe(42)
    await outside
    expect(await keys(ctx)).toEqual(['decks:fora'])
    expect((await db.decks.toArray()).map((d) => d.id).sort()).toEqual(
      ['dentro', 'dentro-aninhado', 'fora'].sort(),
    )
    // Depois de sair, a captura volta.
    await db.decks.put(deck('depois'))
    expect(await keys(ctx)).toEqual(['decks:fora', 'decks:depois'])
  })

  it('enqueueAll enfileira os cinco tipos', async () => {
    const ctx = createTestCtx()
    await saveSettings(ctx, { dailyGoal: { target: 1, orClearDue: false } })
    const d = await createDeck(ctx, 'Bio')
    const { note, cardId } = await noteWithCard(ctx, d.id)
    const { log, dayMark } = await reviewCard(ctx, cardId, 3, 1000)
    await clearOutbox(ctx)

    await enqueueAll(ctx)
    expect((await keys(ctx)).sort()).toEqual(
      [
        `decks:${d.id}`,
        `notes:${note.id}`,
        `reviewLogs:${log.id}`,
        `dayMarks:${dayMark?.id}`,
        'settings:local',
      ].sort(),
    )
  })
})

describe('migração v1 → v2', () => {
  it('abrir um banco criado só com o schema v1 preserva os dados e ganha a outbox', async () => {
    const name = 'kioku-migracao-v1'
    const v1 = new Dexie(name)
    v1.version(1).stores({
      decks: 'id',
      notes: 'id, deckId',
      reviewLogs: 'id, cardId, studyDay',
      dayMarks: 'id, studyDay',
      settings: 'userId',
      cardState: 'id, noteId, deckId, due',
      meta: 'key',
    })
    await v1.table('decks').put(deck('antigo'))
    await v1.table('meta').put({ key: 'k', value: 'v' })
    v1.close()

    const db = new KiokuDb(name)
    const ctx: Ctx = { db, now: () => 0 }
    expect(await db.decks.toArray()).toEqual([deck('antigo')])
    expect(await db.meta.get('k')).toEqual({ key: 'k', value: 'v' })
    expect(await listOutbox(ctx, 10)).toEqual([])
    await db.decks.put(deck('novo'))
    expect(await keys(ctx)).toEqual(['decks:novo'])
    db.close()
  })
})
