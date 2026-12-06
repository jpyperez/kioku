import {
  canonicalStringify,
  type DayMark,
  type Deck,
  type Note,
  type ReviewLog,
  type Settings,
  type SyncChanges,
  type SyncResponse,
  type Wire,
} from '@kioku/core'
import { sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { createTestApp } from '../../test/harness'
import { applySync } from './handler'

type Client = { id: string; fetch(path: string, init?: RequestInit): Promise<Response> }

/** Corpo com a conta vinculada do cliente (`accountId`), a menos que o teste já traga uma. */
const withAccount = (body: unknown, accountId: string): unknown =>
  typeof body === 'object' && body !== null && !Array.isArray(body) && !('accountId' in body)
    ? { accountId, ...body }
    : body

const empty = (): SyncChanges => ({
  decks: [],
  notes: [],
  reviewLogs: [],
  dayMarks: [],
  settings: null,
})

const deck = (id: string, over: Partial<Wire<Deck>> = {}): Wire<Deck> => ({
  id,
  name: `Baralho ${id}`,
  position: null,
  scratchpad: null,
  updatedAt: 1_000,
  deletedAt: null,
  ...over,
})

const note = (id: string, over: Partial<Wire<Note>> = {}): Wire<Note> => ({
  id,
  deckId: 'd1',
  type: 'basico',
  front: `frente ${id}`,
  back: `verso ${id}`,
  tags: ['a', 'b'],
  createdAt: 1_000,
  updatedAt: 1_000,
  deletedAt: null,
  ...over,
})

const log = (id: string, over: Partial<Wire<ReviewLog>> = {}): Wire<ReviewLog> => ({
  id,
  cardId: 'n1:0',
  rating: 3,
  reviewedAt: 2_000,
  durationMs: 4_500,
  studyDay: '2026-12-01',
  ...over,
})

const mark = (id: string, over: Partial<Wire<DayMark>> = {}): Wire<DayMark> => ({
  id,
  studyDay: '2026-12-01',
  goalMetAt: 3_000,
  ...over,
})

const settings = (over: Partial<Wire<Settings>> = {}): Wire<Settings> => ({
  timezone: 'America/Sao_Paulo',
  dayRolloverHour: 4,
  dailyGoal: { target: 20, orClearDue: true },
  targetRetention: 0.9,
  newPerDay: 20,
  fsrsParams: [0.1, 1.25, 3.3],
  reminderAt: '08:30',
  updatedAt: 1_000,
  ...over,
})

function post(client: Client, body: unknown): Promise<Response> {
  return client.fetch('/api/sync', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(withAccount(body, client.id)),
  })
}

async function sync(
  client: Client,
  cursor: number,
  changes: Partial<SyncChanges> = {},
): Promise<SyncResponse> {
  const res = await post(client, { cursor, changes: { ...empty(), ...changes } })
  expect(res.status).toBe(200)
  return (await res.json()) as SyncResponse
}

type SeqRow = { t: string; id: string; seq: string | number }

async function seqs(
  db: Awaited<ReturnType<typeof createTestApp>>['db'],
  userId: string,
): Promise<{ t: string; id: string; seq: number }[]> {
  const r = await db.execute(sql`
    select 'decks' as t, id, seq from decks where user_id = ${userId}
    union all select 'notes', id, seq from notes where user_id = ${userId}
    union all select 'review_logs', id, seq from review_logs where user_id = ${userId}
    union all select 'day_marks', id, seq from day_marks where user_id = ${userId}
    union all select 'settings', user_id, seq from settings where user_id = ${userId}
    order by seq`)
  // `Db` é genérico sobre o driver: o resultado cru do PGlite traz `rows`.
  return (r as unknown as { rows: SeqRow[] }).rows.map((x) => ({
    t: x.t,
    id: x.id,
    seq: Number(x.seq),
  }))
}

