import type { SyncChanges, SyncRequest, SyncResponse } from '@kioku/core'
import { describe, expect, it, vi } from 'vitest'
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
  /** Ids que o servidor recusa com 400 (`rejected`), como o zod faria com um registro inválido. */
  readonly rejectIds = new Set<string>()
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
      const ids = [
        ...req.changes.decks,
        ...req.changes.notes,
        ...req.changes.reviewLogs,
        ...req.changes.dayMarks,
      ].map((r) => r.id)
      if (req.changes.settings !== null) ids.push('settings')
      if (ids.some((id) => this.rejectIds.has(id))) throw new SyncError('rejected')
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

const logs = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `log-${i}`,
    userId: 'local',
    cardId: 'c',
    rating: 3 as const,
    reviewedAt: i,
    durationMs: 1,
    studyDay: '2026-01-05',
  }))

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

  it('envia a conta vinculada em todo pedido', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    await ctx.db.reviewLogs.bulkPut(logs(5))
    await syncOnce(ctx, server, { batchSize: 2 })
    expect(server.calls.length).toBeGreaterThan(1)
    expect(server.calls.every((c) => c.accountId === 'a')).toBe(true)
  })

  it('rejected (400) divide o lote e isola só o registro recusado, sem perder os bons', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    await ctx.db.reviewLogs.bulkPut(logs(10))
    server.rejectIds.add('log-5')
    const res = await syncOnce(ctx, server, { batchSize: 8 })
    expect(res.pushed).toBe(9)
    expect([...server.reviewLogs.keys()].sort()).toEqual(
      logs(10)
        .map((l) => l.id)
        .filter((id) => id !== 'log-5')
        .sort(),
    )
    expect(server.duplicates).toBe(0)
    // 8 → recusado; 4 aceitos; 4 → recusado; 2 → recusado; 1 → isolado; o resto volta ao lote cheio
    expect(server.calls.length).toBeLessThanOrEqual(8)
    const state = await getSyncState(ctx)
    expect(state.pending).toBe(0)
    expect(state.rejectedCount).toBe(1)
    const rejected = (await ctx.db.meta.get('rejected'))?.value
    expect(rejected).toEqual([{ table: 'reviewLogs', id: 'log-5', at: ctx.now() }])
    // o registro continua na tabela local
    expect(await ctx.db.reviewLogs.get('log-5')).toBeDefined()
    // ciclo seguinte não reenvia o isolado
    server.calls.length = 0
    await syncOnce(ctx, server)
    expect(server.calls.flatMap((c) => c.changes.reviewLogs)).toEqual([])
  })

  it('vários registros recusados: todos isolados, laço termina', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    await ctx.db.reviewLogs.bulkPut(logs(7))
    for (const id of ['log-0', 'log-3', 'log-6']) server.rejectIds.add(id)
    let calls = 0
    const realSync = server.sync.bind(server)
    server.sync = async (req) => {
      calls += 1
      if (calls > 50) throw new Error('laço infinito')
      return realSync(req)
    }
    const res = await syncOnce(ctx, server, { batchSize: 4 })
    expect(res.pushed).toBe(4)
    expect(server.reviewLogs.size).toBe(4)
    const state = await getSyncState(ctx)
    expect(state.pending).toBe(0)
    expect(state.rejectedCount).toBe(3)
  })

  it('settings recusado também é isolado', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    await seedNote(ctx)
    await ctx.db.settings.put({
      userId: 'local',
      timezone: 'UTC',
      dayRolloverHour: 4,
      dailyGoal: { target: 20, orClearDue: true },
      targetRetention: 0.9,
      newPerDay: 3_000_000_000,
      fsrsParams: null,
      reminderAt: null,
      updatedAt: 1,
    })
    server.rejectIds.add('settings')
    await syncOnce(ctx, server)
    expect(server.decks.size).toBe(1)
    expect(server.notes.size).toBe(1)
    const state = await getSyncState(ctx)
    expect(state.pending).toBe(0)
    expect(state.rejectedCount).toBe(1)
    expect((await ctx.db.meta.get('rejected'))?.value).toMatchObject([
      { table: 'settings', id: 'local' },
    ])
  })

  it('registro isolado que depois sobe com sucesso sai da lista de recusados', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    const { n } = await seedNote(ctx)
    server.rejectIds.add(n.id)
    await syncOnce(ctx, server)
    expect((await getSyncState(ctx)).rejectedCount).toBe(1)
    server.rejectIds.clear()
    ctx.advance(1000)
    await updateNote(ctx, n.id, { front: 'corrigida' })
    await syncOnce(ctx, server)
    expect(server.notes.get(n.id)).toMatchObject({ front: 'corrigida' })
    expect((await getSyncState(ctx)).rejectedCount).toBe(0)
  })

  it('400 em TODO pedido (corpo inteiro recusado): vira server e não isola nada', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    await ctx.db.reviewLogs.bulkPut(logs(10))
    let calls = 0
    server.sync = async () => {
      calls += 1
      if (calls > 50) throw new Error('laço infinito')
      throw new SyncError('rejected')
    }
    const err = await syncOnce(ctx, server, { batchSize: 8 }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(SyncError)
    expect(err).toMatchObject({ code: 'server' })
    const state = await getSyncState(ctx)
    expect(state.pending).toBe(10)
    expect(state.rejectedCount).toBe(0)
    expect(await ctx.db.meta.get('rejected')).toBeUndefined()
    // 8 → 4 → 2 → 1 recusados e a sonda sem push também recusada
    expect(calls).toBe(5)
  })

  it('isolado um registro, a sonda sem push falha: nada é isolado e o erro sobe', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    await ctx.db.reviewLogs.bulkPut(logs(2))
    const realSync = server.sync.bind(server)
    const probes: SyncRequest[] = []
    server.sync = async (req) => {
      const empty =
        req.changes.reviewLogs.length === 0 &&
        req.changes.decks.length === 0 &&
        req.changes.notes.length === 0 &&
        req.changes.dayMarks.length === 0 &&
        req.changes.settings === null
      if (empty) {
        probes.push(structuredClone(req))
        throw new SyncError('network')
      }
      if (req.changes.reviewLogs.some((l) => l.id === 'log-0')) throw new SyncError('rejected')
      return realSync(req)
    }
    await expect(syncOnce(ctx, server, { batchSize: 2 })).rejects.toMatchObject({
      code: 'network',
    })
    expect(probes).toHaveLength(1)
    expect(probes[0]).toMatchObject({ accountId: 'a', cursor: 0 })
    const state = await getSyncState(ctx)
    expect(state.rejectedCount).toBe(0)
    expect(state.pending).toBe(2)
  })

  it('linha órfã num lote de 1 nunca é isolada por um 400', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    const d = await createDeck(ctx, 'some')
    await ctx.db.decks.delete(d.id)
    server.failWith = new SyncError('rejected')
    await expect(syncOnce(ctx, server, { batchSize: 1 })).rejects.toMatchObject({ code: 'server' })
    expect((await getSyncState(ctx)).rejectedCount).toBe(0)
    expect(await ctx.db.meta.get('rejected')).toBeUndefined()
  })

  it('falha do rebuild no fim não troca o erro original do ciclo', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    server.pages = [
      { ...empty(), decks: [{ id: 'x', name: 'x', updatedAt: 5, deletedAt: null }] },
      empty(),
    ]
    const realSync = server.sync.bind(server)
    let n = 0
    server.sync = async (req) => {
      n += 1
      if (n === 2) throw new SyncError('network')
      return realSync(req)
    }
    const spy = vi.spyOn(ctx.db.cardState, 'clear').mockRejectedValue(new Error('idb'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(syncOnce(ctx, server)).rejects.toMatchObject({ code: 'network' })
    expect(spy).toHaveBeenCalled()
    expect(log).toHaveBeenCalledWith('rebuildCardState falhou', 'Error')
    spy.mockRestore()
    log.mockRestore()
  })

  it('rejected num pedido sem push (só pull) vira server, sem isolar nada', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    await ctx.db.meta.put({ key: 'accountId', value: 'a' })
    server.failWith = new SyncError('rejected')
    await expect(syncOnce(ctx, server)).rejects.toMatchObject({ code: 'server' })
    expect((await getSyncState(ctx)).rejectedCount).toBe(0)
  })

  it('clearLocalData entre a resposta e o apply: aborta sem aplicar nem confirmar', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    await seedNote(ctx)
    server.pages = [
      { ...empty(), decks: [{ id: 'remoto', name: 'r', updatedAt: 5, deletedAt: null }] },
    ]
    server.onSync = async () => {
      server.onSync = null
      await clearLocalData(ctx)
    }
    await expect(syncOnce(ctx, server)).rejects.toMatchObject({ code: 'account_mismatch' })
    expect(await ctx.db.decks.count()).toBe(0)
    expect((await getSyncState(ctx)).accountId).toBeNull()
    expect((await getSyncState(ctx)).cursor).toBe(0)
  })

  it('várias páginas de pull reconstroem cardState uma única vez, no fim do ciclo', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    const page = (id: string): SyncChanges => ({
      ...empty(),
      decks: [{ id: `d-${id}`, name: id, updatedAt: 5, deletedAt: null }],
      notes: [
        {
          id: `n-${id}`,
          deckId: `d-${id}`,
          type: 'basico',
          front: id,
          back: '',
          tags: [],
          createdAt: 5,
          updatedAt: 5,
          deletedAt: null,
        },
      ],
    })
    server.pages = [page('x'), page('y'), page('z')]
    let rebuilds = 0
    const table = ctx.db.cardState
    const clear = table.clear.bind(table)
    table.clear = () => {
      rebuilds += 1
      return clear()
    }
    await syncOnce(ctx, server)
    expect(server.calls).toHaveLength(3)
    expect(rebuilds).toBe(1)
    expect((await ctx.db.cardState.toArray()).map((c) => c.noteId).sort()).toEqual([
      'n-x',
      'n-y',
      'n-z',
    ])
  })

  it('ciclo sem mudanças no pull não reconstrói cardState', async () => {
    const ctx = createTestCtx()
    const server = new FakeServer()
    await ctx.db.meta.put({ key: 'accountId', value: 'a' })
    let rebuilds = 0
    const table = ctx.db.cardState
    const clear = table.clear.bind(table)
    table.clear = () => {
      rebuilds += 1
      return clear()
    }
    await syncOnce(ctx, server)
    expect(rebuilds).toBe(0)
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
