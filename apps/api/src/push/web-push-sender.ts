import { sendNotification, setVapidDetails } from 'web-push'
import type { PushConfig } from './config'
import type { PushSender } from './types'

const SEND_TIMEOUT_MS = 10_000

/** Sender real: 404/410 do serviço de push viram 'gone'; qualquer outro erro é relançado. */
export function createWebPushSender(
  cfg: Pick<PushConfig, 'publicKey' | 'privateKey' | 'subject'>,
): PushSender {
  setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey)
  return async (sub, payload) => {
    try {
      await sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload,
        // timeout: um serviço de push pendurado não pode estourar o maxDuration (30 s) do run inteiro.
        { TTL: 3600, timeout: SEND_TIMEOUT_MS },
      )
      return 'ok'
    } catch (err) {
      const status = (err as { statusCode?: unknown } | null)?.statusCode
      if (status === 404 || status === 410) return 'gone'
      throw err
    }
  }
}
