import type { ReviewLog, SyncChanges, SyncResponse } from '@kioku/core'
import { describe, expect, it } from 'vitest'
import type { Ctx } from './ctx'
import { createDeck, renameDeck } from './decks'
import { createNote } from './notes'
import { ackOutbox, enqueueAll, listOutbox } from './outbox'
import { saveSettings } from './settings'
import { applyPull, clearLocalData, collectPush, getSyncState } from './sync'
import { SyncError } from './sync-error'
import { createTestCtx } from './test-utils'

const empty = (): SyncChanges => ({
  decks: [],
  notes: [],
  reviewLogs: [],
  dayMarks: [],
  settings: null,
})

const response = (changes: Partial<SyncChanges>, nextCursor = 7): SyncResponse => ({
  accountId: 'acc-1',
  changes: { ...empty(), ...changes },
  nextCursor,
  hasMore: false,
})

const wireDeck = (
  id: string,
  name: string,
  updatedAt: number,
  deletedAt: number | null = null,
) => ({
  id,
  name,
  updatedAt,
  deletedAt,
})

/** Banco já vinculado à conta (`acc-1` por padrão), como o `syncOnce` deixa antes do pull. */
async function linkedCtx(accountId = 'acc-1') {
  const ctx = createTestCtx()
  await ctx.db.meta.put({ key: 'accountId', value: accountId })
  return ctx
}

async function clearOutbox(ctx: Ctx): Promise<void> {
  await ackOutbox(ctx, await listOutbox(ctx, 10_000))
}

describe('collectPush', () => {
  it('respeita o limite e devolve as linhas enviadas', async () => {
    const ctx = createTestCtx()
    await createDeck(ctx, 'A')
    await createDeck(ctx, 'B')
    const { changes, sent } = await collectPush(ctx, 1)
    expect(sent).toHaveLength(1)
    expect(changes.decks).toHaveLength(1)
    expect(changes.decks[0]?.name).toBe('A')
    expect(changes.decks[0]).not.toHaveProperty('userId')
  })

  it('devolve settings sem userId', async () => {
    const ctx = createTestCtx()
    await saveSettings(ctx, { newPerDay: 5 })
    const { changes } = await collectPush(ctx, 10)
    expect(changes.settings?.newPerDay).toBe(5)
    expect(changes.settings).not.toHaveProperty('userId')
  })

  it('descarta de sent e remove da fila a linha cujo registro não existe mais', async () => {
    const ctx = createTestCtx()
    const d = await createDeck(ctx, 'A')
    await ctx.db.decks.delete(d.id)
    const { changes, sent } = await collectPush(ctx, 10)
    expect(sent).toEqual([])
    expect(changes.decks).toEqual([])
    expect(await listOutbox(ctx, 10)).toEqual([])
  })
})

