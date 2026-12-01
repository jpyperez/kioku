import { describe, expect, it } from 'vitest'
import {
  cardId,
  cardsForNote,
  computeStreak,
  createScheduler,
  DEFAULT_SETTINGS,
  evaluateAchievements,
  formatInterval,
  isGoalMet,
  mergeAppendOnly,
  mergeRecord,
  newId,
  notesToCsv,
  parseCsv,
  toStudyDay,
} from './index'

describe('API pública do core', () => {
  it('exporta uma função de cada módulo', () => {
    const exported = {
      DEFAULT_SETTINGS,
      newId,
      cardId,
      toStudyDay,
      createScheduler,
      formatInterval,
      cardsForNote,
      isGoalMet,
      computeStreak,
      evaluateAchievements,
      mergeRecord,
      mergeAppendOnly,
      parseCsv,
      notesToCsv,
    }
    for (const [name, value] of Object.entries(exported)) {
      expect(value, name).toBeDefined()
    }
  })
})
