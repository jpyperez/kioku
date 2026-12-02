import {
  type Ctx,
  getSyncState,
  observe,
  SyncError,
  type SyncErrorCode,
  type SyncTransport,
  syncOnce,
} from '@kioku/data'

export interface SyncStatus {
  state: 'idle' | 'syncing' | 'offline' | 'unauthorized' | 'mismatch' | 'error'
  lastSyncAt: number | null
  pending: number
}

export interface SyncRunner {
  trigger(): void
  stop(): void
  subscribe(fn: (s: SyncStatus) => void): () => void
}

const DEFAULT_INTERVAL_MS = 180_000
const LOCK_NAME = 'kioku-sync'

/**
 * Orquestra os ciclos de `syncOnce`. Quem a inicia garante que só há sessão confirmada pelo
 * servidor (ver `SyncProvider`); o runner não decide isso.
 *
 * - Um ciclo por vez nesta aba: gatilhos durante o voo viram, no máximo, um ciclo seguinte.
 * - Entre abas: `navigator.locks` com `ifAvailable`; sem o lock, pula o ciclo. Se a Web Locks API
 *   não existir (navegador antigo), cai só no single-flight desta aba (e do `syncOnce`).
 * - `account_mismatch` e `unauthorized` travam os ciclos (nada de laço); o app decide o que fazer
 *   e reinicia o runner quando a sessão muda. `network` e erros do servidor tentam no próximo gatilho.
 */
export function startSyncRunner(
  ctx: Ctx,
  transport: SyncTransport,
  opts: { intervalMs?: number } = {},
): SyncRunner {
  let status: SyncStatus = { state: 'idle', lastSyncAt: null, pending: 0 }
  const listeners = new Set<(s: SyncStatus) => void>()
  let stopped = false
  let inFlight = false
  let queued = false
  let halted = false

  function publish(patch: Partial<SyncStatus>) {
    status = { ...status, ...patch }
    for (const fn of [...listeners]) fn(status)
  }

  // Mantém pendências e última sincronização em dia, também quando o usuário edita.
  const sub = observe(ctx, getSyncState).subscribe({
    next: (s) => {
      if (!stopped) publish({ pending: s.pending, lastSyncAt: s.lastSyncAt })
    },
    error: () => {},
  })

  async function runLocked(): Promise<boolean> {
    const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
    if (!locks) {
      await syncOnce(ctx, transport)
      return true
    }
    return locks.request(LOCK_NAME, { ifAvailable: true }, async (lock) => {
      if (!lock) return false
      await syncOnce(ctx, transport)
      return true
    })
  }

  async function cycle(): Promise<void> {
    if (stopped || halted) return
    if (inFlight) {
      queued = true
      return
    }
    inFlight = true
    const before = status.state
    publish({ state: 'syncing' })
    let next: SyncStatus['state'] = 'idle'
    try {
      const ran = await runLocked()
      if (!ran) next = before === 'syncing' ? 'idle' : before
    } catch (e) {
      next = stateFor(e instanceof SyncError ? e.code : 'server')
      if (next === 'unauthorized' || next === 'mismatch') halted = true
    } finally {
      inFlight = false
    }
    try {
      const s = await getSyncState(ctx)
      if (!stopped) publish({ state: next, pending: s.pending, lastSyncAt: s.lastSyncAt })
    } catch {
      if (!stopped) publish({ state: next })
    }
    if (queued && !stopped && !halted) {
      queued = false
      void cycle()
    }
  }

  const trigger = () => void cycle()
  const onOnline = () => trigger()
  const onVisible = () => {
    if (document.visibilityState === 'visible') trigger()
  }
  window.addEventListener('online', onOnline)
  document.addEventListener('visibilitychange', onVisible)
  const timer = setInterval(trigger, opts.intervalMs ?? DEFAULT_INTERVAL_MS)
  trigger()

  return {
    trigger,
    stop() {
      if (stopped) return
      stopped = true
      clearInterval(timer)
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
      sub.unsubscribe()
      listeners.clear()
    },
    subscribe(fn) {
      listeners.add(fn)
      fn(status)
      return () => {
        listeners.delete(fn)
      }
    },
  }
}

/** Estado publicado para cada código de erro; `switch` exaustivo para códigos novos não passarem. */
function stateFor(code: SyncErrorCode): SyncStatus['state'] {
  switch (code) {
    case 'network':
      return 'offline'
    case 'unauthorized':
      return 'unauthorized'
    case 'account_mismatch':
      return 'mismatch'
    // too_large só escapa do motor se a recuperação falhar; fica como erro comum.
    case 'server':
    case 'too_large':
      return 'error'
    default: {
      const never: never = code
      return never
    }
  }
}