describe('applyPull', () => {
  it('aborta sem aplicar se a conta vinculada não é a da resposta (clearLocalData no meio)', async () => {
    const ctx = await linkedCtx()
    await clearLocalData(ctx)
    const err = await applyPull(ctx, response({ decks: [wireDeck('d', 'A', 5)] })).catch(
      (e: unknown) => e,
    )
    expect(err).toBeInstanceOf(SyncError)
    expect(err).toMatchObject({ code: 'account_mismatch' })
    expect(await ctx.db.decks.count()).toBe(0)
    expect(await ctx.db.meta.get('syncCursor')).toBeUndefined()
  })

  it('aborta se a conta vinculada é outra', async () => {
    const ctx = await linkedCtx('acc-2')
    await expect(
      applyPull(ctx, response({ decks: [wireDeck('d', 'A', 5)] })),
    ).rejects.toMatchObject({ code: 'account_mismatch' })
    expect(await ctx.db.decks.count()).toBe(0)
  })

  it('com rebuild: false não reconstrói cardState', async () => {
    const ctx = await linkedCtx()
    const d = await createDeck(ctx, 'A')
    await clearOutbox(ctx)
    const note = {
      id: 'n',
      deckId: d.id,
      type: 'basico' as const,
      front: 'f',
      back: 'v',
      tags: [],
      createdAt: 5,
      updatedAt: 5,
      deletedAt: null,
    }
    const res = await applyPull(ctx, response({ notes: [note] }), { rebuild: false })
    expect(res.changed).toBe(1)
    expect(await ctx.db.cardState.count()).toBe(0)
  })

  it('registro mais novo substitui o local, reescrevendo userId', async () => {
    const ctx = await linkedCtx()
    const d = await createDeck(ctx, 'Velho')
    const res = await applyPull(
      ctx,
      response({ decks: [wireDeck(d.id, 'Novo', d.updatedAt + 10)] }),
    )
    expect(res.changed).toBe(1)
    expect(await ctx.db.decks.get(d.id)).toMatchObject({ name: 'Novo', userId: 'local' })
  })

  it('registro mais velho não muda nada', async () => {
    const ctx = await linkedCtx()
    const d = await createDeck(ctx, 'Atual')
    const res = await applyPull(
      ctx,
      response({ decks: [wireDeck(d.id, 'Velho', d.updatedAt - 10)] }),
    )
    expect(res.changed).toBe(0)
    expect((await ctx.db.decks.get(d.id))?.name).toBe('Atual')
  })

  it('tombstone do servidor vence edição local', async () => {
    const ctx = await linkedCtx()
    const d = await createDeck(ctx, 'A')
    ctx.advance(1000)
    await renameDeck(ctx, d.id, 'Editado')
    const deletedAt = ctx.now() - 500
    await applyPull(ctx, response({ decks: [wireDeck(d.id, 'A', deletedAt, deletedAt)] }))
    expect((await ctx.db.decks.get(d.id))?.deletedAt).toBe(deletedAt)
  })

  it('ReviewLog novo vira linha local e reconstrói o cardState', async () => {
    const ctx = await linkedCtx()
    const d = await createDeck(ctx, 'A')
    const note = await createNote(ctx, {
      deckId: d.id,
      type: 'basico',
      front: 'f',
      back: 'v',
      tags: [],
    })
    const card = (await ctx.db.cardState.where('noteId').equals(note.id).toArray())[0]
    if (!card) throw new Error('nota sem cartão')
    expect(card.isNew).toBe(true)
    const log: Omit<ReviewLog, 'userId'> = {
      id: 'log-1',
      cardId: card.id,
      rating: 3,
      reviewedAt: ctx.now() + 1000,
      durationMs: 1200,
      studyDay: '2026-01-05',
    }
    const res = await applyPull(ctx, response({ reviewLogs: [log] }))
    expect(res.changed).toBe(1)
    expect(await ctx.db.reviewLogs.get('log-1')).toMatchObject({ userId: 'local', cardId: card.id })
    expect((await ctx.db.cardState.get(card.id))?.isNew).toBe(false)
  })

  it('não deixa nada na fila e grava o cursor', async () => {
    const ctx = await linkedCtx()
    await applyPull(
      ctx,
      response({
        decks: [wireDeck('x', 'X', 5)],
        dayMarks: [{ id: 'dm', studyDay: '2026-01-05', goalMetAt: 9 }],
      }),
    )
    expect(await listOutbox(ctx, 10)).toEqual([])
    expect((await ctx.db.meta.get('syncCursor'))?.value).toBe(7)
  })

  it('settings do servidor viram a linha local', async () => {
    const ctx = await linkedCtx()
    const local = await saveSettings(ctx, { newPerDay: 5 })
    await clearOutbox(ctx)
    const { userId: _u, ...wire } = local
    await applyPull(
      ctx,
      response({ settings: { ...wire, newPerDay: 9, updatedAt: local.updatedAt + 1 } }),
    )
    expect((await ctx.db.settings.get('local'))?.newPerDay).toBe(9)
    expect(await listOutbox(ctx, 10)).toEqual([])
  })

  it('reaplicar a mesma resposta é idempotente', async () => {
    const ctx = await linkedCtx()
    const res = response({ decks: [wireDeck('x', 'X', 5)] })
    expect((await applyPull(ctx, res)).changed).toBe(1)
    expect((await applyPull(ctx, res)).changed).toBe(0)
    expect(await ctx.db.decks.count()).toBe(1)
  })

  it('reaplicar ReviewLogs e DayMarks é idempotente e não mexe na fila', async () => {
    const ctx = await linkedCtx()
    const d = await createDeck(ctx, 'A')
    const note = await createNote(ctx, {
      deckId: d.id,
      type: 'basico',
      front: 'f',
      back: 'v',
      tags: [],
    })
    await clearOutbox(ctx)
    const res = response({
      reviewLogs: [
        {
          id: 'log-1',
          cardId: `${note.id}:0`,
          rating: 3,
          reviewedAt: ctx.now() + 1000,
          durationMs: 1200,
          studyDay: '2026-01-05',
        },
      ],
      dayMarks: [{ id: 'dm', studyDay: '2026-01-05', goalMetAt: 9 }],
    })
    expect((await applyPull(ctx, res)).changed).toBe(2)
    const card = await ctx.db.cardState.get(`${note.id}:0`)
    expect((await applyPull(ctx, res)).changed).toBe(0)
    expect(await ctx.db.reviewLogs.count()).toBe(1)
    expect(await ctx.db.dayMarks.count()).toBe(1)
    expect(await ctx.db.cardState.get(`${note.id}:0`)).toEqual(card)
    expect(await listOutbox(ctx, 10)).toEqual([])
  })
})

