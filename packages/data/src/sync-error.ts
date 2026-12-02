/**
 * - `too_large`: o servidor recusou o corpo do pedido (HTTP 413); o ciclo tenta lotes menores.
 * - `rejected`: o servidor recusou o conteúdo do pedido (HTTP 400); o ciclo divide o lote até
 *   achar o registro recusado e o isola (`meta.rejected`), sem apagá-lo.
 * - `account_mismatch`: a conta vinculada ao aparelho não é a da sessão (ou o vínculo sumiu).
 */
export type SyncErrorCode =
  | 'unauthorized'
  | 'network'
  | 'account_mismatch'
  | 'server'
  | 'too_large'
  | 'rejected'

export class SyncError extends Error {
  readonly code: SyncErrorCode

  constructor(code: SyncErrorCode, message?: string) {
    super(message ?? code)
    this.name = 'SyncError'
    this.code = code
  }
}
