import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useSession } from '../../auth/session'
import { t } from '../../strings/pt-BR'
import { Button, buttonClass } from '../../ui/button'

type Phase = 'checking' | 'signing-in' | 'invalid' | 'network' | 'sign-in-failed'

/** Rota pública: valida o convite (que vira cookie) e segue para o login do Google. */
export function InvitePage({ token }: { token: string }) {
  const { signIn } = useSession()
  const [phase, setPhase] = useState<Phase>('checking')
  const [attempt, setAttempt] = useState(0)

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` reinicia a validação no "Tentar de novo"
  useEffect(() => {
    let cancelled = false
    setPhase('checking')
    async function run() {
      let res: Response
      try {
        res = await fetch('/api/invites/accept', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ token }),
        })
      } catch {
        if (!cancelled) setPhase('network')
        return
      }
      if (cancelled) return
      // Só 400 é "convite inválido"; 429, 5xx e afins são falhas passageiras: pedir nova tentativa.
      if (res.status === 400) {
        setPhase('invalid')
        return
      }
      if (!res.ok) {
        setPhase('network')
        return
      }
      setPhase('signing-in')
      try {
        await signIn()
      } catch {
        if (!cancelled) setPhase('sign-in-failed')
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [token, signIn, attempt])

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-surface px-6 pt-[max(env(safe-area-inset-top),24px)] pb-[max(env(safe-area-inset-bottom),24px)] text-center font-ui text-ink">
      <h1 className="font-content text-4xl font-semibold">{t.auth.title}</h1>
      {phase === 'checking' || phase === 'signing-in' ? (
        <p role="status" className="text-ink-muted">
          {t.invite.accepting}
        </p>
      ) : null}
      {phase === 'invalid' ? (
        <div className="flex flex-col items-center gap-4">
          <p role="alert">{t.invite.invalid}</p>
          <Link to="/" className={buttonClass('secondary')}>
            {t.invite.back}
          </Link>
        </div>
      ) : null}
      {phase === 'network' || phase === 'sign-in-failed' ? (
        <div className="flex flex-col items-center gap-4">
          <p role="alert" className="text-danger">
            {phase === 'network' ? t.invite.networkError : t.invite.signInError}
          </p>
          <Button onClick={() => setAttempt((n) => n + 1)}>{t.invite.retry}</Button>
        </div>
      ) : null}
    </main>
  )
}