describe('getSyncState e clearLocalData', () => {
  it('estado padrão: sem conta, cursor 0, nada pendente', async () => {
    const ctx = createTestCtx()
    expect(await getSyncState(ctx)).toEqual({
      accountId: null,
      cursor: 0,
      lastSyncAt: null,
      pending: 0,
      rejectedCount: 0,
    })
  })

  it('lê meta e conta a fila', async () => {
    const ctx = createTestCtx()
    await createDeck(ctx, 'A')
    await ctx.db.meta.bulkPut([
      { key: 'accountId', value: 'acc-1' },
      { key: 'syncCursor', value: 3 },
      { key: 'lastSyncAt', value: 99 },
      {
        key: 'rejected',
        value: [
          { table: 'decks', id: 'x', at: 1 },
          { table: 'notes', id: 'y', at: 2 },
        ],
      },
    ])
    expect(await getSyncState(ctx)).toEqual({
      accountId: 'acc-1',
      cursor: 3,
      lastSyncAt: 99,
      pending: 1,
      rejectedCount: 2,
    })
  })

  it('clearLocalData zera tudo e preserva deviceId', async () => {
    const ctx = createTestCtx()
    const d = await createDeck(ctx, 'A')
    await createNote(ctx, { deckId: d.id, type: 'basico', front: 'f', back: 'v', tags: [] })
    await saveSettings(ctx, { newPerDay: 5 })
    await enqueueAll(ctx)
    await ctx.db.meta.bulkPut([
      { key: 'deviceId', value: 'dev-1' },
      { key: 'accountId', value: 'acc-1' },
      { key: 'syncCursor', value: 3 },
      { key: 'lastSyncAt', value: 99 },
      { key: 'rejected', value: [{ table: 'decks', id: 'x', at: 1 }] },
    ])
    await clearLocalData(ctx)
    for (const t of ctx.db.tables) {
      if (t.name !== 'meta') expect(await t.count(), t.name).toBe(0)
    }
    expect((await ctx.db.meta.toArray()).map((m) => m.key)).toEqual(['deviceId'])
  })
})
