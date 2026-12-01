import type { CardMemory, DayMark, Deck, Note, ReviewLog, Settings } from '@kioku/core'
import Dexie, { type Table } from 'dexie'

export interface CardStateRow {
  id: string
  noteId: string
  deckId: string
  ordinal: number
  memory: CardMemory
  due: number
  isNew: boolean
  active: boolean
}

export class KiokuDb extends Dexie {
  decks!: Table<Deck, string>
  notes!: Table<Note, string>
  reviewLogs!: Table<ReviewLog, string>
  dayMarks!: Table<DayMark, string>
  settings!: Table<Settings, string>
  cardState!: Table<CardStateRow, string>
  meta!: Table<{ key: string; value: unknown }, string>

  constructor(name = 'kioku') {
    super(name)
    this.version(1).stores({
      decks: 'id',
      notes: 'id, deckId',
      reviewLogs: 'id, cardId, studyDay',
      dayMarks: 'id, studyDay',
      settings: 'userId',
      // Booleanos não são chaves válidas no IndexedDB: um índice composto com `active`/`isNew`
      // deixaria as linhas fora do índice. Por isso o índice é `due` (fila por vencimento) e
      // `active`/`isNew` são filtrados em memória pelos serviços.
      cardState: 'id, noteId, deckId, due',
      meta: 'key',
    })
  }
}
