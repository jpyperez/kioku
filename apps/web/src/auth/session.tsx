import { clearLocalData, getSyncState } from '@kioku/data'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { ctx } from '../data/app-data'
import { AccountSwitchDialog } from './account-switch-dialog'
import { authClient } from './auth-client'

export const SESSION_KEY = 'kioku:session'
const PROBE_TIMEOUT_MS = 4000

type Role = 'admin' | 'user'
export interface SessionUser {
  name: string
  email: string
  role: Role
}
interface StoredSession extends SessionUser {
  accountId: string
}

export interface SessionValue {
  status: 'loading' | 'signed-out' | 'signed-in'
  user: SessionUser | null
  /** Sem rede: vale a sessão lembrada, sem validar no servidor. */
  offline: boolean
  /** O servidor recusou a sessão lembrada (401): pedir novo login, sem apagar dados locais. */
  expired: boolean
  /**
   * `true` só depois de um `GET /api/me` 200 nesta execução. Com sessão lembrada o app abre antes
   * disso (`signed-in`, `verified: false`); o sync só pode rodar quando `verified` for `true`.
   */
  verified: boolean
  /** Falha ao ler os dados locais na abertura; `retry` tenta de novo. */
  failed: boolean
  retry(): void
  signIn(): Promise<void>
  signOut(): Promise<void>
}

export const SessionContext = createContext<SessionValue | null>(null)

export function useSession(): SessionValue {
  const v = useContext(SessionContext)
  if (!v) throw new Error('useSession fora do SessionProvider')
  return v
}

function readStored(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const v = JSON.parse(raw) as Partial<StoredSession>
    if (
      typeof v.accountId === 'string' &&
      typeof v.name === 'string' &&
      typeof v.email === 'string' &&
      (v.role === 'admin' || v.role === 'user')
    ) {
      return { accountId: v.accountId, name: v.name, email: v.email, role: v.role }
    }
  } catch {
    // armazenamento indisponível ou JSON inválido: tratar como sem sessão gravada
  }
  return null
}

function writeStored(s: StoredSession | null): void {
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s))
    else localStorage.removeItem(SESSION_KEY)
  } catch {
    // sem armazenamento: o app só não abre offline
  }
}

type Probe =
  | { kind: 'ok'; accountId: string; role: Role; name?: string; email?: string }
  | { kind: 'unauthorized' }
  | { kind: 'unreachable' }

/**
 * `fetch` com tempo limite. `AbortSignal.timeout` não existe em Safari < 16 / Chrome < 103, por
 * isso o `AbortController` + `setTimeout`; o relógio cobre também a leitura do corpo (`read`) e é
 * sempre desligado ao final.
 */
async function fetchWithTimeout<T>(
  url: string,
  read: (res: Response) => Promise<T>,
  timeoutMs: number,
): Promise<T> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    return await read(await fetch(url, { credentials: 'include', signal: ctl.signal }))
  } finally {
    clearTimeout(timer)
  }
}

/** `GET /api/me` já traz nome e e-mail (quando o servidor os conhece); sem eles vale o gravado. */
async function probe(): Promise<Probe> {
  try {
    return await fetchWithTimeout(
      '/api/me',
      async (res): Promise<Probe> => {
        if (res.status === 401) return { kind: 'unauthorized' }
        if (!res.ok) return { kind: 'unreachable' }
        const body = (await res.json()) as {
          accountId?: unknown
          role?: unknown
          name?: unknown
          email?: unknown
        }
        if (typeof body.accountId !== 'string' || (body.role !== 'admin' && body.role !== 'user')) {
          return { kind: 'unreachable' }
        }
        return {
          kind: 'ok',
          accountId: body.accountId,
          role: body.role,
          ...(typeof body.name === 'string' ? { name: body.name } : {}),
          ...(typeof body.email === 'string' ? { email: body.email } : {}),
        }
      },
      PROBE_TIMEOUT_MS,
    )
  } catch {
    return { kind: 'unreachable' }
  }
}

