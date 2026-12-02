import { useSession } from '../../auth/session'
import { t } from '../../strings/pt-BR'
import { useSyncStatus, useSyncTrigger } from '../../sync/sync-provider'
import { Button } from '../../ui/button'

function formatWhen(ms: number): string {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(
    new Date(ms),
  )
}

export function AccountSection() {
  const { user, signOut, signIn } = useSession()
  const { state, lastSyncAt, pending, rejectedCount } = useSyncStatus()
  const trigger = useSyncTrigger()
  const a = t.settings.account
  const syncing = state === 'syncing'
  return (
    <section className="flex flex-col gap-3" aria-labelledby="sec-account">
      <h2 id="sec-account" className="font-content text-xl">
        {a.heading}
      </h2>
      {user ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-medium">{user.name}</p>
            <p className="truncate text-sm text-ink-muted">{user.email}</p>
          </div>
          <Button onClick={() => void signOut()}>{a.signOut}</Button>
        </div>
      ) : null}
      <p className="text-sm text-ink-muted">
        {lastSyncAt === null ? a.neverSynced : a.lastSync(formatWhen(lastSyncAt))}
      </p>
      <p className="text-sm text-ink-muted">{a.pending(pending)}</p>
      {rejectedCount > 0 ? (
        <p className="text-sm text-danger">{a.rejected(rejectedCount)}</p>
      ) : null}
      {state === 'unauthorized' ? (
        <div role="alert" className="flex flex-col items-start gap-2 text-danger">
          <p>{a.unauthorized}</p>
          <Button onClick={() => void signIn()}>{a.signInAgain}</Button>
        </div>
      ) : null}
      {state === 'mismatch' ? (
        <p role="alert" className="text-danger">
          {a.mismatch}
        </p>
      ) : null}
      {state === 'offline' ? <p className="text-sm text-ink-muted">{a.offline}</p> : null}
      {state === 'error' ? (
        <p role="alert" className="text-danger">
          {a.error}
        </p>
      ) : null}
      <div>
        <Button onClick={trigger} disabled={syncing}>
          {syncing ? a.syncing : a.syncNow}
        </Button>
      </div>
    </section>
  )
}
