import { Link, Outlet, useRouterState } from '@tanstack/react-router'
import { Suspense } from 'react'
import { LoginPage } from '../auth/login-page'
import { useSession } from '../auth/session'
import { refreshLiveData } from '../data/app-data'
import { t } from '../strings/pt-BR'
import { useSyncTrigger } from '../sync/sync-provider'
import { Button } from '../ui/button'
import { DecksIcon, ProgressIcon, SettingsIcon, TodayIcon } from '../ui/icons'
import { PullToRefresh } from '../ui/pull-to-refresh'
import { ToastProvider } from '../ui/toast'

const items = [
  { to: '/', label: t.nav.today, exact: true, Icon: TodayIcon },
  { to: '/baralhos', label: t.nav.decks, exact: false, Icon: DecksIcon },
  { to: '/progresso', label: t.nav.progress, exact: false, Icon: ProgressIcon },
  { to: '/ajustes', label: t.nav.settings, exact: false, Icon: SettingsIcon },
] as const

/** Rotas que abrem sem login (o convite). */
const publicPrefixes = ['/convite/']

export function isPublicPath(pathname: string): boolean {
  return publicPrefixes.some((p) => pathname.startsWith(p))
}

export function AppShell() {
  const { status, failed, retry } = useSession()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  if (isPublicPath(pathname)) return <Outlet />
  if (failed) {
    return (
      <div className="grid min-h-dvh place-items-center bg-surface px-6 text-center font-ui text-ink">
        <div className="flex flex-col items-center gap-4">
          <p role="alert">{t.auth.loadError}</p>
          <Button onClick={retry}>{t.auth.retry}</Button>
        </div>
      </div>
    )
  }
  if (status === 'loading') {
    return (
      <div
        role="status"
        className="grid min-h-dvh place-items-center bg-surface font-ui text-ink-muted"
      >
        {t.auth.loading}
      </div>
    )
  }
  if (status === 'signed-out') return <LoginPage />
  return (
    <ToastProvider>
      <AppLayout />
    </ToastProvider>
  )
}

function AppLayout() {
  // Durante a revisão a navegação some: a tela inteira é do cartão.
  const studying = useRouterState({ select: (s) => s.location.pathname.startsWith('/revisao') })
  const triggerSync = useSyncTrigger()
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-surface text-ink md:flex-row-reverse">
      {studying ? null : (
        <PullToRefresh
          onRefresh={() => {
            // Sincroniza (o que chegar atualiza as telas sozinho) e já recalcula o que depende
            // do relógio.
            triggerSync()
            refreshLiveData()
          }}
        />
      )}
      <main
        data-scroll-root
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden font-ui [overscroll-behavior-y:contain] pt-[env(safe-area-inset-top)]"
      >
        <Suspense fallback={null}>
          <Outlet />
        </Suspense>
      </main>
      {studying ? null : (
        <nav
          aria-label={t.nav.label}
          className="flex shrink-0 justify-around nav-bar border-t border-line pt-2 pb-[max(env(safe-area-inset-bottom),12px)] md:w-48 md:flex-col md:justify-start md:gap-1 md:border-t-0 md:border-r md:p-3"
        >
          {items.map((it) => (
            <Link
              key={it.to}
              to={it.to}
              activeOptions={{ exact: it.exact }}
              className="flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-control px-3 text-sm text-ink-muted focus-visible:outline-2 focus-visible:outline-focus md:flex-row md:justify-start md:gap-2 md:text-base data-[status=active]:font-semibold data-[status=active]:text-accent"
            >
              <it.Icon className="size-6 shrink-0" />
              {it.label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  )
}
