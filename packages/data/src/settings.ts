import {
  assertRolloverHour,
  DEFAULT_SETTINGS,
  isInt4NonNegative,
  isWellFormedText,
  LIMITS,
  type Settings,
} from '@kioku/core'
import { type Ctx, LOCAL_USER_ID } from './ctx'
import { DataError } from './errors'

type SettingsPatch = Partial<Omit<Settings, 'userId' | 'updatedAt'>>

function invalid(message: string): never {
  throw new DataError('invalid_settings', message)
}

function validTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

/** Lança `DataError('invalid_settings')` se algum valor estiver fora das regras. */
export function validateSettings(s: Settings): void {
  if (!Number.isInteger(s.dayRolloverHour)) invalid('A hora de virada do dia deve ser um inteiro.')
  try {
    assertRolloverHour(s.dayRolloverHour)
  } catch {
    invalid('A hora de virada do dia deve estar entre 0 e 23.')
  }
  if (!(s.targetRetention >= 0.7 && s.targetRetention <= 0.99)) {
    invalid('A retenção desejada deve estar entre 0,7 e 0,99.')
  }
  // Teto do int4: o servidor recusaria um valor maior e o sync deste aparelho travaria.
  if (!isInt4NonNegative(s.newPerDay)) {
    invalid(`O limite de cartões novos por dia deve ser um inteiro entre 0 e ${LIMITS.int4Max}.`)
  }
  if (!isInt4NonNegative(s.dailyGoal.target) || s.dailyGoal.target < 1) {
    invalid(`A meta diária deve ser um inteiro entre 1 e ${LIMITS.int4Max}.`)
  }
  if (
    typeof s.timezone !== 'string' ||
    s.timezone.length > LIMITS.timezone ||
    !isWellFormedText(s.timezone) ||
    !validTimezone(s.timezone)
  ) {
    invalid('Fuso horário inválido.')
  }
  if (s.reminderAt !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.reminderAt)) {
    invalid('O lembrete deve ser nulo ou estar no formato HH:MM.')
  }
}

function defaults(): Settings {
  return {
    ...DEFAULT_SETTINGS,
    dailyGoal: { ...DEFAULT_SETTINGS.dailyGoal },
    userId: LOCAL_USER_ID,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    reminderAt: null,
    updatedAt: 0,
  }
}

export async function getSettings(ctx: Ctx): Promise<Settings> {
  return (await ctx.db.settings.get(LOCAL_USER_ID)) ?? defaults()
}

export async function saveSettings(ctx: Ctx, patch: SettingsPatch): Promise<Settings> {
  const current = await getSettings(ctx)
  const defined = Object.fromEntries(
    Object.entries(patch).filter(([, v]) => v !== undefined),
  ) as SettingsPatch
  const next: Settings = {
    ...current,
    ...defined,
    dailyGoal: { ...current.dailyGoal, ...defined.dailyGoal },
    userId: LOCAL_USER_ID,
    updatedAt: ctx.now(),
  }
  validateSettings(next)
  await ctx.db.settings.put(next)
  return next
}
