import type { Ctx } from '@kioku/data'
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router'
import { render } from '@testing-library/react'
import { SessionContext, type SessionValue } from './auth/session'
import { setCtxForTests } from './data/app-data'
import { createAppRouter } from './router'
import { makeTestCtx } from './test-utils'
import { ThemeProvider } from './theme/theme-provider'

/** Sessão já entrada, para os testes de tela que não tratam de login. */
export const signedInSession: SessionValue = {
  status: 'signed-in',
  user: { name: 'Teste', email: 'teste@example.com', role: 'user' },
  offline: false,
  expired: false,
  verified: true,
  failed: false,
  retry: () => {},
  signIn: async () => {},
  signOut: async () => {},
}

/** Monta o app inteiro numa rota, sobre um banco falso novo (ou o `ctx` dado). */
export function renderApp(path: string, ctx: ReturnType<typeof makeTestCtx> = makeTestCtx()) {
  setCtxForTests(ctx as Ctx)
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }))
  const view = render(
    <ThemeProvider>
      <SessionContext.Provider value={signedInSession}>
        <RouterProvider router={router} />
      </SessionContext.Provider>
    </ThemeProvider>,
  )
  return { ctx, router, ...view }
}
