import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  type RouterHistory,
} from '@tanstack/react-router'
import { DeckNotesPage } from './features/decks/deck-notes-page'
import { DecksPage } from './features/decks/decks-page'
import { NoteEditor } from './features/editor/note-editor'
import { InvitePage } from './features/invite/invite-page'
import { ProgressPage } from './features/progress/progress-page'
import { ReviewPage } from './features/review/review-page'
import { SearchPage } from './features/search/search-page'
import { SettingsPage } from './features/settings/settings-page'
import { TodayPage } from './features/today/today-page'
import { AppShell } from './shell/app-shell'

const rootRoute = createRootRoute({ component: AppShell })

const todayRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: TodayPage,
})
const decksRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/baralhos',
  validateSearch: (s: Record<string, unknown>): { novo?: true } =>
    s.novo === true || s.novo === 'true' ? { novo: true } : {},
  component: DecksRoute,
})
const deckRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/baralhos/$deckId',
  component: DeckNotesRoute,
})
const newNoteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/nota/novo',
  validateSearch: (s: Record<string, unknown>): { deck?: string } =>
    typeof s.deck === 'string' ? { deck: s.deck } : {},
  component: NewNotePage,
})
const noteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/nota/$noteId',
  component: EditNotePage,
})
const reviewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/revisao',
  validateSearch: (s: Record<string, unknown>): { deck?: string; mais?: true } => ({
    ...(typeof s.deck === 'string' ? { deck: s.deck } : {}),
    ...(s.mais === true || s.mais === 'true' ? { mais: true as const } : {}),
  }),
  component: ReviewRoute,
})
const progressRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/progresso',
  component: ProgressPage,
})
const searchRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/busca',
  component: SearchPage,
})
const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/ajustes',
  component: SettingsPage,
})

const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/convite/$token',
  component: InviteRoute,
})

function InviteRoute() {
  const { token } = inviteRoute.useParams()
  return <InvitePage key={token} token={token} />
}

function DecksRoute() {
  const { novo } = decksRoute.useSearch()
  const navigate = decksRoute.useNavigate()
  return (
    <DecksPage
      initialCreate={novo === true}
      onCreateClosed={() => void navigate({ search: {}, replace: true })}
    />
  )
}

function DeckNotesRoute() {
  const { deckId } = deckRoute.useParams()
  return <DeckNotesPage key={deckId} deckId={deckId} />
}

function ReviewRoute() {
  const { deck, mais } = reviewRoute.useSearch()
  return <ReviewPage deckId={deck} more={mais === true} />
}

function NewNotePage() {
  const { deck } = newNoteRoute.useSearch()
  return <NoteEditor {...(deck ? { deckId: deck } : {})} />
}

function EditNotePage() {
  const { noteId } = noteRoute.useParams()
  return <NoteEditor noteId={noteId} />
}

export const routeTree = rootRoute.addChildren([
  todayRoute,
  decksRoute,
  deckRoute,
  newNoteRoute,
  noteRoute,
  reviewRoute,
  progressRoute,
  searchRoute,
  settingsRoute,
  inviteRoute,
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
