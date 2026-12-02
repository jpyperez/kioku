import { getSettings, saveSettings } from '@kioku/data'
import { useEffect, useId, useState } from 'react'
import { useSession } from '../../auth/session'
import { ctx, useLiveData } from '../../data/app-data'
import { messageOf } from '../../data/messages'
import { t } from '../../strings/pt-BR'
import { Button } from '../../ui/button'
import {
  disablePush,
  enablePush,
  hasLocalSubscription,
  PushError,
  pushSupport,
} from './push-client'

const DEFAULT_TIME = '20:00'

const inputClass =
  'min-h-11 w-full min-w-0 max-w-full rounded-control border border-line bg-surface px-3 text-base text-ink focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-60'

export function ReminderSection() {
  const settings = useLiveData(getSettings)
  const { user } = useSession()
  const timeId = useId()
  const r = t.settings.reminder
  const [draftTime, setDraftTime] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>()
  const support = pushSupport()

  const on = settings?.reminderAt != null
  const time = settings?.reminderAt ?? draftTime ?? DEFAULT_TIME
  const blocked = support !== 'ready' || !user
  // Desligar é sempre possível; só ligar depende do suporte e da conta.
  const disabled = busy || !settings || (!on && blocked)
  const [localSub, setLocalSub] = useState<boolean | undefined>()

  useEffect(() => {
    if (!on || blocked) {
      setLocalSub(undefined)
      return
    }
    let alive = true
    void hasLocalSubscription().then((has) => {
      if (alive) setLocalSub(has)
    })
    return () => {
      alive = false
    }
  }, [on, blocked])

  async function activateHere() {
    setError(undefined)
    setBusy(true)
    try {
      await enablePush()
      setLocalSub(true)
    } catch (e) {
      setError(e instanceof PushError ? e.message : messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  async function toggle(next: boolean) {
    setError(undefined)
    setBusy(true)
    try {
      if (next) {
        // A permissão é pedida aqui, dentro do clique; só depois de dar certo o horário é gravado.
        await enablePush()
        await saveSettings(ctx, { reminderAt: time })
      } else {
        await saveSettings(ctx, { reminderAt: null })
        await disablePush().catch(() => setError(r.disableFailed))
      }
    } catch (e) {
      setError(e instanceof PushError ? e.message : messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  async function changeTime(value: string) {
    if (value === '') return
    setDraftTime(value)
    if (!on) return
    setError(undefined)
    try {
      await saveSettings(ctx, { reminderAt: value })
    } catch (e) {
      setError(messageOf(e))
    }
  }

  const note =
    support === 'unsupported'
      ? r.unsupported
      : support === 'needs-install'
        ? r.needsInstall
        : support === 'denied'
          ? r.denied
          : !user
            ? r.signedOut
            : undefined

  return (
    <section className="flex flex-col gap-4" aria-labelledby="sec-reminder">
      <h2 id="sec-reminder" className="font-content text-xl">
        {r.heading}
      </h2>
      {note ? <p className="text-sm text-ink-muted">{note}</p> : null}
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          className="size-5"
          checked={on}
          disabled={disabled}
          onChange={(e) => void toggle(e.target.checked)}
        />
        {r.toggle}
      </label>
      {on && localSub === false ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-ink-muted">{r.notOnDevice}</p>
          <Button onClick={() => void activateHere()} disabled={busy}>
            {r.activateHere}
          </Button>
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        <label htmlFor={timeId} className="text-sm text-ink-muted">
          {r.time}
        </label>
        <input
          id={timeId}
          type="time"
          className={inputClass}
          value={time}
          disabled={blocked || !settings}
          onChange={(e) => void changeTime(e.target.value)}
        />
      </div>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </section>
  )
}
