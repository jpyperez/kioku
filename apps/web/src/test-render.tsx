import type { Ctx } from '@kioku/data'
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router'
import { render } from '@testing-library/react'
import { setCtxForTests } from './data/app-data'
import { createAppRouter } from './router'
import { makeTestCtx } from './test-utils'
import { ThemeProvider } from './theme/theme-provider'

/** Monta o app inteiro numa rota, sobre um banco falso novo (ou o `ctx` dado). */
export function renderApp(path: string, ctx: ReturnType<typeof makeTestCtx> = makeTestCtx()) {
  setCtxForTests(ctx as Ctx)
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }))
  const view = render(
    <ThemeProvider>
      <RouterProvider router={router} />
    </ThemeProvider>,
  )
  return { ctx, router, ...view }
}
