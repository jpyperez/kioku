import { SyncError } from '@kioku/data'
import { describe, expect, it, vi } from 'vitest'
import { createHttpTransport } from './http-transport'

const req = {
  accountId: 'a',
  cursor: 7,
  changes: { decks: [], notes: [], reviewLogs: [], dayMarks: [], settings: null },
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status })
}

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p
  } catch (e) {
    if (e instanceof SyncError) return e.code
    throw e
  }
  return 'ok'
}

describe('createHttpTransport', () => {
  it('me: GET /api/me com cookies da mesma origem e devolve o accountId', async () => {
    const f = vi.fn(async () => json({ accountId: 'acc-1', role: 'user' }))
    const out = await createHttpTransport(f as never).me()
    expect(out.accountId).toBe('acc-1')
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/me')
    expect(init.credentials).toBe('same-origin')
  })

  it('sync: POST /api/sync com o corpo {accountId, cursor, changes} em JSON', async () => {
    const resp = { accountId: 'a', changes: req.changes, nextCursor: 9, hasMore: false }
    const f = vi.fn(async () => json(resp))
    const out = await createHttpTransport(f as never).sync(req)
    expect(out).toEqual(resp)
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/sync')
    expect(init.method).toBe('POST')
    expect(init.credentials).toBe('same-origin')
    expect(new Headers(init.headers).get('content-type')).toBe('application/json')
    expect(JSON.parse(init.body as string)).toEqual(req)
  })

  it('sync: 400 vira rejected (registro recusado) e 409 vira account_mismatch', async () => {
    const t400 = createHttpTransport((async () => json({ error: 'invalid_request' }, 400)) as never)
    expect(await codeOf(t400.sync(req))).toBe('rejected')
    const t409 = createHttpTransport((async () =>
      json({ error: 'account_mismatch' }, 409)) as never)
    expect(await codeOf(t409.sync(req))).toBe('account_mismatch')
  })

  it('401 vira unauthorized, 5xx e 4xx viram server', async () => {
    expect(await codeOf(createHttpTransport((async () => json({}, 401)) as never).me())).toBe(
      'unauthorized',
    )
    expect(await codeOf(createHttpTransport((async () => json({}, 401)) as never).sync(req))).toBe(
      'unauthorized',
    )
    expect(await codeOf(createHttpTransport((async () => json({}, 503)) as never).sync(req))).toBe(
      'server',
    )
    expect(await codeOf(createHttpTransport((async () => json({}, 400)) as never).me())).toBe(
      'server',
    )
  })

  it('413 (corpo acima do limite da API) vira too_large', async () => {
    const f = async () => json({ error: 'payload_too_large' }, 413)
    expect(await codeOf(createHttpTransport(f as never).sync(req))).toBe('too_large')
  })

  it('corpo inválido em 200 vira server', async () => {
    const f = async () => new Response('<html>', { status: 200 })
    expect(await codeOf(createHttpTransport(f as never).me())).toBe('server')
  })

  describe('sync: resposta 200 com forma inválida vira server', () => {
    const ok = { accountId: 'a', changes: req.changes, nextCursor: 9, hasMore: false }
    const cases: [string, () => Response][] = [
      ['HTML de portal cativo', () => new Response('<html>login</html>', { status: 200 })],
      ['null', () => json(null)],
      ['array', () => json([])],
      ['sem accountId', () => json({ ...ok, accountId: undefined })],
      ['accountId numérico', () => json({ ...ok, accountId: 5 })],
      ['sem nextCursor', () => json({ ...ok, nextCursor: undefined })],
      ['nextCursor string', () => json({ ...ok, nextCursor: '9' })],
      ['sem hasMore', () => json({ ...ok, hasMore: undefined })],
      ['hasMore string', () => json({ ...ok, hasMore: 'false' })],
      ['sem changes', () => json({ ...ok, changes: undefined })],
      ['changes null', () => json({ ...ok, changes: null })],
      [
        'changes sem uma chave',
        () => json({ ...ok, changes: { ...req.changes, notes: undefined } }),
      ],
      ['decks não é array', () => json({ ...ok, changes: { ...req.changes, decks: {} } })],
      [
        'settings indefinido',
        () => json({ ...ok, changes: { ...req.changes, settings: undefined } }),
      ],
      ['settings array', () => json({ ...ok, changes: { ...req.changes, settings: [] } })],
    ]
    for (const [name, make] of cases) {
      it(name, async () => {
        const t = createHttpTransport((async () => make()) as never)
        expect(await codeOf(t.sync(req))).toBe('server')
      })
    }
  })

  it('falha do fetch vira network', async () => {
    const f = async () => {
      throw new TypeError('Failed to fetch')
    }
    expect(await codeOf(createHttpTransport(f as never).me())).toBe('network')
    expect(await codeOf(createHttpTransport(f as never).sync(req))).toBe('network')
  })

  it('estoura o tempo limite e aborta como network (me 4 s, sync 30 s)', async () => {
    vi.useFakeTimers()
    try {
      const hang = (_u: string, init: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('x', 'AbortError')))
        })
      const t = createHttpTransport(hang as never)
      const me = codeOf(t.me())
      await vi.advanceTimersByTimeAsync(4000)
      expect(await me).toBe('network')
      const sync = codeOf(t.sync(req))
      await vi.advanceTimersByTimeAsync(29_000)
      let settled = false
      void sync.then(() => {
        settled = true
      })
      await vi.advanceTimersByTimeAsync(0)
      expect(settled).toBe(false)
      await vi.advanceTimersByTimeAsync(1000)
      expect(await sync).toBe('network')
    } finally {
      vi.useRealTimers()
    }
  })
})
