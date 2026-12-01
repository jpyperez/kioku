/** "< 1 min" ou "N min". */
export function formatDuration(ms: number): string {
  return ms < 60_000 ? '< 1 min' : `${Math.round(ms / 60_000)} min`
}

/** 'YYYY-MM-DD' (dia de estudo) por extenso em pt-BR, ex.: "segunda-feira, 5 de janeiro". */
export function formatStudyDay(studyDay: string): string {
  const [y, m, d] = studyDay.split('-').map(Number)
  if (!y || !m || !d) return studyDay
  return new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)))
}
