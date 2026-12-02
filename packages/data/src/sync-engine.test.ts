import type { SyncChanges, SyncRequest, SyncResponse } from '@kioku/core'
import { describe, expect, it } from 'vitest'
import type { Ctx } from './ctx'
import { createDeck } from './decks'
import { createNote, updateNote } from './notes'
import { ackOutbox, listOutbox } from './outbox'
import { clearLocalData, collectPush, getSyncState } from './sync'
import { SyncError, type SyncTransport, syncOnce } from './sync-engine'
import { createTestCtx } from './test-utils'

const empty = (): SyncChanges => ({
  decks: [],
  notes: [],
  reviewLogs: [],
  dayMarks: [],
  settings: null,
})

/** Servidor falso em memória: guarda o que recebe e serve páginas por cursor. */
class FakeServer implements SyncTransport {
  accountId = 'a'
  readonly calls: SyncRequest[] = []
  readonly decks = new Map<string, unknown>()
  readonly notes = new Map<string, unknown>()
  readonly reviewLogs = new Map<string, unknown>()
  /** Duplicatas de ReviewLog recebidas. */
  duplicates = 0
  /** Páginas de pull a servir (uma por chamada, na ordem). */
  pages: SyncChanges[] = []
  onSync: (() => Promise<void>) | null = null
  failWith: SyncError | null = null
  responseAccountId: string | null = null
  /** Se definido, força `nextCursor`/`hasMore` da resposta. */
  forceCursor: { nextCursor: number; hasMore: boolean } | null = null
  inFlight = 0
  maxInFlight = 0

  async me() {
    return { accountId: this.accountId }
  }

  async sync(req: SyncRequest): Promise<SyncResponse> {
    this.inFlight += 1
    this.maxInFlight = Math.max(this.maxInFlight, this.inFlight)
    try {
      if (this.failWith) throw this.failWith
      this.calls.push(structuredClone(req))
      await this.onSync?.()
      for (const d of req.changes.decks) this.decks.set(d.id, d)
      for (const n of req.changes.notes) this.notes.set(n.id, n)
      for (const r of req.changes.reviewLogs) {
        if (this.reviewLogs.has(r.id)) this.duplicates += 1
        this.reviewLogs.set(r.id, r)
      }
      const page = this.pages.shift()
      return {
        accountId: this.responseAccountId ?? this.accountId,
        changes: page ?? empty(),
        nextCursor: this.forceCursor?.nextCursor ?? req.cursor + 1,
        hasMore: this.forceCursor?.hasMore ?? this.pages.length > 0,
      }
    } finally {
      this.inFlight -= 1
    }
  }
}

async function seedNote(ctx: Ctx) {
  const d = await createDeck(ctx, 'A')
  const n = await createNote(ctx, {
    deckId: d.id,
    type: 'basico',
    front: 'f',
    back: 'v',
    tags: [],
  })
  return { d, n }
}

