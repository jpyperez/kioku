import { expect, test } from 'vitest'
import { addDays, daysBetween, studyDayStart, toStudyDay } from './study-day'
import type { StudyDay } from './types'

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

const DST_CASES: Array<[StudyDay, string, number, number]> = [
  ['2026-03-08', NY, 2, Date.UTC(2026, 2, 8, 7, 0, 0)],
  ['2026-03-08', NY, 4, Date.UTC(2026, 2, 8, 8, 0, 0)],
  ['2026-11-01', NY, 1, Date.UTC(2026, 10, 1, 5, 0, 0)],
  ['2018-11-04', SP, 0, Date.UTC(2018, 10, 4, 3, 0, 0)],
]

test.each(DST_CASES)(
  'studyDayStart(%s, %s, %i) em lacuna/repetição de DST',
  (day, tz, h, expected) => {
    const t = studyDayStart(day, tz, h)
    expect(t).toBe(expected)
    expect(toStudyDay(t, tz, h)).toBe(day)
    expect(toStudyDay(t - 1, tz, h)).not.toBe(day)
  },
)

test.each([-1, 24, 3.5, Number.NaN])('rolloverHour inválido (%s) lança RangeError', (h) => {
  expect(() => toStudyDay(0, 'UTC', h)).toThrow(RangeError)
  expect(() => studyDayStart('2026-01-01', 'UTC', h)).toThrow(RangeError)
})

test.each([0, 23])('rolloverHour válido (%i) não lança', (h) => {
  expect(() => toStudyDay(0, 'UTC', h)).not.toThrow()
  expect(() => studyDayStart('2026-01-01', 'UTC', h)).not.toThrow()
})

test('wallParts: o cache por fuso não mistura fusos nem guarda fuso inválido', () => {
  const instant = Date.UTC(2026, 5, 1, 2, 30) // 02:30 UTC
  const sp = toStudyDay(instant, 'America/Sao_Paulo', 0)
  const tokyo = toStudyDay(instant, 'Asia/Tokyo', 0)
  expect(sp).toBe('2026-05-31')
  expect(tokyo).toBe('2026-06-01')
  expect(toStudyDay(instant, 'America/Sao_Paulo', 0)).toBe(sp) // 2ª chamada, vinda do cache
  expect(() => toStudyDay(instant, 'Fuso/Invalido', 0)).toThrow(RangeError)
  expect(() => toStudyDay(instant, 'Fuso/Invalido', 0)).toThrow(RangeError)
})
