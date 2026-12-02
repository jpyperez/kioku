import type { DayMark, Deck, Note, ReviewLog, Settings } from './types'

export type SyncTable = 'decks' | 'notes' | 'reviewLogs' | 'dayMarks' | 'settings'

/** Registro como trafega na rede: sem `userId` (a conta vem da sessão). */
export type Wire<T> = Omit<T, 'userId'>

export interface SyncChanges {
  decks: Wire<Deck>[]
  notes: Wire<Note>[]
  reviewLogs: Wire<ReviewLog>[]
  dayMarks: Wire<DayMark>[]
  settings: Wire<Settings> | null
}

export interface SyncRequest {
  /**
   * Conta à qual o aparelho está vinculado. O servidor responde 409 (`account_mismatch`) sem
   * gravar nada se ela não for a da sessão.
   */
  accountId: string
  cursor: number
  changes: SyncChanges
}

export interface SyncResponse {
  accountId: string
  changes: SyncChanges
  nextCursor: number
  hasMore: boolean
}
