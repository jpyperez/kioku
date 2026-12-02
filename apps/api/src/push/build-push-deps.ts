import { errorTag } from '../log'
import { loadPushConfig, type PushConfig } from './config'
import type { PushSender } from './types'
import { createWebPushSender } from './web-push-sender'

/**
 * Monta a configuração e o sender de push, ou devolve null (push desligado, rotas respondem 503).
 * Variável ausente é o caso normal; valor malformado (o web-push lança ao validar as chaves VAPID
 * e o subject) é registrado só pelo `errorTag` e não derruba a API, que segue sem push.
 */
export function buildPushDeps(
  source: Record<string, string | undefined>,
): { config: PushConfig; send: PushSender } | null {
  const config = loadPushConfig(source)
  if (!config) return null
  try {
    return { config, send: createWebPushSender(config) }
  } catch (err) {
    console.error('push desligado: configuração VAPID inválida', errorTag(err))
    return null
  }
}
