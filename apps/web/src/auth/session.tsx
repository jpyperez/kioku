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
  | { kind: 'ok'; accountId: string; role: Role }
  | { kind: 'unauthorized' }
  | { kind: 'unreachable' }

async function probe(): Promise<Probe> {
  try {
    const res = await fetch('/api/me', { credentials: 'include' })
    if (res.status === 401) return { kind: 'unauthorized' }
    if (!res.ok) return { kind: 'unreachable' }
    const body = (await res.json()) as { accountId?: unknown; role?: unknown }
    if (typeof body.accountId !== 'string' || (body.role !== 'admin' && body.role !== 'user')) {
      return { kind: 'unreachable' }
    }
    return { kind: 'ok', accountId: body.accountId, role: body.role }
  } catch {
    return { kind: 'unreachable' }
  }
}

async function fetchProfile(): Promise<{ name: string; email: string } | null> {
  try {
    const res = await fetch('/api/auth/get-session', { credentials: 'include' })
    if (!res.ok) return null
    const body = (await res.json()) as { user?: { name?: unknown; email?: unknown } } | null
    const u = body?.user
    if (u && typeof u.name === 'string' && typeof u.email === 'string') {
      return { name: u.name, email: u.email }
    }
  } catch {
    // o perfil é só rótulo; o que vale é /api/me
  }
  return null
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionValue['status']>('loading')
  const [user, setUser] = useState<SessionUser | null>(null)
  const [offline, setOffline] = useState(false)
  const [expired, setExpired] = useState(false)
  const [switching, setSwitching] = useState<StoredSession | null>(null)
  const runId = useRef(0)

  const enter = useCallback((s: StoredSession) => {
    writeStored(s)
    setUser({ name: s.name, email: s.email, role: s.role })
    setOffline(false)
    setExpired(false)
    setStatus('signed-in')
  }, [])

  const refresh = useCallback(async () => {
    const id = ++runId.current
    const result = await probe()
    if (id !== runId.current) return
    const saved = readStored()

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
      setExpired(saved !== null)
      setUser(null)
      setStatus('signed-out')
      return
    }

    const profile = await fetchProfile()
    if (id !== runId.current) return
    const known = saved && saved.accountId === result.accountId ? saved : null
    const next: StoredSession = {
      accountId: result.accountId,
      name: profile?.name ?? known?.name ?? '',
      email: profile?.email ?? known?.email ?? '',
      role: result.role,
    }
    const bound = (await getSyncState(ctx)).accountId
    if (id !== runId.current) return
    if (bound !== null && bound !== result.accountId) {
      setSwitching(next)
      setStatus('loading')
      return
    }
    enter(next)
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
    setUser(null)
    setExpired(false)
    setStatus('signed-out')
  }, [])

  const confirmSwitch = useCallback(async () => {
    if (!switching) return
    await clearLocalData(ctx)
    const next = switching
    setSwitching(null)
    enter(next)
  }, [switching, enter])

  const value = useMemo<SessionValue>(
    () => ({ status, user, offline, expired, signIn, signOut }),
    [status, user, offline, expired, signIn, signOut],
  )

  return (
    <SessionContext.Provider value={value}>
      {children}
      <AccountSwitchDialog
        open={switching !== null}
        onConfirm={() => void confirmSwitch()}
        onCancel={() => void signOut()}
      />
    </SessionContext.Provider>
  )
}
