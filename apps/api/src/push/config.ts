export interface PushConfig {
  publicKey: string
  privateKey: string
  subject: string
  cronSecret: string
}

/** Push é opcional: sem as quatro variáveis o recurso fica desligado (null), sem erro. */
export function loadPushConfig(source: Record<string, string | undefined>): PushConfig | null {
  const publicKey = source.VAPID_PUBLIC_KEY?.trim()
  const privateKey = source.VAPID_PRIVATE_KEY?.trim()
  const subject = source.VAPID_SUBJECT?.trim()
  const cronSecret = source.CRON_SECRET?.trim()
  if (!publicKey || !privateKey || !subject || !cronSecret) return null
  return { publicKey, privateKey, subject, cronSecret }
}
