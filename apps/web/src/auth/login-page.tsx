import { useState } from 'react'
import { t } from '../strings/pt-BR'
import { Button } from '../ui/button'
import { useSession } from './session'

/**
 * Motivo da volta do Google (`/?error=<código>`), lido uma vez e tirado da barra de endereço para
 * não reaparecer ao recarregar. `signup_requires_invite` → conta sem convite; outro código (ex.:
 * cancelou no Google) → erro genérico.
 */
function takeRedirectError(): 'not-allowed' | 'generic' | null {
  try {
    const url = new URL(window.location.href)
    const code = url.searchParams.get('error')
    if (code === null) return null
    url.searchParams.delete('error')
    url.searchParams.delete('error_description')
    window.history.replaceState(window.history.state, '', url)
    return code === 'signup_requires_invite' ? 'not-allowed' : 'generic'
  } catch {
    return null
  }
}

export function LoginPage() {
  const { signIn, offline, expired } = useSession()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [redirectError] = useState(takeRedirectError)

  async function enter() {
    setBusy(true)
    setFailed(false)
    try {
      await signIn()
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-surface px-6 pt-[max(env(safe-area-inset-top),24px)] pb-[max(env(safe-area-inset-bottom),24px)] text-center font-ui text-ink">
      <div className="flex max-w-sm flex-col gap-2">
        <h1 className="font-content text-4xl font-semibold">{t.auth.title}</h1>
        <p className="text-ink-muted">{t.auth.tagline}</p>
      </div>
      <div className="flex w-full max-w-sm flex-col gap-3">
        {expired ? (
          <p role="status" className="text-ink">
            {t.auth.sessionExpired}
          </p>
        ) : null}
        {offline ? <p className="text-ink-muted">{t.auth.needsInternet}</p> : null}
        <Button variant="primary" disabled={busy} onClick={() => void enter()}>
          {t.auth.signInGoogle}
        </Button>
        {failed || redirectError === 'generic' ? (
          <p role="alert" className="text-danger">
            {t.auth.signInError}
          </p>
        ) : null}
        {redirectError === 'not-allowed' && !failed ? (
          <p role="alert" className="text-danger">
            {t.auth.notAllowed}
          </p>
        ) : null}
      </div>
    </main>
  )
}
