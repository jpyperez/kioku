/// Service worker (vite-plugin-pwa, estratégia injectManifest).
/// Compilado pelo Vite como worker; o tsconfig do app usa a lib DOM, então os tipos do worker são mínimos e locais.

import type { WorkboxPlugin } from 'workbox-core'
import { clientsClaim } from 'workbox-core'
import { ExpirationPlugin } from 'workbox-expiration'
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { CacheFirst } from 'workbox-strategies'

const DEFAULT_TITLE = 'Kioku'
// Igual ao texto enviado por apps/api/src/push/run-reminders.ts (o sw não importa o core para não empacotá-lo inteiro).
const DEFAULT_BODY = 'Hora de estudar — sua meta de hoje ainda está aberta.'

/** Devolve `url` como caminho+query+hash se for da mesma origem; senão `/`. */
function sameOriginPath(url: string | undefined, origin: string): string {
  if (!url) return '/'
  try {
    const parsed = new URL(url, origin)
    if (parsed.origin !== origin) return '/'
    return `${parsed.pathname}${parsed.search}${parsed.hash}`
  } catch {
    return '/'
  }
}

/** Converte o payload do push em título e opções da notificação. Nunca lança. */
export function pushNotification(
  data: unknown,
  origin: string = globalThis.location?.origin ?? 'http://localhost',
): { title: string; options: NotificationOptions } {
  const obj = data && typeof data === 'object' ? (data as Record<string, unknown>) : {}
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined)
  return {
    title: str(obj.title) ?? DEFAULT_TITLE,
    options: {
      body: str(obj.body) ?? DEFAULT_BODY,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: sameOriginPath(str(obj.url), origin) },
    },
  }
}

interface ClientLike {
  focus(): Promise<unknown>
}
interface ClientsLike {
  matchAll(options: {
    type: 'window'
    includeUncontrolled: boolean
  }): Promise<readonly ClientLike[]>
  openWindow(url: string): Promise<unknown>
}

/** Foca uma janela do app já aberta; sem nenhuma, abre `url`. */
export async function focusOrOpen(clients: ClientsLike, url: string): Promise<void> {
  const open = await clients.matchAll({ type: 'window', includeUncontrolled: true })
  const first = open[0]
  if (first) {
    await first.focus()
    return
  }
  await clients.openWindow(url)
}

interface SubscriptionLike {
  options?: { applicationServerKey: ArrayBuffer | null }
  toJSON(): unknown
}
interface PushManagerLike {
  subscribe(options: {
    userVisibleOnly: boolean
    applicationServerKey: ArrayBuffer
  }): Promise<SubscriptionLike>
}

/**
 * O navegador trocou a assinatura push (`pushsubscriptionchange`): assina de novo com a mesma
 * chave do servidor e registra a nova na conta. Sem a chave antiga (Safari não a informa) ou sem
 * sessão (401), não há o que fazer: o lembrete volta quando o usuário o reativa nos Ajustes.
 * Nunca lança.
 */
export async function renewSubscription(
  pushManager: PushManagerLike,
  event: { oldSubscription?: SubscriptionLike | null; newSubscription?: SubscriptionLike | null },
  fetchFn: typeof fetch,
): Promise<void> {
  try {
    let next = event.newSubscription ?? null
    if (!next) {
      const key = event.oldSubscription?.options?.applicationServerKey
      if (!key) return
      next = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    }
    const json = next.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } }
    if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return
    await fetchFn('/api/push/subscribe', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      }),
    })
  } catch {
    // sem rede ou assinatura recusada: fica para o usuário reativar nos Ajustes
  }
}

interface WorkerEvent {
  waitUntil(promise: Promise<unknown>): void
}
interface PushEventLike extends WorkerEvent {
  data: { json(): unknown } | null
}
interface NotificationClickEventLike extends WorkerEvent {
  notification: { close(): void; data?: { url?: string } }
}
interface SubscriptionChangeEventLike extends WorkerEvent {
  oldSubscription?: SubscriptionLike | null
  newSubscription?: SubscriptionLike | null
}
declare global {
  interface Window {
    // Substituído pelo vite-plugin-pwa no build (precisa aparecer literalmente como self.__WB_MANIFEST).
    __WB_MANIFEST: Array<string | { url: string; revision: string | null }>
  }
}

interface WorkerScope {
  registration: {
    showNotification(title: string, options?: NotificationOptions): Promise<void>
    pushManager: PushManagerLike
  }
  clients: ClientsLike
  skipWaiting(): Promise<void>
  addEventListener(type: 'push', listener: (e: PushEventLike) => void): void
  addEventListener(
    type: 'pushsubscriptionchange',
    listener: (e: SubscriptionChangeEventLike) => void,
  ): void
  addEventListener(
    type: 'notificationclick',
    listener: (e: NotificationClickEventLike) => void,
  ): void
}

function registerHandlers(scope: WorkerScope): void {
  // autoUpdate: a nova versão assume sem diálogo.
  void scope.skipWaiting()
  clientsClaim()

  precacheAndRoute(self.__WB_MANIFEST)
  cleanupOutdatedCaches()
  // O callback do OAuth (/api/auth/callback/google) é uma navegação; o SW não pode devolver a casca.
  registerRoute(
    new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/api\//] }),
  )

  // Fontes fora do pré-cache (kanji e hangul raros): na primeira vez baixa, depois fica salva.
  registerRoute(
    ({ request }) => request.destination === 'font',
    // O conjunto fixo tem 154 fatias fora do pré-cache: o teto de 200 nunca expulsa uma fatia em
    // uso normal, e `purgeOnQuotaError` apaga este cache (e só ele) se o aparelho ficar sem espaço.
    new CacheFirst({
      cacheName: 'kioku-fonts',
      // `as` porque o tipo do ExpirationPlugin não passa em `exactOptionalPropertyTypes`.
      plugins: [
        new ExpirationPlugin({ maxEntries: 200, purgeOnQuotaError: true }) as WorkboxPlugin,
      ],
    }),
  )

  scope.addEventListener('push', (event) => {
    let data: unknown
    try {
      data = event.data?.json()
    } catch {
      data = undefined
    }
    const { title, options } = pushNotification(data)
    event.waitUntil(scope.registration.showNotification(title, options))
  })

  scope.addEventListener('pushsubscriptionchange', (event) => {
    event.waitUntil(renewSubscription(scope.registration.pushManager, event, fetch))
  })

  scope.addEventListener('notificationclick', (event) => {
    event.notification.close()
    event.waitUntil(focusOrOpen(scope.clients, event.notification.data?.url ?? '/'))
  })
}

// Só dentro de um worker; importar este módulo em testes (jsdom) não tem efeitos.
if ('WorkerGlobalScope' in globalThis) registerHandlers(globalThis as unknown as WorkerScope)
