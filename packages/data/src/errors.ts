export type DataErrorCode =
  | 'invalid_name'
  | 'invalid_note'
  | 'invalid_settings'
  | 'deck_not_found'
  | 'note_not_found'
  | 'card_not_found'
  | 'card_inactive'
  | 'invalid_backup'

export class DataError extends Error {
  constructor(
    readonly code: DataErrorCode,
    message: string,
  ) {
    super(message)
    // Não usar 'DataError': é nome de DOMException e o Dexie embrulha erros com esse `name`
    // lançados dentro de transações (mapError), perdendo a classe e o `code`.
    this.name = 'KiokuDataError'
  }
}
