import { describe, expect, it } from 'vitest'
import { LOCAL_USER_ID } from './ctx'
import { DataError } from './errors'
import { getSettings, saveSettings } from './settings'
import { createTestCtx } from './test-utils'

describe('getSettings', () => {
  it('sem registro devolve os padrões e não grava', async () => {
    const ctx = createTestCtx()
    const s = await getSettings(ctx)
    expect(s.userId).toBe(LOCAL_USER_ID)
    expect(s.dayRolloverHour).toBe(4)
    expect(s.dailyGoal).toEqual({ target: 20, orClearDue: true })
    expect(s.targetRetention).toBe(0.9)
    expect(s.newPerDay).toBe(20)
    expect(s.reminderAt).toBeNull()
    expect(s.updatedAt).toBe(0)
    expect(s.timezone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone)
    expect(await ctx.db.settings.count()).toBe(0)
  })
})

describe('saveSettings', () => {
  it('grava com updatedAt = ctx.now() e preserva campos em saves seguintes', async () => {
    const ctx = createTestCtx()
    const a = await saveSettings(ctx, { timezone: 'America/Sao_Paulo', newPerDay: 5 })
    expect(a.updatedAt).toBe(ctx.now())
    expect(a.timezone).toBe('America/Sao_Paulo')
    expect(a.newPerDay).toBe(5)
    ctx.advance(1000)
    const b = await saveSettings(ctx, { newPerDay: 7 })
    expect(b.timezone).toBe('America/Sao_Paulo')
    expect(b.newPerDay).toBe(7)
    expect(b.updatedAt).toBe(ctx.now())
    expect(await getSettings(ctx)).toEqual(b)
    expect(await ctx.db.settings.count()).toBe(1)
  })

  it('mescla dailyGoal parcial com o atual', async () => {
    const ctx = createTestCtx()
    const s = await saveSettings(ctx, { dailyGoal: { target: 10 } as never })
    expect(s.dailyGoal).toEqual({ target: 10, orClearDue: true })
  })

  it('aceita o máximo do int4 em newPerDay e na meta', async () => {
    const ctx = createTestCtx()
    const s = await saveSettings(ctx, {
      newPerDay: 2_147_483_647,
      dailyGoal: { target: 2_147_483_647, orClearDue: true },
    })
    expect(s.newPerDay).toBe(2_147_483_647)
    expect(s.dailyGoal.target).toBe(2_147_483_647)
  })

  it('aceita reminderAt HH:MM e null', async () => {
    const ctx = createTestCtx()
    expect((await saveSettings(ctx, { reminderAt: '08:30' })).reminderAt).toBe('08:30')
    expect((await saveSettings(ctx, { reminderAt: null })).reminderAt).toBeNull()
  })

  const invalid: [string, Parameters<typeof saveSettings>[1]][] = [
    ['rollover fracionário', { dayRolloverHour: 1.5 }],
    ['rollover < 0', { dayRolloverHour: -1 }],
    ['rollover > 23', { dayRolloverHour: 24 }],
    ['retenção < 0.7', { targetRetention: 0.69 }],
    ['retenção > 0.99', { targetRetention: 1 }],
    ['newPerDay negativo', { newPerDay: -1 }],
    ['newPerDay fracionário', { newPerDay: 1.5 }],
    ['meta 0', { dailyGoal: { target: 0, orClearDue: true } }],
    ['meta fracionária', { dailyGoal: { target: 2.5, orClearDue: true } }],
    ['fuso inválido', { timezone: 'Marte/Olympus' }],
    ['lembrete inválido', { reminderAt: '25:00' }],
    ['lembrete mal formado', { reminderAt: '8:30' }],
    ['newPerDay acima de int4', { newPerDay: 2_147_483_648 }],
    ['meta acima de int4', { dailyGoal: { target: 2_147_483_648, orClearDue: true } }],
    ['newPerDay infinito', { newPerDay: Number.POSITIVE_INFINITY }],
  ]
  it.each(invalid)('rejeita %s sem gravar', async (_n, patch) => {
    const ctx = createTestCtx()
    const err = await saveSettings(ctx, patch).catch((e) => e)
    expect(err).toBeInstanceOf(DataError)
    expect(err.code).toBe('invalid_settings')
    expect(await ctx.db.settings.count()).toBe(0)
  })
})
