import { type Ctx, createDeck, SyncError, type SyncTransport } from '@kioku/data'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeTestCtx } from '../test-utils'
import { type SyncStatus, startSyncRunner } from './sync-runner'

const emptyChanges = { decks: [], notes: [], reviewLogs: [], dayMarks: [], settings: null }

function okTransport(accountId = 'acc-1') {
  const calls = { me: 0, sync: 0 }
  const transport: SyncTransport = {
    async me() {
      calls.me += 1
      return { accountId }
    },
    async sync() {
      calls.sync += 1
      return { accountId, changes: emptyChanges, nextCursor: 1, hasMore: false }
    },
  }
  return { transport, calls }
}

function failing(err: SyncError): SyncTransport {
  return {
    me: async () => {
      throw err
    },
    sync: async () => {
      throw err
    },
  }
}

function watch(runner: ReturnType<typeof startSyncRunner>) {
  const seen: SyncStatus[] = []
  runner.subscribe((s) => seen.push(s))
  return {
    seen,
    last: () => seen[seen.length - 1] as SyncStatus,
    states: () => seen.map((s) => s.state),
  }
}

async function until(cond: () => boolean) {
  const start = Date.now()
  while (!cond()) {
    if (Date.now() - start > 3000) throw new Error('timeout')
    await new Promise((r) => setTimeout(r, 5))
  }
}

const runners: { stop(): void }[] = []
function start(ctx: Ctx, transport: SyncTransport, opts?: { intervalMs?: number }) {
  const r = startSyncRunner(ctx, transport, opts)
  runners.push(r)
  return r
}

beforeEach(() => {
  Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true })
})
afterEach(() => {
  for (const r of runners.splice(0)) r.stop()
  vi.useRealTimers()
})

