export type StudyDay = string // 'YYYY-MM-DD'
export type Rating = 1 | 2 | 3 | 4 // Errei, Difícil, Bom, Fácil
export type NoteType = 'basico' | 'ida_e_volta' | 'lacuna'
export type ScratchpadMode = 'off' | 'reverse' | 'always'

export interface Deck {
  id: string
  userId: string
  name: string
  /**
   * Posição escolhida pelo usuário (0 = primeiro). Ausente ou `null`: nunca ordenado (baralhos
   * anteriores à ordenação), vai depois dos ordenados.
   */
  position?: number | null | undefined
  /**
   * Rascunho na revisão: 'off' (desligado), 'reverse' (só na volta, ordinal 1) ou 'always'.
   * Ausente ou `null`: desligado.
   */
  scratchpad?: ScratchpadMode | null | undefined
  updatedAt: number
  deletedAt: number | null
}

export interface Note {
  id: string
  userId: string
  deckId: string
  type: NoteType
  front: string
  back: string
  tags: string[]
  createdAt: number
  updatedAt: number
  deletedAt: number | null
}

export interface Card {
  id: string // `${noteId}:${ordinal}`
  noteId: string
  ordinal: number
} // derivado

export interface ReviewLog {
  id: string
  userId: string
  cardId: string
  rating: Rating
  reviewedAt: number
  durationMs: number
  studyDay: StudyDay
}

export interface DayMark {
  id: string
  userId: string
  studyDay: StudyDay
  goalMetAt: number
}

export interface DailyGoal {
  target: number // nº de cartões
  orClearDue: boolean
}

export interface StudySettings {
  timezone: string
  dayRolloverHour: number
  dailyGoal: DailyGoal
  targetRetention: number
  newPerDay: number
  fsrsParams: number[] | null
}

export interface Settings extends StudySettings {
  userId: string
  reminderAt: string | null // 'HH:MM' local
  updatedAt: number
}

export const DEFAULT_SETTINGS: Omit<StudySettings, 'timezone'> = {
  dayRolloverHour: 4,
  dailyGoal: { target: 20, orClearDue: true },
  targetRetention: 0.9,
  newPerDay: 20,
  fsrsParams: null,
}
