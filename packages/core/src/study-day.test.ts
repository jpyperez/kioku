import { expect, test } from 'vitest'
import { addDays, daysBetween, studyDayStart, toStudyDay } from './study-day'

const SP = 'America/Sao_Paulo'
const NY = 'America/New_York'

test('03:59 local pertence ao dia anterior; 04:00 ao novo', () => {
  expect(toStudyDay(Date.parse('2026-12-02T06:59:00Z'), SP, 4)).toBe('2026-12-01')
  expect(toStudyDay(Date.parse('2026-12-02T07:00:00Z'), SP, 4)).toBe('2026-12-02')
})

test('rollover 0 = meia-noite', () => {
  expect(toStudyDay(Date.parse('2026-12-02T03:00:00Z'), SP, 0)).toBe('2026-12-02')
})

test('dia de DST em NY não pula nem duplica', () => {
  expect(toStudyDay(Date.parse('2026-03-08T07:59:00Z'), NY, 4)).toBe('2026-03-07')
  expect(toStudyDay(Date.parse('2026-03-08T08:00:00Z'), NY, 4)).toBe('2026-03-08')
  expect(toStudyDay(Date.parse('2026-03-09T07:59:00Z'), NY, 4)).toBe('2026-03-08')
})

test('aritmética de dias atravessa mês e ano', () => {
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  expect(daysBetween('2026-12-01', '2027-01-01')).toBe(31)
})

test('studyDayStart é o instante das 04:00 locais', () => {
  expect(studyDayStart('2026-12-02', SP, 4)).toBe(Date.parse('2026-12-02T07:00:00Z'))
  expect(studyDayStart('2026-03-08', NY, 4)).toBe(Date.parse('2026-03-08T08:00:00Z'))
})
