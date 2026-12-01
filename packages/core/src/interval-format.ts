const MIN = 60_000
const HOUR = 3_600_000
const DAY = 86_400_000

export function formatInterval(ms: number): string {
  if (ms < HOUR) return `${Math.max(1, Math.round(ms / MIN))}min`
  if (ms < DAY) return `${Math.round(ms / HOUR)}h`
  const days = Math.round(ms / DAY)
  if (ms < 30 * DAY) return `${days}d`
  if (ms < 365 * DAY) {
    const months = Math.round(ms / DAY / 30)
    return `${months} ${months === 1 ? 'mês' : 'meses'}`
  }
  const years = ms / DAY / 365
  return `${years.toFixed(1).replace('.', ',')} ${years < 2 ? 'ano' : 'anos'}`
}
