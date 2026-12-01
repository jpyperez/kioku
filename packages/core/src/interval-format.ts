const MIN = 60_000
const HOUR = 3_600_000
const DAY = 86_400_000

export function formatInterval(ms: number): string {
  // Cada unidade compara o valor já arredondado, para 59,6min virar 1h (e não 60min).
  const mins = Math.max(1, Math.round(ms / MIN))
  if (mins < 60) return `${mins}min`
  const hours = Math.round(ms / HOUR)
  if (hours < 24) return `${hours}h`
  const days = Math.round(ms / DAY)
  if (days < 30) return `${days}d`
  if (ms < 365 * DAY) {
    const months = Math.round(ms / DAY / 30)
    return `${months} ${months === 1 ? 'mês' : 'meses'}`
  }
  const shown = (ms / DAY / 365).toFixed(1)
  return `${shown.replace('.', ',')} ${Number(shown) < 2 ? 'ano' : 'anos'}`
}
