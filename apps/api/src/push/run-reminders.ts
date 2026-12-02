import { reminderDue, toStudyDay } from '@kioku/core'
import { eq, inArray, isNotNull } from 'drizzle-orm'
import type { Db } from '../db/client'
import { dayMarks, pushSubscriptions, settings } from '../db/schema'
import { errorTag } from '../log'
import type { PushSender } from './types'

const PAYLOAD = JSON.stringify({
  title: 'Kioku',
  body: 'Hora de estudar — sua meta de hoje ainda está aberta.',
})

/**
 * Envia o lembrete diário aos usuários cuja hora chegou e que ainda não bateram a meta do dia.
 * A deduplicação (cron a cada poucos minutos, hora repetida do DST) é `lastSentStudyDay`.
 * `skipped` conta as assinaturas não enviadas por meta já batida ou lembrete já enviado no dia.
 */
export async function runReminders(
  db: Db,
  now: number,
  send: PushSender,
): Promise<{ sent: number; removed: number; skipped: number }> {
  const result = { sent: 0, removed: 0, skipped: 0 }

  const rows = await db.select().from(settings).where(isNotNull(settings.reminderAt))
  const due = rows
    .filter((s) => reminderDue(s.reminderAt, s.timezone, now))
    .map((s) => ({ userId: s.userId, day: toStudyDay(now, s.timezone, s.dayRolloverHour) }))
  if (due.length === 0) return result

  const userIds = due.map((d) => d.userId)
  const [marks, subs] = await Promise.all([
    db
      .select({ userId: dayMarks.userId, studyDay: dayMarks.studyDay })
      .from(dayMarks)
      .where(inArray(dayMarks.userId, userIds)),
    db.select().from(pushSubscriptions).where(inArray(pushSubscriptions.userId, userIds)),
  ])
  const marked = new Set(marks.map((m) => `${m.userId}|${m.studyDay}`))

  for (const { userId, day } of due) {
    const own = subs.filter((s) => s.userId === userId)
    if (marked.has(`${userId}|${day}`)) {
      result.skipped += own.length
      continue
    }
    for (const sub of own) {
      if (sub.lastSentStudyDay === day) {
        result.skipped++
        continue
      }
      try {
        const outcome = await send(
          { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
          PAYLOAD,
        )
        if (outcome === 'gone') {
          await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id))
          result.removed++
        } else {
          await db
            .update(pushSubscriptions)
            .set({ lastSentStudyDay: day })
            .where(eq(pushSubscriptions.id, sub.id))
          result.sent++
        }
      } catch (err) {
        console.error('push reminder failed', errorTag(err))
      }
    }
  }
  return result
}
