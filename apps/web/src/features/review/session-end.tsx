import { getStreakSummary, getTodaySummary } from '@kioku/data'
import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useLiveData } from '../../data/app-data'
import { t } from '../../strings/pt-BR'
import { useSyncTrigger } from '../../sync/sync-provider'
import { SessionCelebration } from '../../theme/slots'
import { buttonClass } from '../../ui/button'
import { formatDuration } from '../../ui/format'
import { StreakCelebration } from '../streak/streak-celebration'

export function SessionEnd({
  summary,
  deckName,
}: {
  summary: { reviewed: number; totalMs: number; goalMetNow: boolean }
  deckName: string
}) {
  const today = useLiveData(getTodaySummary)
  const streak = useLiveData(getStreakSummary)
  const [step, setStep] = useState<'summary' | 'streak'>('summary')
  const trigger = useSyncTrigger()
  // Fim da sessão: manda as revisões para o servidor sem esperar o intervalo.
  // biome-ignore lint/correctness/useExhaustiveDependencies: dispara uma vez, ao mostrar o fim
  useEffect(() => trigger(), [])
  // Só a meta do dia (do resumo de hoje ou desta sessão) decide: nada aqui depende da nota dada.
  const goalMet = summary.goalMetNow || today?.goalMet === true
  // goalMetNow já prova que esta sessão gravou a marca do dia: só a virada do dia (false) a cancela.
  const celebrate = summary.goalMetNow && streak?.goalMetToday !== false
  if (step === 'streak' && streak?.goalMetToday) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-6 p-6 text-center">
        <StreakCelebration before={streak.before} current={streak.current} week={streak.week} />
        <Link to="/" className={buttonClass('primary')}>
          {t.streak.continue}
        </Link>
      </div>
    )
  }
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <SessionCelebration {...(today ? { studyDay: today.studyDay } : {})} />
      <p className="font-content text-2xl">{t.review.done}</p>
      <p className="text-ink-muted">
        {t.review.endSummary(deckName, summary.reviewed, formatDuration(summary.totalMs))}
      </p>
      {goalMet ? <p className="font-medium text-accent">{t.today.goalMet}</p> : null}
      {celebrate ? (
        <button type="button" className={buttonClass('primary')} onClick={() => setStep('streak')}>
          {t.streak.continue}
        </button>
      ) : (
        <Link to="/" className={buttonClass('primary')}>
          {t.review.toToday}
        </Link>
      )}
    </div>
  )
}