describe('startSyncRunner', () => {
  it('sincroniza ao iniciar e publica idle com lastSyncAt', async () => {
    const ctx = makeTestCtx()
    const { transport, calls } = okTransport()
    const runner = start(ctx, transport)
    const w = watch(runner)
    await until(() => calls.sync > 0 && w.last().state === 'idle' && w.last().lastSyncAt !== null)
    expect(w.states()).toContain('syncing')
    expect(w.last().pending).toBe(0)
  })

  it('publica pending com a fila local e zera depois de enviar', async () => {
    const ctx = makeTestCtx()
    await createDeck(ctx, 'A')
    const { transport } = okTransport()
    const runner = start(ctx, transport)
    const w = watch(runner)
    await until(() => w.seen.some((s) => s.pending > 0))
    await until(() => w.last().state === 'idle' && w.last().lastSyncAt !== null)
    await until(() => w.last().pending === 0)
  })

  it('registro recusado pelo servidor (400) é isolado e aparece em rejectedCount', async () => {
    const ctx = makeTestCtx()
    await createDeck(ctx, 'A')
    const transport: SyncTransport = {
      me: async () => ({ accountId: 'acc-1' }),
      sync: async (req) => {
        if (req.changes.decks.length > 0) throw new SyncError('rejected')
        return { accountId: 'acc-1', changes: emptyChanges, nextCursor: 1, hasMore: false }
      },
    }
    const runner = start(ctx, transport)
    const w = watch(runner)
    await until(() => w.last().state === 'idle' && w.last().rejectedCount === 1)
    expect(w.last().pending).toBe(0)
  })

  it('sincroniza de novo no evento online e quando a aba volta a ficar visível', async () => {
    const ctx = makeTestCtx()
    const { transport, calls } = okTransport()
    const runner = start(ctx, transport)
    const w = watch(runner)
    await until(() => calls.me === 1 && w.last().state === 'idle')
    window.dispatchEvent(new Event('online'))
    await until(() => calls.me === 2)
    await until(() => w.last().state === 'idle')
    document.dispatchEvent(new Event('visibilitychange'))
    await until(() => calls.me === 3)
  })

  it('não sincroniza quando a aba fica oculta', async () => {
    const ctx = makeTestCtx()
    const { transport, calls } = okTransport()
    const runner = start(ctx, transport)
    const w = watch(runner)
    await until(() => calls.me === 1 && w.last().state === 'idle')
    const spy = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    await new Promise((r) => setTimeout(r, 30))
    spy.mockRestore()
    expect(calls.me).toBe(1)
  })

  it('online e visibilitychange depois de stop() não sincronizam', async () => {
    const ctx = makeTestCtx()
    const { transport, calls } = okTransport()
    const runner = start(ctx, transport)
    const w = watch(runner)
    await until(() => calls.me === 1 && w.last().state === 'idle')
    runner.stop()
    window.dispatchEvent(new Event('online'))
    document.dispatchEvent(new Event('visibilitychange'))
    runner.trigger()
    await new Promise((r) => setTimeout(r, 30))
    expect(calls.me).toBe(1)
  })

  it('sincroniza a cada intervalo (relógio falso) e para após stop()', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const ctx = makeTestCtx()
    const { transport, calls } = okTransport()
    const runner = start(ctx, transport, { intervalMs: 1000 })
    const w = watch(runner)
    await until(() => calls.me === 1 && w.last().state === 'idle')
    vi.advanceTimersByTime(1000)
    await until(() => calls.me === 2)
    runner.stop()
    vi.advanceTimersByTime(5000)
    await new Promise((r) => setTimeout(r, 30))
    expect(calls.me).toBe(2)
  })

  it('um sync por vez: gatilhos durante o voo viram no máximo um sync seguinte', async () => {
    const ctx = makeTestCtx()
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => {
      release = r
    })
    let active = 0
    let maxActive = 0
    let me = 0
    const transport: SyncTransport = {
      async me() {
        me += 1
        active += 1
        maxActive = Math.max(maxActive, active)
        if (me === 1) await gate
        active -= 1
        return { accountId: 'acc-1' }
      },
      sync: async () => ({
        accountId: 'acc-1',
        changes: emptyChanges,
        nextCursor: 1,
        hasMore: false,
      }),
    }
    const runner = start(ctx, transport)
    const w = watch(runner)
    await until(() => me === 1)
    runner.trigger()
    runner.trigger()
    runner.trigger()
    release()
    await until(() => me === 2 && w.last().state === 'idle')
    await new Promise((r) => setTimeout(r, 30))
    expect(me).toBe(2)
    expect(maxActive).toBe(1)
  })

  it('usa o lock entre abas e pula quando outra aba já sincroniza', async () => {
    const requested: { name: string; opts: unknown }[] = []
    let granted = false
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        request: async (name: string, opts: unknown, cb: (l: unknown) => Promise<unknown>) => {
          requested.push({ name, opts })
          return cb(granted ? {} : null)
        },
      },
    })
    const ctx = makeTestCtx()
    const { transport, calls } = okTransport()
    const runner = start(ctx, transport)
    const w = watch(runner)
    await until(() => requested.length === 1 && w.last().state === 'idle')
    expect(requested[0]).toEqual({ name: 'kioku-sync', opts: { ifAvailable: true } })
    expect(calls.me).toBe(0)
    granted = true
    runner.trigger()
    await until(() => calls.me === 1)
  })

  it('network publica offline e o próximo gatilho tenta de novo', async () => {
    const ctx = makeTestCtx()
    let fail = true
    const ok = okTransport()
    const transport: SyncTransport = {
      me: () => (fail ? failing(new SyncError('network')).me() : ok.transport.me()),
      sync: (r) => ok.transport.sync(r),
    }
    const runner = start(ctx, transport)
    const w = watch(runner)
    await until(() => w.last().state === 'offline')
    fail = false
    window.dispatchEvent(new Event('online'))
    await until(() => w.last().state === 'idle' && w.last().lastSyncAt !== null)
  })

  it('unauthorized publica unauthorized, não apaga dados e não repete sozinho', async () => {
    const ctx = makeTestCtx()
    await createDeck(ctx, 'Fica')
    let calls = 0
    const err = new SyncError('unauthorized')
    const transport: SyncTransport = {
      me: async () => {
        calls += 1
        throw err
      },
      sync: async () => {
        throw err
      },
    }
    const runner = start(ctx, transport)
    const w = watch(runner)
    await until(() => w.last().state === 'unauthorized')
    expect(await ctx.db.decks.count()).toBe(1)
    expect(w.last().pending).toBeGreaterThan(0)
    window.dispatchEvent(new Event('online'))
    await new Promise((r) => setTimeout(r, 30))
    expect(calls).toBe(1)
  })

  it('account_mismatch publica mismatch, não repete e não apaga dados', async () => {
    const ctx = makeTestCtx()
    await createDeck(ctx, 'Fica')
    const first = okTransport('acc-1')
    const r1 = start(ctx, first.transport)
    const w1 = watch(r1)
    await until(() => w1.last().state === 'idle' && w1.last().lastSyncAt !== null)
    r1.stop()

    const other = okTransport('acc-2')
    const r2 = start(ctx, other.transport)
    const w2 = watch(r2)
    await until(() => w2.last().state === 'mismatch')
    expect(other.calls.sync).toBe(0)
    window.dispatchEvent(new Event('online'))
    r2.trigger()
    await new Promise((r) => setTimeout(r, 30))
    expect(other.calls.me).toBe(1)
    expect(await ctx.db.decks.count()).toBe(1)
  })

  it('server publica error e o próximo gatilho tenta de novo', async () => {
    const ctx = makeTestCtx()
    let n = 0
    const ok = okTransport()
    const transport: SyncTransport = {
      me: () => (++n === 1 ? failing(new SyncError('server')).me() : ok.transport.me()),
      sync: (r) => ok.transport.sync(r),
    }
    const runner = start(ctx, transport)
    const w = watch(runner)
    await until(() => w.last().state === 'error')
    runner.trigger()
    await until(() => w.last().state === 'idle' && w.last().lastSyncAt !== null)
  })

  it('too_large que escapa do motor publica error', async () => {
    const ctx = makeTestCtx()
    const runner = start(ctx, failing(new SyncError('too_large')))
    const w = watch(runner)
    await until(() => w.last().state === 'error')
  })

  it('subscribe entrega o estado atual e permite cancelar', async () => {
    const ctx = makeTestCtx()
    const { transport, calls } = okTransport()
    const runner = start(ctx, transport)
    const seen: SyncStatus[] = []
    const off = runner.subscribe((s) => seen.push(s))
    expect(seen.length).toBeGreaterThan(0)
    off()
    const n = seen.length
    await until(() => calls.sync > 0)
    await new Promise((r) => setTimeout(r, 30))
    expect(seen.length).toBe(n)
  })
})