describe('POST /api/sync', () => {
  it('sem login responde 401', async () => {
    const { app } = await createTestApp()
    const res = await app.request('/api/sync', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cursor: 0, changes: empty() }),
    })
    expect(res.status).toBe(401)
  })

  it('push de baralho e nota aparece no pull seguinte com seq crescente', async () => {
    const { asUser, db } = await createTestApp()
    const u1 = asUser('u1')
    const d = deck('d1')
    const n = note('n1')

    const first = await sync(u1, 0, { decks: [d], notes: [n] })
    expect(first.accountId).toBe('u1')
    expect(first.changes).toEqual({ ...empty(), decks: [d], notes: [n] })
    expect(first.hasMore).toBe(false)

    const rows = await seqs(db, 'u1')
    expect(rows.map((r) => r.t)).toEqual(['decks', 'notes'])
    const [dRow, nRow] = rows
    expect(dRow?.seq).toBeGreaterThan(0)
    expect(nRow?.seq).toBeGreaterThan(dRow?.seq ?? Number.POSITIVE_INFINITY)
    expect(first.nextCursor).toBe(nRow?.seq)

    // Pull de outro aparelho, do zero.
    const fresh = await sync(u1, 0)
    expect(fresh).toEqual({
      accountId: 'u1',
      changes: { ...empty(), decks: [d], notes: [n] },
      nextCursor: nRow?.seq,
      hasMore: false,
    })

    // Pull a partir do cursor: nada novo, cursor parado.
    const after = await sync(u1, first.nextCursor)
    expect(after).toEqual({
      accountId: 'u1',
      changes: empty(),
      nextCursor: first.nextCursor,
      hasMore: false,
    })
  })

  it('devolve todas as tabelas, inclusive settings, sem userId nem seq', async () => {
    const { asUser } = await createTestApp()
    const u1 = asUser('u1')
    const pushed: SyncChanges = {
      decks: [deck('d1')],
      notes: [note('n1')],
      reviewLogs: [log('r1')],
      dayMarks: [mark('m1')],
      settings: settings(),
    }
    await sync(u1, 0, pushed)
    const res = await sync(u1, 0)
    expect(res.changes).toEqual(pushed)
  })

  it('posição do baralho vai e volta; cliente antigo (sem position) vale como nula', async () => {
    const { asUser } = await createTestApp()
    const u1 = asUser('u1')
    await sync(u1, 0, { decks: [deck('d1', { position: 2 }), deck('d2', { position: 0 })] })
    // cliente antigo: o JSON não traz a chave `position`
    const { position: _omitida, ...antigo } = deck('d3')
    const res = await post(u1, { cursor: 0, changes: { ...empty(), decks: [antigo] } })
    expect(res.status).toBe(200)
    const pulled = await sync(u1, 0)
    const byId = Object.fromEntries(pulled.changes.decks.map((d) => [d.id, d.position]))
    expect(byId).toEqual({ d1: 2, d2: 0, d3: null })
  })

  it('rascunho do baralho vai e volta; cliente antigo (sem scratchpad) vale como nulo', async () => {
    const { asUser } = await createTestApp()
    const u1 = asUser('u1')
    await sync(u1, 0, {
      decks: [deck('d1', { scratchpad: 'reverse' }), deck('d2', { scratchpad: 'always' })],
    })
    const { scratchpad: _omitida, ...antigo } = deck('d3')
    const res = await post(u1, { cursor: 0, changes: { ...empty(), decks: [antigo] } })
    expect(res.status).toBe(200)
    const pulled = await sync(u1, 0)
    const byId = Object.fromEntries(pulled.changes.decks.map((d) => [d.id, d.scratchpad]))
    expect(byId).toEqual({ d1: 'reverse', d2: 'always', d3: null })
  })

  it('posição inválida é recusada com 400', async () => {
    const { asUser } = await createTestApp()
    const u1 = asUser('u1')
    for (const position of [-1, 1.5, 2_147_483_648]) {
      const res = await post(u1, {
        cursor: 0,
        changes: { ...empty(), decks: [deck('d1', { position })] },
      })
      expect(res.status).toBe(400)
    }
  })

  it('reenviar o mesmo lote não consome seq novo', async () => {
    const { asUser, db } = await createTestApp()
    const u1 = asUser('u1')
    const batch: SyncChanges = {
      decks: [deck('d1')],
      notes: [note('n1')],
      reviewLogs: [log('r1')],
      dayMarks: [mark('m1')],
      settings: settings(),
    }
    const first = await sync(u1, 0, batch)
    const before = await seqs(db, 'u1')
    expect(before).toHaveLength(5)

    const again = await sync(u1, first.nextCursor, batch)
    expect(again.changes).toEqual(empty())
    expect(again.nextCursor).toBe(first.nextCursor)
    expect(await seqs(db, 'u1')).toEqual(before)
  })

  it('LWW: o mais novo vence em qualquer ordem de chegada', async () => {
    const older = deck('d1', { name: 'velho', updatedAt: 1_000 })
    const newer = deck('d1', { name: 'novo', updatedAt: 2_000 })
    const olderS = settings({ newPerDay: 5, updatedAt: 1_000 })
    const newerS = settings({ newPerDay: 50, updatedAt: 2_000 })

    for (const [a, b, sa, sb] of [
      [older, newer, olderS, newerS],
      [newer, older, newerS, olderS],
    ] as const) {
      const { asUser } = await createTestApp()
      const u1 = asUser('u1')
      await sync(u1, 0, { decks: [a], settings: sa })
      await sync(u1, 0, { decks: [b], settings: sb })
      const res = await sync(u1, 0)
      expect(res.changes.decks).toEqual([newer])
      expect(res.changes.settings).toEqual(newerS)
    }
  })

  it('chegada de versão mais velha não consome seq nem volta no pull', async () => {
    const { asUser } = await createTestApp()
    const u1 = asUser('u1')
    const first = await sync(u1, 0, { notes: [note('n1', { updatedAt: 2_000 })] })
    const res = await sync(u1, first.nextCursor, {
      notes: [note('n1', { front: 'antigo', updatedAt: 1_000 })],
    })
    expect(res.changes).toEqual(empty())
    expect(res.nextCursor).toBe(first.nextCursor)
  })

  it('tombstone vence edição mais nova', async () => {
    const { asUser } = await createTestApp()
    const u1 = asUser('u1')
    const tomb = note('n1', { updatedAt: 1_000, deletedAt: 1_000 })
    await sync(u1, 0, { notes: [tomb] })
    await sync(u1, 0, { notes: [note('n1', { front: 'editado', updatedAt: 9_000 })] })
    const res = await sync(u1, 0)
    expect(res.changes.notes).toEqual([tomb])
  })

  it('tombstone vence em qualquer ordem de chegada (tombstone antes da edição mais nova)', async () => {
    const { asUser } = await createTestApp()
    const u1 = asUser('u1')
    const tomb = deck('d1', { updatedAt: 1_000, deletedAt: 1_000 })
    await sync(u1, 0, { decks: [deck('d1', { name: 'editado', updatedAt: 9_000 })] })
    await sync(u1, 0, { decks: [tomb] })
    const res = await sync(u1, 0)
    expect(res.changes.decks).toEqual([tomb])
  })

  it('empate de updatedAt em baralho e nota: fica o de maior serialização canônica, em qualquer ordem', async () => {
    const dA = deck('d1', { name: 'a', updatedAt: 5_000 })
    const dB = deck('d1', { name: 'b', updatedAt: 5_000 })
    const nA = note('n1', { front: 'a', updatedAt: 5_000 })
    const nB = note('n1', { front: 'b', updatedAt: 5_000 })
    const dWin = canonicalStringify(dA) > canonicalStringify(dB) ? dA : dB
    const nWin = canonicalStringify(nA) > canonicalStringify(nB) ? nA : nB

    for (const flip of [false, true]) {
      const { asUser } = await createTestApp()
      const u1 = asUser('u1')
      await sync(u1, 0, { decks: [flip ? dB : dA], notes: [flip ? nB : nA] })
      await sync(u1, 0, { decks: [flip ? dA : dB], notes: [flip ? nA : nB] })
      const res = await sync(u1, 0)
      expect(res.changes.decks).toEqual([dWin])
      expect(res.changes.notes).toEqual([nWin])
    }
  })

  it('ReviewLog com mesmo id e conteúdo diferente: fica o de maior serialização canônica', async () => {
    const a = log('r1', { rating: 1 })
    const b = log('r1', { rating: 4 })
    const winner = canonicalStringify(a) > canonicalStringify(b) ? a : b
    expect(winner).toBe(b)

    for (const [x, y] of [
      [a, b],
      [b, a],
    ] as const) {
      const { asUser } = await createTestApp()
      const u1 = asUser('u1')
      await sync(u1, 0, { reviewLogs: [x] })
      await sync(u1, 0, { reviewLogs: [y] })
      const res = await sync(u1, 0)
      expect(res.changes.reviewLogs).toEqual([winner])
    }
  })

  it('DayMarks distintos no mesmo studyDay ficam os dois', async () => {
    const { asUser } = await createTestApp()
    const u1 = asUser('u1')
    const m1 = mark('m1', { goalMetAt: 3_000 })
    const m2 = mark('m2', { goalMetAt: 4_000 })
    await sync(u1, 0, { dayMarks: [m1] })
    await sync(u1, 0, { dayMarks: [m2] })
    const res = await sync(u1, 0)
    expect(res.changes.dayMarks).toEqual([m1, m2])
  })

  it('paginação: pageSize 2 com 5 linhas dá 3 páginas sem repetir nem pular', async () => {
    const { asUser, db } = await createTestApp()
    const u1 = asUser('u1')
    // Intercala tabelas para a ordem por seq atravessar tabelas.
    await sync(u1, 0, { decks: [deck('d1')] })
    await sync(u1, 0, { notes: [note('n1')] })
    await sync(u1, 0, { decks: [deck('d2')] })
    await sync(u1, 0, { reviewLogs: [log('r1')] })
    await sync(u1, 0, { notes: [note('n2')] })
    const all = await seqs(db, 'u1')
    expect(all.map((r) => r.id)).toEqual(['d1', 'n1', 'd2', 'r1', 'n2'])

    const ids = (c: SyncChanges) =>
      [...c.decks, ...c.notes, ...c.reviewLogs, ...c.dayMarks].map((r) => r.id).sort()

    const p1 = await applySync(db, 'u1', { accountId: 'u1', cursor: 0, changes: empty() }, 2)
    expect(ids(p1.changes)).toEqual(['d1', 'n1'])
    expect(p1.nextCursor).toBe(all[1]?.seq)
    expect(p1.hasMore).toBe(true)

    const p2 = await applySync(
      db,
      'u1',
      { accountId: 'u1', cursor: p1.nextCursor, changes: empty() },
      2,
    )
    expect(ids(p2.changes)).toEqual(['d2', 'r1'])
    expect(p2.nextCursor).toBe(all[3]?.seq)
    expect(p2.hasMore).toBe(true)

    const p3 = await applySync(
      db,
      'u1',
      { accountId: 'u1', cursor: p2.nextCursor, changes: empty() },
      2,
    )
    expect(ids(p3.changes)).toEqual(['n2'])
    expect(p3.nextCursor).toBe(all[4]?.seq)
    expect(p3.hasMore).toBe(false)

    const p4 = await applySync(
      db,
      'u1',
      { accountId: 'u1', cursor: p3.nextCursor, changes: empty() },
      2,
    )
    expect(p4).toEqual({
      accountId: 'u1',
      changes: empty(),
      nextCursor: p3.nextCursor,
      hasMore: false,
    })
  })

  it('pageSize exato: 2 linhas com pageSize 2 dá hasMore false', async () => {
    const { asUser, db } = await createTestApp()
    await sync(asUser('u1'), 0, { decks: [deck('d1'), deck('d2')] })
    const p = await applySync(db, 'u1', { accountId: 'u1', cursor: 0, changes: empty() }, 2)
    expect(p.changes.decks).toHaveLength(2)
    expect(p.hasMore).toBe(false)
  })

  it('dois usuários não veem os dados um do outro', async () => {
    const { asUser } = await createTestApp()
    const u1 = asUser('u1')
    const u2 = asUser('u2')
    await sync(u1, 0, { decks: [deck('d1', { name: 'do u1' })], settings: settings() })
    const r2 = await sync(u2, 0)
    expect(r2).toEqual({ accountId: 'u2', changes: empty(), nextCursor: 0, hasMore: false })

    // Mesmo id em outra conta é outro registro, mesmo sendo mais novo.
    await sync(u2, 0, { decks: [deck('d1', { name: 'do u2', updatedAt: 9_000 })] })
    expect((await sync(u1, 0)).changes.decks).toEqual([deck('d1', { name: 'do u1' })])
    expect((await sync(u2, 0)).changes.decks).toEqual([
      deck('d1', { name: 'do u2', updatedAt: 9_000 }),
    ])
  })

  it('accountId diferente da sessão responde 409 account_mismatch sem gravar nada', async () => {
    const { asUser, db } = await createTestApp()
    const res = await post(asUser('u1'), {
      accountId: 'u2',
      cursor: 0,
      changes: { ...empty(), decks: [deck('d1')] },
    })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'account_mismatch' })
    expect(await seqs(db, 'u1')).toEqual([])
    expect(await seqs(db, 'u2')).toEqual([])
  })

  it('accountId diferente vence corpo inválido: 409, não 400', async () => {
    const { asUser } = await createTestApp()
    const res = await post(asUser('u1'), {
      accountId: 'u2',
      cursor: 0,
      changes: { ...empty(), decks: [deck('d', { name: 'a b' })] },
    })
    expect(res.status).toBe(409)
  })

  it('sem content-type application/json responde 415 sem gravar nada', async () => {
    const { asUser, db } = await createTestApp()
    const body = JSON.stringify({
      accountId: 'u1',
      cursor: 0,
      changes: { ...empty(), decks: [deck('d1')] },
    })
    for (const headers of [{}, { 'content-type': 'text/plain' }] as Record<string, string>[]) {
      const res = await asUser('u1').fetch('/api/sync', { method: 'POST', headers, body })
      expect(res.status).toBe(415)
      expect(await res.json()).toEqual({ error: 'unsupported_media_type' })
    }
    const ok = await asUser('u1').fetch('/api/sync', {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body,
    })
    expect(ok.status).toBe(200)
    expect((await seqs(db, 'u1')).map((r) => r.id)).toEqual(['d1'])
  })

  it('userId forjado no corpo é recusado e não grava nada em outra conta', async () => {
    const { asUser, db } = await createTestApp()
    const u1 = asUser('u1')
    const forgedTop = await post(u1, { cursor: 0, userId: 'u2', changes: empty() })
    expect(forgedTop.status).toBe(400)
    const forgedRecord = await post(u1, {
      cursor: 0,
      changes: { ...empty(), decks: [{ ...deck('d1'), userId: 'u2' }] },
    })
    expect(forgedRecord.status).toBe(400)
    expect(await seqs(db, 'u1')).toEqual([])
    expect(await seqs(db, 'u2')).toEqual([])
  })

  it('20 pushes concorrentes do mesmo usuário terminam sem perda e com seq único', async () => {
    // PGlite serializa as transações: isto prova ausência de perda, não o efeito do lock.
    const { asUser, db } = await createTestApp()
    const u1 = asUser('u1')
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        post(u1, {
          cursor: 0,
          changes: { ...empty(), decks: [deck(`d${i}`)], reviewLogs: [log(`r${i}`)] },
        }),
      ),
    )
    expect(results.map((r) => r.status)).toEqual(Array(20).fill(200))

    const rows = await seqs(db, 'u1')
    expect(rows).toHaveLength(40)
    expect(new Set(rows.map((r) => r.seq)).size).toBe(40)
    const res = await sync(u1, 0)
    expect(res.changes.decks).toHaveLength(20)
    expect(res.changes.reviewLogs).toHaveLength(20)
  })

  describe('corpo inválido responde 400', () => {
    const mk = (c: Partial<SyncChanges>) => ({ cursor: 0, changes: { ...empty(), ...c } })
    const tooMany = Array.from({ length: 1_001 }, (_, i) => mark(`m${i}`))
    const cases: [string, unknown][] = [
      ['JSON malformado', '{nao é json'],
      ['sem changes', { cursor: 0 }],
      ['sem accountId', { accountId: undefined, cursor: 0, changes: empty() }],
      ['accountId vazio', { accountId: '', cursor: 0, changes: empty() }],
      ['cursor negativo', { cursor: -1, changes: empty() }],
      ['cursor não inteiro', { cursor: 1.5, changes: empty() }],
      [
        'rating 0',
        { cursor: 0, changes: { ...empty(), reviewLogs: [log('r', { rating: 0 as 1 })] } },
      ],
      [
        'rating 5',
        { cursor: 0, changes: { ...empty(), reviewLogs: [log('r', { rating: 5 as 1 })] } },
      ],
      [
        'front longo',
        { cursor: 0, changes: { ...empty(), notes: [note('n', { front: 'x'.repeat(100_001) })] } },
      ],
      [
        'back longo',
        { cursor: 0, changes: { ...empty(), notes: [note('n', { back: 'x'.repeat(100_001) })] } },
      ],
      [
        '51 tags',
        { cursor: 0, changes: { ...empty(), notes: [note('n', { tags: Array(51).fill('t') })] } },
      ],
      ['mais de 1000 registros', { cursor: 0, changes: { ...empty(), dayMarks: tooMany } }],
      [
        'campo desconhecido no registro',
        { cursor: 0, changes: { ...empty(), decks: [{ ...deck('d'), cor: 'azul' }] } },
      ],
      ['campo desconhecido em changes', { cursor: 0, changes: { ...empty(), cards: [] } }],
      [
        'tipo de nota inválido',
        { cursor: 0, changes: { ...empty(), notes: [note('n', { type: 'outro' as 'basico' })] } },
      ],
      ['durationMs acima de int4', mk({ reviewLogs: [log('r', { durationMs: 2_147_483_648 })] })],
      ['dayRolloverHour 24', mk({ settings: settings({ dayRolloverHour: 24 }) })],
      ['dayRolloverHour negativo', mk({ settings: settings({ dayRolloverHour: -1 }) })],
      [
        'dailyGoal.target acima de int4',
        mk({ settings: settings({ dailyGoal: { target: 2_147_483_648, orClearDue: true } }) }),
      ],
      ['newPerDay acima de int4', mk({ settings: settings({ newPerDay: 2_147_483_648 }) })],
      ['NUL no nome do baralho', mk({ decks: [deck('d', { name: 'a\u0000b' })] })],
      ['NUL no id', mk({ decks: [deck('d\u0000')] })],
      ['NUL no front', mk({ notes: [note('n', { front: 'a\u0000' })] })],
      ['NUL em tag', mk({ notes: [note('n', { tags: ['ok', 'x\u0000'] })] })],
      ['NUL no timezone', mk({ settings: settings({ timezone: 'A\u0000B' }) })],
      ['NUL no reminderAt', mk({ settings: settings({ reminderAt: '08:\u0000' }) })],
      ['surrogate solto no front', mk({ notes: [note('n', { front: 'a\ud800b' })] })],
      ['surrogate solto no nome', mk({ decks: [deck('d', { name: '\udc00' })] })],
      ['id com 101 caracteres', mk({ decks: [deck('x'.repeat(101))] })],
      ['nome com 501 caracteres', mk({ decks: [deck('d', { name: 'x'.repeat(501) })] })],
      ['tag com 201 caracteres', mk({ notes: [note('n', { tags: ['x'.repeat(201)] })] })],
      ['deckId com 101 caracteres', mk({ notes: [note('n', { deckId: 'x'.repeat(101) })] })],
      ['cardId com 101 caracteres', mk({ reviewLogs: [log('r', { cardId: 'x'.repeat(101) })] })],
      ['timezone com 101 caracteres', mk({ settings: settings({ timezone: 'x'.repeat(101) }) })],
      ['studyDay com 101 caracteres', mk({ dayMarks: [mark('m', { studyDay: 'x'.repeat(101) })] })],
    ]
    for (const [name, body] of cases) {
      it(name, async () => {
        const { asUser, db } = await createTestApp()
        const res = await asUser('u1').fetch('/api/sync', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: typeof body === 'string' ? body : JSON.stringify(withAccount(body, 'u1')),
        })
        expect(res.status).toBe(400)
        expect(await res.json()).toEqual({ error: 'invalid_request' })
        expect(await seqs(db, 'u1')).toEqual([])
      })
    }

    it('limites numéricos e de tamanho exatos são aceitos', async () => {
      const { asUser } = await createTestApp()
      const res = await post(
        asUser('u1'),
        mk({
          decks: [deck('x'.repeat(100), { name: 'n'.repeat(500) })],
          notes: [note('n', { tags: ['t'.repeat(200)], deckId: 'd'.repeat(100) })],
          reviewLogs: [log('r', { durationMs: 2_147_483_647, cardId: 'c'.repeat(100) })],
          settings: settings({
            dayRolloverHour: 23,
            newPerDay: 2_147_483_647,
            dailyGoal: { target: 2_147_483_647, orClearDue: false },
            timezone: 'z'.repeat(100),
          }),
        }),
      )
      expect(res.status).toBe(200)
    })

    it('texto com acentos, emoji e quebras de linha continua valendo', async () => {
      const { asUser } = await createTestApp()
      const res = await post(
        asUser('u1'),
        mk({ notes: [note('n', { front: 'ação 🎌\n\t"citação"', tags: ['café'] })] }),
      )
      expect(res.status).toBe(200)
    })

    it('limites exatos são aceitos (1000 registros, 100 000 caracteres, 50 tags)', async () => {
      const { asUser } = await createTestApp()
      const res = await post(asUser('u1'), {
        cursor: 0,
        changes: {
          ...empty(),
          dayMarks: tooMany.slice(0, 999),
          notes: [
            note('n', {
              front: 'x'.repeat(100_000),
              back: 'y'.repeat(100_000),
              tags: Array(50).fill('t'),
            }),
          ],
        },
      })
      expect(res.status).toBe(200)
    })
  })
})
