import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  type RouterHistory,
} from '@tanstack/react-router'
import { DecksPage } from './features/decks/decks-page'
import { AppShell } from './shell/app-shell'
import { t } from './strings/pt-BR'

function Placeholder({ title }: { title: string }) {
  return (
    <div>
      <h1>{title}</h1>
    </div>
  )
}

const rootRoute = createRootRoute({ component: AppShell })

const todayRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: () => <Placeholder title={t.today.title} />,
})
const decksRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/baralhos',
  component: DecksPage,
})
const deckRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/baralhos/$deckId',
  component: () => <Placeholder title={t.decks.title} />,
})
const newNoteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/nota/novo',
  validateSearch: (s: Record<string, unknown>): { deck?: string } =>
    typeof s.deck === 'string' ? { deck: s.deck } : {},
  component: () => <Placeholder title={t.editor.titleNew} />,
})
const noteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/nota/$noteId',
  component: () => <Placeholder title={t.editor.titleEdit} />,
})
const reviewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/revisao',
  validateSearch: (s: Record<string, unknown>): { deck?: string } =>
    typeof s.deck === 'string' ? { deck: s.deck } : {},
  component: () => <Placeholder title={t.review.title} />,
})
const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/ajustes',
  component: () => <Placeholder title={t.settings.title} />,
})

export const routeTree = rootRoute.addChildren([
  todayRoute,
  decksRoute,
  deckRoute,
  newNoteRoute,
  noteRoute,
  reviewRoute,
  settingsRoute,
])

export function createAppRouter(history?: RouterHistory) {
  return createRouter({ routeTree, ...(history ? { history } : {}) })
}

export const router = createAppRouter()

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

export { createMemoryHistory }
