import { t } from '../../strings/pt-BR'

export type PushSupport = 'unsupported' | 'needs-install' | 'denied' | 'ready'

export interface PushEnv {
  serviceWorker: boolean
  pushManager: boolean
  notification: boolean
  permission: NotificationPermission
  ios: boolean
  standalone: boolean
}

/** Erro com mensagem já em português, própria para a tela. */
export class PushError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'KiokuPushError'
  }
}

function currentEnv(): PushEnv {
  const nav = typeof navigator === 'undefined' ? undefined : navigator
  const ua = nav?.userAgent ?? ''
  const ios =
    /iPad|iPhone|iPod/.test(ua) || (nav?.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1)
  const standalone =
    (nav as { standalone?: boolean } | undefined)?.standalone === true ||
    (typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches)
  return {
    serviceWorker: nav !== undefined && 'serviceWorker' in nav,
    pushManager: typeof window !== 'undefined' && 'PushManager' in window,
    notification: typeof Notification !== 'undefined',
    permission: typeof Notification === 'undefined' ? 'default' : Notification.permission,
    ios,
    standalone,
  }
}

/** No iOS o Safari só expõe push a apps instalados; por isso essa checagem vem antes. */
export function pushSupport(env: PushEnv = currentEnv()): PushSupport {
  if (env.ios && !env.standalone) return 'needs-install'
  if (!env.serviceWorker || !env.pushManager || !env.notification) return 'unsupported'
  if (env.permission === 'denied') return 'denied'
  return 'ready'
}

function urlBase64ToUint8Array(b64: string): Uint8Array<ArrayBuffer> {
  const padded = (b64 + '='.repeat((4 - (b64.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/')
  const raw = atob(padded)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

async function call(url: string, method: string, body?: unknown): Promise<Response> {
  let res: Response
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      ...(body === undefined
        ? {}
        : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    })
  } catch {
    throw new PushError(t.settings.reminder.failed)
  }
  if (res.status === 401) throw new PushError(t.settings.reminder.unauthorized)
  if (!res.ok) throw new PushError(t.settings.reminder.failed)
  return res
}

const REGISTRATION_TIMEOUT_MS = 5000

/** Registro do service worker com espera limitada: `ready` nunca resolve sem SW registrado. */
async function registration(): Promise<ServiceWorkerRegistration> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new PushError(t.settings.reminder.noWorker)),
          REGISTRATION_TIMEOUT_MS,
        )
      }),
    ])
  } catch (e) {
    throw e instanceof PushError ? e : new PushError(t.settings.reminder.noWorker)
  } finally {
    clearTimeout(timer)
  }
}

function sameKey(sub: PushSubscription, key: Uint8Array): boolean {
  const current = sub.options?.applicationServerKey
  if (!current) return true // não dá para comparar: reaproveita
  const a = new Uint8Array(current)
  return a.length === key.length && a.every((b, i) => b === key[i])
}

/** Este aparelho tem assinatura de push? Nunca lança nem trava. */
export async function hasLocalSubscription(): Promise<boolean> {
  try {
    const reg = await registration()
    return (await reg.pushManager.getSubscription()) !== null
  } catch {
    return false
  }
}

/**
 * Pede a permissão (deve rodar dentro do gesto do usuário, sem `await` antes), assina o push e
 * registra a assinatura na conta. Reaproveita assinatura existente com a mesma chave; se o
 * servidor recusar, desfaz só a assinatura criada aqui.
 */
export async function enablePush(): Promise<void> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new PushError(t.settings.reminder.permissionDenied)

  const keyRes = await call('/api/push/vapid-key', 'GET')
  let publicKey: unknown
  try {
    publicKey = ((await keyRes.json()) as { publicKey?: unknown }).publicKey
  } catch {
    publicKey = undefined
  }
  if (typeof publicKey !== 'string') throw new PushError(t.settings.reminder.failed)

  const key = urlBase64ToUint8Array(publicKey)
  const reg = await registration()
  let sub: PushSubscription
  let created = false
  try {
    const existing = await reg.pushManager.getSubscription()
    if (existing && sameKey(existing, key)) {
      sub = existing
    } else {
      if (existing) await existing.unsubscribe()
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
      created = true
    }
  } catch {
    throw new PushError(t.settings.reminder.failed)
  }

  try {
    const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } }
    await call('/api/push/subscribe', 'POST', {
      endpoint: json.endpoint,
      keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth },
    })
  } catch (e) {
    if (created) await sub.unsubscribe().catch(() => {})
    throw e
  }
}

/** Remove a assinatura no servidor e no aparelho; sem registro ou assinatura, não faz nada. */
export async function disablePush(): Promise<void> {
  let sub: PushSubscription | null
  try {
    const reg = await registration()
    sub = await reg.pushManager.getSubscription()
  } catch {
    return
  }
  if (!sub) return
  try {
    await call('/api/push/subscribe', 'DELETE', { endpoint: sub.endpoint })
  } finally {
    await sub.unsubscribe().catch(() => {})
  }
}
