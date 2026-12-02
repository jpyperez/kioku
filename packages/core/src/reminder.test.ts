import { describe, expect, it } from 'vitest'
import { REMINDER_WINDOW_MS, reminderDue, reminderMatch } from './reminder'

describe('reminderDue', () => {
  it('dispara quando HH:MM local cai na janela', () => {
    expect(reminderDue('09:00', 'America/Sao_Paulo', Date.UTC(2026, 5, 10, 12, 10))).toBe(true)
  })

  it('janela padrão é de 30 min', () => {
    expect(REMINDER_WINDOW_MS).toBe(1_800_000)
  })

  it('não dispara fora da janela', () => {
    expect(reminderDue('09:00', 'America/Sao_Paulo', Date.UTC(2026, 5, 10, 12, 20))).toBe(true)
    expect(reminderDue('09:00', 'America/Sao_Paulo', Date.UTC(2026, 5, 10, 12, 31))).toBe(false)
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

  it('fuso :30 e :45 não dispara 30 min depois da janela', () => {
    // 09:30 IST = 04:00Z; 04:30Z está 30 min depois, fora da janela
    expect(reminderDue('09:30', 'Asia/Kolkata', Date.UTC(2026, 5, 10, 4, 30))).toBe(false)
    // 09:45 NPT = 04:00Z; 04:30Z está 30 min depois
    expect(reminderDue('09:45', 'Asia/Kathmandu', Date.UTC(2026, 5, 10, 4, 30))).toBe(false)
  })

  it('now fora de minuto inteiro conta o minuto corrente', () => {
    const now = Date.UTC(2026, 5, 10, 12, 10, 30)
    expect(reminderDue('09:10', 'America/Sao_Paulo', now)).toBe(true)
    expect(reminderDue('09:00', 'America/Sao_Paulo', Date.UTC(2026, 5, 10, 12, 30, 30))).toBe(false)
    expect(
      reminderDue('09:00', 'America/Sao_Paulo', Date.UTC(2026, 5, 10, 12, 15, 30), 900_000),
    ).toBe(false)
  })

  it('fim do horário de verão: hora repetida dispara nas duas ocorrências', () => {
    // O chamador deve deduplicar via lastSentStudyDay.
    // 01:30 EDT = 05:30Z; 01:30 EST = 06:30Z (2026-11-01)
    expect(reminderDue('01:30', 'America/New_York', Date.UTC(2026, 10, 1, 5, 35))).toBe(true)
    expect(reminderDue('01:30', 'America/New_York', Date.UTC(2026, 10, 1, 6, 35))).toBe(true)
  })

  it('início do horário de verão: HH:MM na lacuna nunca dispara', () => {
    // 2026-03-08: 02:00 EST vira 03:00 EDT às 07:00Z; 02:30 não existe (comportamento aceito)
    const start = Date.UTC(2026, 2, 8, 5, 0)
    for (let t = start; t <= start + 6 * 3_600_000; t += 60_000) {
      expect(reminderDue('02:30', 'America/New_York', t)).toBe(false)
    }
  })

  it('fuso inválido devolve false em vez de lançar', () => {
    expect(reminderDue('09:00', 'Nao/Existe', Date.UTC(2026, 5, 10, 12, 0))).toBe(false)
  })
})

describe('reminderMatch', () => {
  it('devolve o minuto alinhado do instante que bateu', () => {
    const at = Date.UTC(2026, 5, 10, 12, 0)
    expect(reminderMatch('12:00', 'UTC', at + 20 * 60_000 + 30_000)).toBe(at)
    expect(reminderMatch('12:00', 'UTC', at)).toBe(at)
  })

  it('null fora da janela, sem horário ou com fuso inválido', () => {
    const at = Date.UTC(2026, 5, 10, 12, 0)
    expect(reminderMatch('12:00', 'UTC', at + REMINDER_WINDOW_MS)).toBeNull()
    expect(reminderMatch(null, 'UTC', at)).toBeNull()
    expect(reminderMatch('12:00', 'Nao/Existe', at)).toBeNull()
  })

  it('na hora repetida do DST devolve a ocorrência mais recente', () => {
    // 01:30 EDT = 05:30Z; 01:30 EST = 06:30Z (2026-11-01). Janela de 2 h pega as duas.
    const now = Date.UTC(2026, 10, 1, 6, 35)
    expect(reminderMatch('01:30', 'America/New_York', now, 7_200_000)).toBe(
      Date.UTC(2026, 10, 1, 6, 30),
    )
  })
})