async function confirmOnline(
  result: Extract<Probe, { kind: 'ok' }>,
  saved: StoredSession | null,
): Promise<{ kind: 'enter' | 'switch'; next: StoredSession }> {
  const known = saved && saved.accountId === result.accountId ? saved : null
  const next: StoredSession = {
    accountId: result.accountId,
    name: result.name ?? known?.name ?? '',
    email: result.email ?? known?.email ?? '',
    role: result.role,
  }
  const bound = (await getSyncState(ctx)).accountId
  return { kind: bound !== null && bound !== result.accountId ? 'switch' : 'enter', next }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  // Com sessão lembrada o app abre já, sem esperar a rede; o servidor confirma em segundo plano.
  const [initial] = useState(readStored)
  const [status, setStatus] = useState<SessionValue['status']>(initial ? 'signed-in' : 'loading')
  const [user, setUser] = useState<SessionUser | null>(
    initial ? { name: initial.name, email: initial.email, role: initial.role } : null,
  )
  const [offline, setOffline] = useState(false)
  const [expired, setExpired] = useState(false)
  const [verified, setVerified] = useState(false)
  const [failed, setFailed] = useState(false)
  const [switching, setSwitching] = useState<StoredSession | null>(null)
  const [switchBusy, setSwitchBusy] = useState(false)
  const [switchError, setSwitchError] = useState(false)
  const runId = useRef(0)

  const enter = useCallback((s: StoredSession) => {
    writeStored(s)
    setUser({ name: s.name, email: s.email, role: s.role })
    setOffline(false)
    setExpired(false)
    setVerified(true)
    setStatus('signed-in')
  }, [])

  const refresh = useCallback(async () => {
    const id = ++runId.current
    setFailed(false)
    const saved = readStored()
    if (saved && navigator.onLine === false) {
      setOffline(true)
      return
    }
    const result = await probe()
    if (id !== runId.current) return

    if (result.kind === 'unreachable') {
      setOffline(true)
      setExpired(false)
      if (saved) {
        setUser({ name: saved.name, email: saved.email, role: saved.role })
        setStatus('signed-in')
      } else {
        setUser(null)
        setStatus('signed-out')
      }
      return
    }
    if (result.kind === 'unauthorized') {
      // Só esquece a sessão lembrada; os dados locais ficam como estão.
      writeStored(null)
      setOffline(false)
      setVerified(false)
      setExpired(saved !== null)
      setUser(null)
      setStatus('signed-out')
      return
    }

    try {
      const outcome = await confirmOnline(result, saved)
      if (id !== runId.current) return
      if (outcome.kind === 'switch') {
        setVerified(false)
        setSwitching(outcome.next)
        setStatus('loading')
      } else {
        enter(outcome.next)
      }
    } catch {
      if (id !== runId.current) return
      setFailed(true)
      setStatus('loading')
    }
  }, [enter])

  useEffect(() => {
    void refresh()
    const onOnline = () => void refresh()
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [refresh])

  const signIn = useCallback(async () => {
    const { error } = await authClient.signIn.social({ provider: 'google', callbackURL: '/' })
    if (error) throw new Error(error.message ?? 'signIn')
  }, [])

  const signOut = useCallback(async () => {
    runId.current += 1
    try {
      await authClient.signOut()
    } catch {
      // sem rede: sai só localmente; o cookie expira sozinho
    }
    writeStored(null)
    setSwitching(null)
    setSwitchError(false)
    setUser(null)
    setExpired(false)
    setVerified(false)
    setStatus('signed-out')
  }, [])

  const confirmSwitch = useCallback(async () => {
    if (!switching || switchBusy) return
    setSwitchBusy(true)
    setSwitchError(false)
    try {
      await clearLocalData(ctx)
    } catch {
      setSwitchError(true)
      setSwitchBusy(false)
      return
    }
    const next = switching
    setSwitching(null)
    setSwitchBusy(false)
    enter(next)
  }, [switching, switchBusy, enter])

  const retry = useCallback(() => void refresh(), [refresh])

  const value = useMemo<SessionValue>(
    () => ({ status, user, offline, expired, verified, failed, retry, signIn, signOut }),
    [status, user, offline, expired, verified, failed, retry, signIn, signOut],
  )

  return (
    <SessionContext.Provider value={value}>
      {children}
      <AccountSwitchDialog
        open={switching !== null}
        busy={switchBusy}
        error={switchError}
        onConfirm={() => void confirmSwitch()}
        onCancel={() => void signOut()}
      />
    </SessionContext.Provider>
  )
}
