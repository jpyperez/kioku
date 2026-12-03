import type { StudyDay } from './types'

const DAY_MS = 86_400_000

interface WallParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

// Criar um `Intl.DateTimeFormat` é caro e `wallParts` roda muitas vezes por consulta: um por fuso.
// Fuso inválido lança `RangeError` ao criar e não entra no cache.
const wallFormatters = new Map<string, Intl.DateTimeFormat>()

function wallFormatter(timezone: string): Intl.DateTimeFormat {
  let formatter = wallFormatters.get(timezone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
    wallFormatters.set(timezone, formatter)
  }
  return formatter
}

function wallParts(instant: number, timezone: string): WallParts {
  const formatter = wallFormatter(timezone)
  const values: Record<string, number> = {}
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== 'literal') values[part.type] = Number(part.value)
  }
  return {
    year: values.year ?? 0,
    month: values.month ?? 0,
    day: values.day ?? 0,
    hour: values.hour ?? 0,
    minute: values.minute ?? 0,
    second: values.second ?? 0,
  }
}

function format(ms: number): StudyDay {
  return new Date(ms).toISOString().slice(0, 10)
}

function parse(day: StudyDay): number {
  const [y, m, d] = day.split('-').map(Number)
  return Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1)
}

export function addDays(day: StudyDay, n: number): StudyDay {
  return format(parse(day) + n * DAY_MS)
}

export function daysBetween(from: StudyDay, to: StudyDay): number {
  return Math.round((parse(to) - parse(from)) / DAY_MS)
}

export function assertRolloverHour(hour: number): void {
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new RangeError(
      `A hora de virada do dia deve ser um inteiro de 0 a 23 (recebido: ${hour}).`,
    )
  }
}

export function toStudyDay(instant: number, timezone: string, rolloverHour: number): StudyDay {
  assertRolloverHour(rolloverHour)
  const p = wallParts(instant, timezone)
  const local = format(Date.UTC(p.year, p.month - 1, p.day))
  return p.hour < rolloverHour ? addDays(local, -1) : local
}

// Offset (ms) of the timezone's wall clock relative to UTC at the given instant.
function offsetAt(instant: number, timezone: string): number {
  const p = wallParts(instant, timezone)
  const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return wallAsUtc - Math.floor(instant / 1000) * 1000
}

// Menor instante t tal que toStudyDay(t) === day: o primeiro instante válido após uma
// lacuna de DST e a primeira ocorrência de uma hora repetida.
export function studyDayStart(day: StudyDay, timezone: string, rolloverHour: number): number {
  assertRolloverHour(rolloverHour)
  const guess = parse(day) + rolloverHour * 3_600_000
  const offsets = new Set([
    offsetAt(guess - DAY_MS, timezone),
    offsetAt(guess, timezone),
    offsetAt(guess + DAY_MS, timezone),
  ])
  let best: number | undefined
  for (const offset of offsets) {
    const candidate = guess - offset
    if (toStudyDay(candidate, timezone, rolloverHour) !== day) continue
    if (best === undefined || candidate < best) best = candidate
  }
  return best ?? guess - offsetAt(guess, timezone)
}
