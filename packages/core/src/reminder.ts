export const REMINDER_WINDOW_MS = 900_000

const MINUTE_MS = 60_000

// Verdadeiro se algum minuto inteiro em (now − windowMs, now] tem hora local (no
// `timezone`) igual a `reminderAt` ('HH:MM'). Itera minutos para ser robusto a DST e a
// fusos com deslocamento fracionado.
export function reminderDue(
  reminderAt: string | null,
  timezone: string,
  now: number,
  windowMs: number = REMINDER_WINDOW_MS,
): boolean {
  if (reminderAt === null) return false
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  for (
    let minute = Math.floor(now / MINUTE_MS) * MINUTE_MS;
    minute > now - windowMs;
    minute -= MINUTE_MS
  ) {
    if (formatter.format(minute) === reminderAt) return true
  }
  return false
}
