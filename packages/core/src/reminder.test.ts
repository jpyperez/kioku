import { describe, expect, it } from 'vitest'
import { REMINDER_WINDOW_MS, reminderDue } from './reminder'

describe('reminderDue', () => {
  it('dispara quando HH:MM local cai na janela', () => {
    expect(reminderDue('09:00', 'America/Sao_Paulo', Date.UTC(2026, 5, 10, 12, 10))).toBe(true)
  })

  it('não dispara fora da janela', () => {
    expect(reminderDue('09:00', 'America/Sao_Paulo', Date.UTC(2026, 5, 10, 12, 20))).toBe(false)
  })

  it('fuso :30', () => {
    expect(reminderDue('09:30', 'Asia/Kolkata', Date.UTC(2026, 5, 10, 4, 10))).toBe(true)
  })

  it('fuso :45', () => {
    expect(reminderDue('09:45', 'Asia/Kathmandu', Date.UTC(2026, 5, 10, 4, 10))).toBe(true)
  })

  it('cruza meia-noite local', () => {
    expect(reminderDue('23:55', 'UTC', Date.UTC(2026, 5, 11, 0, 5))).toBe(true)
  })

  it('reminderAt null nunca dispara', () => {
    expect(reminderDue(null, 'UTC', Date.UTC(2026, 5, 10, 12, 0))).toBe(false)
  })

  it('borda: o instante exato conta, windowMs depois não', () => {
    const at = Date.UTC(2026, 5, 10, 12, 0)
    expect(reminderDue('12:00', 'UTC', at)).toBe(true)
    expect(reminderDue('12:00', 'UTC', at + REMINDER_WINDOW_MS - 60_000)).toBe(true)
    expect(reminderDue('12:00', 'UTC', at + REMINDER_WINDOW_MS)).toBe(false)
  })
})
