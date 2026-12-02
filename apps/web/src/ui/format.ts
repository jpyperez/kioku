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

/** Tempo até `at`, ex.: "em 5 min", "em 3 h", "em 4 dias". */
export function formatUntil(at: number, now: number): string {
  const min = Math.max(1, Math.round((at - now) / 60_000))
  if (min < 60) return `em ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `em ${h} h`
  const days = Math.round(h / 24)
  return `em ${days} ${days === 1 ? 'dia' : 'dias'}`
}

/** Quando um cartão vence, por dia do calendário: "Hoje" (inclui atrasado), "Amanhã", "Em N dias". */
export function formatDueDay(at: number, now: number): string {
  const day = (ms: number) => {
    const d = new Date(ms)
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  }
  const diff = Math.round((day(at) - day(now)) / 86_400_000)
  if (diff <= 0) return 'Hoje'
  if (diff === 1) return 'Amanhã'
  return `Em ${diff} dias`
}
