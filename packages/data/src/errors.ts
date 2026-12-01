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
    this.name = 'DataError'
  }
}
