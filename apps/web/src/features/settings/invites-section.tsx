import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useSession } from '../../auth/session'
import { t } from '../../strings/pt-BR'
import { Button } from '../../ui/button'

type Status = 'pendente' | 'usado' | 'expirado' | 'revogado'
interface InviteRow {
  id: string
  createdAt: string
  expiresAt: string
  status: Status
  usedByEmail: string | null
}
type Problem = 'load' | 'action' | 'offline' | 'forbidden' | 'unauthorized'

const when = (iso: string) =>
  new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso))

class HttpError extends Error {
  constructor(readonly status: number) {
    super(String(status))
  }
}

async function call(path: string, method: 'GET' | 'POST' | 'DELETE'): Promise<unknown> {
  const res = await fetch(path, { method, credentials: 'same-origin' })
  if (!res.ok) throw new HttpError(res.status)
  try {
    return await res.json()
  } catch {
    // 200 com corpo ilegível (proxy, portal cativo): é falha do servidor, não falta de conexão.
    throw new HttpError(res.status)
  }
}

function problemOf(e: unknown, fallback: 'load' | 'action'): Problem {
  if (e instanceof HttpError) {
    if (e.status === 401) return 'unauthorized'
    if (e.status === 403) return 'forbidden'
    return fallback
  }
  return 'offline'
}

export function InvitesSection() {
  const { user } = useSession()
  if (user?.role !== 'admin') return null
  return <AdminInvites />
}

function AdminInvites() {
  const s = t.settings.invites
  const linkId = useId()
  const [rows, setRows] = useState<InviteRow[] | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [busy, setBusy] = useState(false)
  const [link, setLink] = useState<string | null>(null)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const linkRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    try {
      const body = (await call('/api/invites', 'GET')) as { invites: InviteRow[] }
      setRows(body.invites)
      setProblem(null)
    } catch (e) {
      setProblem(problemOf(e, 'load'))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function create() {
    setBusy(true)
    setCopyState('idle')
    try {
      const body = (await call('/api/invites', 'POST')) as { link: string }
      setLink(body.link)
      setProblem(null)
      await load()
    } catch (e) {
      setProblem(problemOf(e, 'action'))
    } finally {
      setBusy(false)
    }
  }

  // Revogar é reversível (basta criar outro convite), então não pede confirmação.
  async function revoke(id: string) {
    try {
      await call(`/api/invites/${encodeURIComponent(id)}`, 'DELETE')
      await load()
    } catch (e) {
      setProblem(problemOf(e, 'action'))
    }
  }

  async function copy() {
    if (!link) return
    try {
      if (!navigator.clipboard) throw new Error('clipboard')
      await navigator.clipboard.writeText(link)
      setCopyState('copied')
    } catch {
      setCopyState('failed')
      linkRef.current?.select()
    }
  }

  return (
    <section className="flex flex-col gap-3" aria-labelledby="sec-invites">
      <h2 id="sec-invites" className="font-content text-xl">
        {s.heading}
      </h2>
      <div>
        <Button onClick={() => void create()} disabled={busy}>
          {busy ? s.creating : s.create}
        </Button>
      </div>
      {link ? (
        <div className="flex flex-col gap-2">
          <label htmlFor={linkId} className="text-sm text-ink-muted">
            {s.linkLabel}
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id={linkId}
              ref={linkRef}
              readOnly
              value={link}
              className="min-h-11 min-w-0 flex-1 rounded-control border border-line bg-surface px-3 text-base text-ink focus-visible:outline-2 focus-visible:outline-focus"
            />
            <Button onClick={() => void copy()}>{s.copy}</Button>
          </div>
          <p className="text-sm text-ink-muted">{s.linkNotice}</p>
          <p role="status" className="text-sm">
            {copyState === 'copied' ? s.copied : copyState === 'failed' ? s.copyFailed : ''}
          </p>
        </div>
      ) : null}
      {problem ? (
        <p role="alert" className="text-danger">
          {problem === 'load' ? s.loadError : problem === 'action' ? s.actionError : s[problem]}
        </p>
      ) : null}
      {rows === null ? (
        problem ? null : (
          <p className="text-ink-muted">{s.loading}</p>
        )
      ) : rows.length === 0 ? (
        <p className="text-ink-muted">{s.empty}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="font-medium">{s.status[r.status]}</p>
                <p className="text-sm text-ink-muted">
                  {r.status === 'usado' && r.usedByEmail
                    ? s.usedBy(r.usedByEmail)
                    : r.status === 'pendente'
                      ? s.expires(when(r.expiresAt))
                      : s.created(when(r.createdAt))}
                </p>
              </div>
              {r.status === 'pendente' ? (
                <Button
                  variant="danger"
                  aria-label={s.revokeLabel(when(r.createdAt))}
                  onClick={() => void revoke(r.id)}
                >
                  {s.revoke}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
