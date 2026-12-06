import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  type RouterHistory,
  useNavigate,
} from '@tanstack/react-router'
import { lazy } from 'react'
import { DeckNotesPage } from './features/decks/deck-notes-page'
import { DecksPage } from './features/decks/decks-page'
import { InvitePage } from './features/invite/invite-page'
import { ProgressPage } from './features/progress/progress-page'
import type { SearchParams } from './features/search/search-page'
import { TodayPage } from './features/today/today-page'
import { AppShell } from './shell/app-shell'

// Telas pesadas (Markdown, KaTeX, CSV, backup) saem do pacote inicial: o iPhone interpreta menos
// JavaScript na abertura. Os pedaços entram no pré-cache do PWA, então seguem abrindo offline.
const NoteEditor = lazy(() =>
  import('./features/editor/note-editor').then((m) => ({ default: m.NoteEditor })),
)
const ReviewPage = lazy(() =>
  import('./features/review/review-page').then((m) => ({ default: m.ReviewPage })),
)
const SearchPage = lazy(() =>
  import('./features/search/search-page').then((m) => ({ default: m.SearchPage })),
)
const SettingsPage = lazy(() =>
  import('./features/settings/settings-page').then((m) => ({ default: m.SettingsPage })),
)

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
  validateSearch: (s: Record<string, unknown>): { busca?: true; revisao?: true } => ({
    ...(s.busca === true || s.busca === 'true' ? { busca: true as const } : {}),
    ...(s.revisao === true || s.revisao === 'true' ? { revisao: true as const } : {}),
  }),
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
  validateSearch: (s: Record<string, unknown>): SearchParams => {
    const str = (v: unknown) => (typeof v === 'string' && v !== '' ? v : undefined)
    const estado = ['new', 'learning', 'learned', 'due', 'leech'].includes(s.estado as string)
      ? (s.estado as SearchParams['estado'])
      : undefined
    return {
      ...(str(s.q) ? { q: str(s.q) } : {}),
      ...(str(s.deck) ? { deck: str(s.deck) } : {}),
      ...(str(s.tag) ? { tag: str(s.tag) } : {}),
      ...(estado ? { estado } : {}),
    } as SearchParams
  },
  component: SearchRoute,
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
  const { busca, revisao } = noteRoute.useSearch()
  return <NoteEditor noteId={noteId} backToSearch={busca === true || revisao === true} />
}

function SearchRoute() {
  const params = searchRoute.useSearch()
  const navigate = useNavigate()
  return (
    <SearchPage
      params={params}
      onChange={(next) => void navigate({ to: '/busca', search: next, replace: true })}
    />
  )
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
