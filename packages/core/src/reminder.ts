// 30 min: o Schedule roda a cada 15 min, então um disparo atrasado ou perdido ainda é coberto
// pelo seguinte; a deduplicação diária (lastSentStudyDay) impede o reenvio.
export const REMINDER_WINDOW_MS = 1_800_000

const MINUTE_MS = 60_000

// Um formatador por fuso (criar é caro e o cron chama isto para cada assinatura).
const clockFormatters = new Map<string, Intl.DateTimeFormat>()

function clockFormatter(timezone: string): Intl.DateTimeFormat | null {
  const cached = clockFormatters.get(timezone)
  if (cached) return cached
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    clockFormatters.set(timezone, formatter)
    return formatter
  } catch {
    return null
  }
}

// Devolve o minuto MAIS RECENTE (ms, alinhado ao minuto) em (now − windowMs, now] cuja hora
// local (no `timezone`) é igual a `reminderAt` ('HH:MM'), ou null se nenhum. Itera minutos para ser robusto a DST e a
// fusos com deslocamento fracionado.
// DST: na hora repetida (fim do horário de verão) o HH:MM ocorre duas vezes e vale nas
// duas, então o chamador deve deduplicar via lastSentStudyDay. Na lacuna (início do
// horário de verão) o HH:MM não existe e nunca dispara; comportamento aceito e fixado
// por teste. Fuso inválido devolve null para que uma linha ruim não aborte o lote do cron.
export function reminderMatch(
  reminderAt: string | null,
  timezone: string,
  now: number,
  windowMs: number = REMINDER_WINDOW_MS,
): number | null {
  if (reminderAt === null) return null
  const formatter = clockFormatter(timezone)
  if (!formatter) return null
  for (
    let minute = Math.floor(now / MINUTE_MS) * MINUTE_MS;
    minute > now - windowMs;
    minute -= MINUTE_MS
  ) {
    if (formatter.format(minute) === reminderAt) return minute
  }
  return null
}

/** Verdadeiro se `reminderMatch` encontra algum minuto na janela. */
export function reminderDue(
  reminderAt: string | null,
  timezone: string,
  now: number,
  windowMs: number = REMINDER_WINDOW_MS,
): boolean {
  return reminderMatch(reminderAt, timezone, now, windowMs) !== null
}
