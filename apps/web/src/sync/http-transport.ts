import type { SyncResponse } from '@kioku/core'
import { SyncError, type SyncTransport } from '@kioku/data'

const ME_TIMEOUT_MS = 4000
const SYNC_TIMEOUT_MS = 30_000

/**
 * Pedido com tempo limite. `AbortSignal.timeout` não existe em Safari antigo, por isso o
 * `AbortController` + `setTimeout`. O relógio cobre também a leitura do corpo.
 * Falha de rede ou estouro do tempo → `network`; 401 → `unauthorized`; 413 → `too_large`; com
 * `syncCodes`, 400 → `rejected` e 409 → `account_mismatch`; outro status fora de 2xx ou corpo
 * ilegível → `server`. Nunca põe URL, corpo ou pilha na mensagem do erro.
 */
async function request<T>(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
  syncCodes = false,
): Promise<T> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    let res: Response
    try {
      res = await fetchImpl(url, { ...init, credentials: 'same-origin', signal: ctl.signal })
    } catch {
      throw new SyncError('network')
    }
    if (res.status === 401) throw new SyncError('unauthorized')
    // Lote acima do limite de corpo da API: o motor de sync divide o lote e tenta de novo.
    if (res.status === 413) throw new SyncError('too_large')
    if (syncCodes) {
      // Registro recusado pela validação: o motor divide o lote e isola o registro.
      if (res.status === 400) throw new SyncError('rejected')
      // A conta do pedido não é a da sessão: o servidor não gravou nada.
      if (res.status === 409) throw new SyncError('account_mismatch')
    }
    if (!res.ok) throw new SyncError('server')
    try {
      return (await res.json()) as T
    } catch {
      throw new SyncError(ctl.signal.aborted ? 'network' : 'server')
    }
  } finally {
    clearTimeout(timer)
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** Confere só a forma que o motor consome; um 200 de portal cativo ou proxy não passa. */
function isSyncResponse(v: unknown): v is SyncResponse {
  if (!isRecord(v)) return false
  if (typeof v.accountId !== 'string') return false
  if (typeof v.nextCursor !== 'number' || !Number.isFinite(v.nextCursor)) return false
  if (typeof v.hasMore !== 'boolean') return false
  const c = v.changes
  if (!isRecord(c)) return false
  for (const key of ['decks', 'notes', 'reviewLogs', 'dayMarks']) {
    if (!Array.isArray(c[key])) return false
  }
  return c.settings === null || isRecord(c.settings)
}

export function createHttpTransport(
  fetchImpl: typeof fetch = (...a) => fetch(...a),
): SyncTransport {
  return {
    async me() {
      const body = await request<{ accountId?: unknown }>(
        fetchImpl,
        '/api/me',
        { method: 'GET' },
        ME_TIMEOUT_MS,
      )
      if (typeof body.accountId !== 'string') throw new SyncError('server')
      return { accountId: body.accountId }
    },
    async sync(req) {
      const body = await request<unknown>(
        fetchImpl,
        '/api/sync',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(req),
        },
        SYNC_TIMEOUT_MS,
        true,
      )
      if (!isSyncResponse(body)) throw new SyncError('server')
      return body
    },
  }
}