describe('syncOnce', () => {
  it('banco sem conta: vincula, sobe tudo e esvazia a fila', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    await seedNote(ctx)
    const res = await syncOnce(ctx, server)
    expect(res.pushed).toBe(2)
    const state = await getSyncState(ctx)
    expect(state.accountId).toBe('a')
    expect(state.pending).toBe(0)
    expect(state.lastSyncAt).toBe(ctx.now())
    expect(server.decks.size).toBe(1)
    expect(server.notes.size).toBe(1)
  })

  it('primeiro sync grande sobe em lotes sem perda nem duplicata', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    await ctx.db.reviewLogs.bulkPut(
      Array.from({ length: 1200 }, (_, i) => ({
        id: `log-${i}`,
        userId: 'local',
        cardId: 'c',
        rating: 3 as const,
        reviewedAt: i,
        durationMs: 1,
        studyDay: '2026-01-05',
      })),
    )
    const res = await syncOnce(ctx, server, { batchSize: 500 })
    expect(res.pushed).toBe(1200)
    expect(server.calls.map((c) => c.changes.reviewLogs.length)).toEqual([500, 500, 200])
    expect(server.reviewLogs.size).toBe(1200)
    expect(server.duplicates).toBe(0)
    expect((await getSyncState(ctx)).pending).toBe(0)
  })

  it('too_large divide o lote ao meio até caber, sem perda nem duplicata', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    await ctx.db.reviewLogs.bulkPut(
      Array.from({ length: 10 }, (_, i) => ({
        id: `log-${i}`,
        userId: 'local',
        cardId: 'c',
        rating: 3 as const,
        reviewedAt: i,
        durationMs: 1,
        studyDay: '2026-01-05',
      })),
    )
    const sizes: number[] = []
    const realSync = server.sync.bind(server)
    server.sync = async (req) => {
      const n = req.changes.reviewLogs.length
      sizes.push(n)
      if (n > 3) throw new SyncError('too_large')
      return realSync(req)
    }
    const res = await syncOnce(ctx, server, { batchSize: 8 })
    // 8 → 4 → 2 recusados/aceito; o lote menor vale até o fim do ciclo.
    expect(sizes).toEqual([8, 4, 2, 2, 2, 2, 2])
    expect(res.pushed).toBe(10)
    expect(server.reviewLogs.size).toBe(10)
    expect(server.duplicates).toBe(0)
    expect((await getSyncState(ctx)).pending).toBe(0)
  })

  it('too_large com lote de 1 registro vira server, sem laço infinito e sem perder a fila', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    await seedNote(ctx)
    let calls = 0
    server.sync = async () => {
      calls += 1
      throw new SyncError('too_large')
    }
    const err = await syncOnce(ctx, server, { batchSize: 4 }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(SyncError)
    expect((err as SyncError).code).toBe('server')
    expect(calls).toBe(3) // 4 → 2 → 1
    expect((await getSyncState(ctx)).pending).toBe(2)
  })

  it('edição durante o voo continua na fila e sobe no sync seguinte', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    const { n } = await seedNote(ctx)
    await syncOnce(ctx, server)
    ctx.advance(1000)
    await updateNote(ctx, n.id, { front: 'v1' })
    server.onSync = async () => {
      server.onSync = null
      ctx.advance(1000)
      await updateNote(ctx, n.id, { front: 'v2' })
    }
    await syncOnce(ctx, server)
    expect((await getSyncState(ctx)).pending).toBe(1)
    await syncOnce(ctx, server)
    expect((await getSyncState(ctx)).pending).toBe(0)
    expect(server.notes.get(n.id)).toMatchObject({ front: 'v2' })
  })

  it('outra conta: não toca em nada; após clearLocalData vincula a nova', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    await seedNote(ctx)
    await syncOnce(ctx, server)
    await createDeck(ctx, 'B')
    const before = await getSyncState(ctx)
    server.accountId = 'b'
    server.calls.length = 0
    await expect(syncOnce(ctx, server)).rejects.toMatchObject({ code: 'account_mismatch' })
    expect(server.calls).toEqual([])
    expect(await getSyncState(ctx)).toEqual(before)
    await clearLocalData(ctx)
    await syncOnce(ctx, server)
    expect((await getSyncState(ctx)).accountId).toBe('b')
  })

  it('res.accountId diferente no meio do laço vira account_mismatch', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    await createDeck(ctx, 'A')
    server.responseAccountId = 'zzz'
    server.pages = [
      { ...empty(), decks: [{ id: 'alheio', name: 'x', updatedAt: 5, deletedAt: null }] },
    ]
    const err = await syncOnce(ctx, server).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(SyncError)
    expect(err).toMatchObject({ code: 'account_mismatch' })
    const state = await getSyncState(ctx)
    expect(state.pending).toBe(1)
    expect(state.lastSyncAt).toBeNull()
    expect(await ctx.db.decks.get('alheio')).toBeUndefined()
  })

  it('servidor com hasMore e nextCursor sem avanço vira server, sem laço infinito', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    await seedNote(ctx)
    server.forceCursor = { nextCursor: 0, hasMore: true }
    const err = await syncOnce(ctx, server).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(SyncError)
    expect(err).toMatchObject({ code: 'server' })
    expect(server.calls).toHaveLength(1)
    expect((await getSyncState(ctx)).lastSyncAt).toBeNull()
  })

  it('nextCursor menor que o atual com hasMore também vira server', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    await ctx.db.meta.put({ key: 'accountId', value: 'a' })
    await ctx.db.meta.put({ key: 'syncCursor', value: 10 })
    server.forceCursor = { nextCursor: 3, hasMore: true }
    await expect(syncOnce(ctx, server)).rejects.toMatchObject({ code: 'server' })
  })

  it('erro de rede propaga e deixa a fila intacta', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    await seedNote(ctx)
    server.failWith = new SyncError('network', 'offline')
    await expect(syncOnce(ctx, server)).rejects.toMatchObject({ code: 'network' })
    const state = await getSyncState(ctx)
    expect(state.pending).toBe(2)
    expect(state.lastSyncAt).toBeNull()
  })

  it('hasMore busca as páginas seguintes com changes vazias', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    const page = (id: string): SyncChanges => ({
      ...empty(),
      decks: [{ id, name: id, updatedAt: 5, deletedAt: null }],
    })
    server.pages = [page('x'), page('y'), page('z')]
    const res = await syncOnce(ctx, server)
    expect(res.pulled).toBe(3)
    expect(server.calls).toHaveLength(3)
    expect(server.calls.slice(1).every((c) => c.changes.decks.length === 0)).toBe(true)
    expect(server.calls.map((c) => c.cursor)).toEqual([0, 1, 2])
    expect(await ctx.db.decks.count()).toBe(3)
  })

  it('lote só de órfãos não encerra o laço antes de esvaziar a fila', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    const ids: string[] = []
    for (let i = 0; i < 3; i++) ids.push((await createDeck(ctx, `D${i}`)).id)
    // os dois mais antigos somem; sobra um deck vivo atrás de um lote só de órfãos
    await ctx.db.decks.bulkDelete(ids.slice(0, 2))
    const res = await syncOnce(ctx, server, { batchSize: 2 })
    expect(res.pushed).toBe(1)
    expect([...server.decks.keys()]).toEqual([ids[2]])
    expect((await getSyncState(ctx)).pending).toBe(0)
  })

  it('chamadas concorrentes na mesma ctx compartilham a execução em andamento', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    await seedNote(ctx)
    const [a, b] = await Promise.all([syncOnce(ctx, server), syncOnce(ctx, server)])
    expect(a).toBe(b)
    expect(server.maxInFlight).toBe(1)
    expect(server.calls).toHaveLength(1)
    // terminada a execução, uma nova chamada roda de novo
    await syncOnce(ctx, server)
    expect(server.calls).toHaveLength(2)
  })
})

describe('collectPush + ackOutbox', () => {
  it('edição feita após collectPush sobrevive ao ack', async () => {
    const ctx = createTestCtx()
    const { n } = await seedNote(ctx)
    const { sent } = await collectPush(ctx, 10)
    ctx.advance(1000)
    await updateNote(ctx, n.id, { front: 'novo' })
    await ackOutbox(ctx, sent)
    expect((await listOutbox(ctx, 10)).map((r) => r.id)).toEqual([n.id])
  })

  it('lote com órfãos e linhas vivas: só os órfãos saem da fila', async () => {
    const ctx = createTestCtx()
    const gone = await createDeck(ctx, 'some')
    const live = await createDeck(ctx, 'fica')
    await ctx.db.decks.delete(gone.id)
    const { sent, changes } = await collectPush(ctx, 10)
    expect(sent.map((r) => r.id)).toEqual([live.id])
    expect(changes.decks.map((d) => d.id)).toEqual([live.id])
    expect((await listOutbox(ctx, 10)).map((r) => r.id)).toEqual([live.id])
  })
})
