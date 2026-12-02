import { eq } from 'drizzle-orm'
import { describe, expect, it, vi } from 'vitest'
import { createTestApp } from '../../test/harness'
import type { Db } from '../db/client'
import { dayMarks, pushSubscriptions, settings } from '../db/schema'
import { runReminders } from './run-reminders'
import type { PushSender } from './types'

const NOW = Date.UTC(2026, 5, 10, 12, 0, 0) // 2026-06-10 12:00 UTC

async function addUser(
  db: Db,
  userId: string,
  opts: { reminderAt?: string | null; timezone?: string; rollover?: number; subs?: string[] } = {},
) {
  await db.insert(settings).values({
    userId,
    seq: 1,
    timezone: opts.timezone ?? 'UTC',
    dayRolloverHour: opts.rollover ?? 0,
    dailyGoal: { target: 20, orClearDue: true },
    targetRetention: 0.9,
    newPerDay: 10,
    fsrsParams: null,
    reminderAt: opts.reminderAt === undefined ? '12:00' : opts.reminderAt,
    updatedAt: NOW,
  })
  for (const ep of opts.subs ?? [`https://push.test/${userId}`]) {
    await db.insert(pushSubscriptions).values({
      id: `sub-${ep}`,
      userId,
      endpoint: ep,
      p256dh: 'p',
      auth: 'a',
      createdAt: NOW,
    })
  }
}

async function addMark(db: Db, userId: string, studyDay: string) {
  await db
    .insert(dayMarks)
    .values({ userId, id: `m-${studyDay}`, seq: 1, studyDay, goalMetAt: NOW })
}

function fakeSender(results: Record<string, 'ok' | 'gone' | Error> = {}) {
  const calls: { endpoint: string; payload: string }[] = []
  const send: PushSender = async (sub, payload) => {
    calls.push({ endpoint: sub.endpoint, payload })
    const r = results[sub.endpoint] ?? 'ok'
    if (r instanceof Error) throw r
    return r
  }
  return { send, calls }
}

describe('runReminders', () => {
  it('envia uma vez quando a hora chegou e não há DayMark', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1')
    const { send, calls } = fakeSender()
    const r = await runReminders(db, NOW, send)
    expect(calls).toHaveLength(1)
    expect(JSON.parse(calls[0]?.payload ?? '')).toEqual({
      title: 'Kioku',
      body: 'Hora de estudar — sua meta de hoje ainda está aberta.',
    })
    expect(r).toEqual({ sent: 1, removed: 0, skipped: 0 })
  })

  it('não envia com DayMark do dia', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1')
    await addMark(db, 'u1', '2026-06-10')
    const { send, calls } = fakeSender()
    await runReminders(db, NOW, send)
    expect(calls).toHaveLength(0)
  })

  it('DayMark de ontem não bloqueia', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1')
    await addMark(db, 'u1', '2026-06-09')
    const { send, calls } = fakeSender()
    await runReminders(db, NOW, send)
    expect(calls).toHaveLength(1)
  })

  it('segundo run na mesma janela não reenvia (lastSentStudyDay)', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1')
    const { send, calls } = fakeSender()
    await runReminders(db, NOW, send)
    const r = await runReminders(db, NOW + 60_000, send)
    expect(calls).toHaveLength(1)
    expect(r.sent).toBe(0)
    const [row] = await db.select().from(pushSubscriptions)
    expect(row?.lastSentStudyDay).toBe('2026-06-10')
  })

  it('reminderAt null não envia', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1', { reminderAt: null })
    const { send, calls } = fakeSender()
    await runReminders(db, NOW, send)
    expect(calls).toHaveLength(0)
  })

  it('fuso Asia/Kolkata 09:30 envia', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1', { timezone: 'Asia/Kolkata', reminderAt: '09:30' })
    const { send, calls } = fakeSender()
    // 09:30 em Kolkata (UTC+5:30) = 04:00 UTC
    await runReminders(db, Date.UTC(2026, 5, 10, 4, 0, 0), send)
    expect(calls).toHaveLength(1)
  })

  it('rollover 4h: às 02:00 locais o dia de estudo é o anterior e o DayMark dele bloqueia', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1', { reminderAt: '02:00', rollover: 4 })
    await addMark(db, 'u1', '2026-06-09')
    const { send, calls } = fakeSender()
    await runReminders(db, Date.UTC(2026, 5, 10, 2, 0, 0), send)
    expect(calls).toHaveLength(0)
  })

  it('gone apaga só a assinatura expirada e a outra recebe', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1', { subs: ['https://push.test/old', 'https://push.test/new'] })
    const { send, calls } = fakeSender({ 'https://push.test/old': 'gone' })
    const r = await runReminders(db, NOW, send)
    expect(calls).toHaveLength(2)
    expect(r).toEqual({ sent: 1, removed: 1, skipped: 0 })
    const rows = await db.select().from(pushSubscriptions)
    expect(rows.map((x) => x.endpoint)).toEqual(['https://push.test/new'])
    expect(rows[0]?.lastSentStudyDay).toBe('2026-06-10')
  })

  it('exceção num envio não impede os outros e não marca como enviado', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1', { subs: ['https://push.test/bad', 'https://push.test/good'] })
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { send, calls } = fakeSender({ 'https://push.test/bad': new Error('boom') })
    const r = await runReminders(db, NOW, send)
    expect(calls).toHaveLength(2)
    expect(r.sent).toBe(1)
    const [bad] = await db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, 'https://push.test/bad'))
    expect(bad?.lastSentStudyDay).toBeNull()
    expect(JSON.stringify(spy.mock.calls)).not.toContain('push.test')
    spy.mockRestore()
  })

  it('usuário sem assinatura é ignorado sem erro', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1', { subs: [] })
    const { send, calls } = fakeSender()
    const r = await runReminders(db, NOW, send)
    expect(calls).toHaveLength(0)
    expect(r).toEqual({ sent: 0, removed: 0, skipped: 0 })
  })

  it('rollover 4h, lembrete 03:50, run às 04:00: usa o dia do minuto casado e o DayMark dele bloqueia', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1', { reminderAt: '03:50', rollover: 4 })
    await addMark(db, 'u1', '2026-06-09')
    const { send, calls } = fakeSender()
    const r = await runReminders(db, Date.UTC(2026, 5, 10, 4, 0, 0), send)
    expect(calls).toHaveLength(0)
    expect(r.skipped).toBe(1)
  })

  it('rollover 4h, lembrete 03:50, run às 04:00 sem DayMark: envia e carimba o dia anterior', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1', { reminderAt: '03:50', rollover: 4 })
    const { send, calls } = fakeSender()
    await runReminders(db, Date.UTC(2026, 5, 10, 4, 0, 0), send)
    expect(calls).toHaveLength(1)
    const [row] = await db.select().from(pushSubscriptions)
    expect(row?.lastSentStudyDay).toBe('2026-06-09')
  })

  it('run atrasado (20 min) ainda envia e dois runs seguidos enviam uma vez só', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1')
    const { send, calls } = fakeSender()
    const first = await runReminders(db, NOW + 20 * 60_000, send)
    const second = await runReminders(db, NOW + 29 * 60_000, send)
    expect(first.sent).toBe(1)
    expect(second).toEqual({ sent: 0, removed: 0, skipped: 1 })
    expect(calls).toHaveLength(1)
  })

  it('run 31 min depois do horário não casa mais', async () => {
    const { db } = await createTestApp()
    await addUser(db, 'u1')
    const { send, calls } = fakeSender()
    await runReminders(db, NOW + 31 * 60_000, send)
    expect(calls).toHaveLength(0)
  })
})
