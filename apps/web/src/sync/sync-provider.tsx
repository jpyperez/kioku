import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useSession } from '../auth/session'
import { ctx } from '../data/app-data'
import { createHttpTransport } from './http-transport'
import { type SyncRunner, type SyncStatus, startSyncRunner } from './sync-runner'

export interface SyncContextValue {
  status: SyncStatus
  trigger(): void
}

const IDLE: SyncStatus = { state: 'idle', lastSyncAt: null, pending: 0, rejectedCount: 0 }

/** Sem provedor (testes de telas): estado ocioso e `trigger` que não faz nada. */
export const SyncContext = createContext<SyncContextValue>({ status: IDLE, trigger: () => {} })

export function useSyncStatus(): SyncStatus {
  return useContext(SyncContext).status
}

export function useSyncTrigger(): () => void {
  return useContext(SyncContext).trigger
}

/**
 * Liga o runner só com sessão confirmada pelo servidor nesta execução (`verified`): a sessão
 * lembrada sozinha (`signed-in` sem `verified`) nunca dispara sync, para não empurrar dados de
 * uma conta que o servidor ainda não reconheceu.
 */
export function SyncProvider({ children }: { children: ReactNode }) {
  const { status: sessionStatus, verified, retry } = useSession()
  const [status, setStatus] = useState<SyncStatus>(IDLE)
  const runnerRef = useRef<SyncRunner | null>(null)
  const active = sessionStatus === 'signed-in' && verified
  const retryRef = useRef(retry)
  retryRef.current = retry

  useEffect(() => {
    if (!active) {
      setStatus(IDLE)
      return
    }
    const runner = startSyncRunner(ctx, createHttpTransport())
    runnerRef.current = runner
    const off = runner.subscribe(setStatus)
    return () => {
      off()
      runner.stop()
      if (runnerRef.current === runner) runnerRef.current = null
    }
  }, [active])

  // O runner trava em `unauthorized`/`mismatch`; pedir à sessão que reavalie (uma vez por
  // transição) faz o login ou o AccountSwitchDialog aparecer pela própria sondagem dela.
  const halted = status.state === 'unauthorized' || status.state === 'mismatch'
  useEffect(() => {
    if (halted) retryRef.current()
  }, [halted])

  const value = useMemo<SyncContextValue>(
    () => ({ status, trigger: () => runnerRef.current?.trigger() }),
    [status],
  )
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>
}
