/** Envia um payload a uma assinatura; 'gone' = o serviço de push disse que ela não existe mais (404/410). */
export type PushSender = (
  sub: { endpoint: string; p256dh: string; auth: string },
  payload: string,
) => Promise<'ok' | 'gone'>
