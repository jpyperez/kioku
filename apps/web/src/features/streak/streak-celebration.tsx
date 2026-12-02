import type { StreakSummary } from '@kioku/data'
import { useEffect, useRef, useState } from 'react'
import { t } from '../../strings/pt-BR'
import { Flame } from './flame'

const ROLL_DELAY_MS = 600

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

function weekdayInitial(studyDay: string): string {
  return new Intl.DateTimeFormat('pt-BR', { weekday: 'narrow', timeZone: 'UTC' })
    .format(new Date(`${studyDay}T00:00:00Z`))
    .toUpperCase()
}

function Check() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3.5 8.5l3 3 6-7" />
    </svg>
  )
}

function Snowflake() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
    >
      <path d="M8 1.5v13M2.4 4.75l11.2 6.5M2.4 11.25l11.2-6.5" />
    </svg>
  )
}

function DayDot({ status }: { status: StreakSummary['week'][number]['status'] }) {
  if (status === 'met') {
    return (
      <span className="flex size-8 items-center justify-center rounded-full bg-accent text-accent-ink">
        <Check />
      </span>
    )
  }
  if (status === 'frozen') {
    // Preenchido, mas com contorno tracejado e o floco: não depende só da cor.
    return (
      <span className="flex size-8 items-center justify-center rounded-full border-2 border-dashed border-accent bg-surface-raised text-accent">
        <Snowflake />
      </span>
    )
  }
  return <span className="size-8 rounded-full border border-line" />
}

export function StreakCelebration({
  before,
  current,
  week,
}: {
  before: number
  current: number
  week: StreakSummary['week']
}) {
  const [reduced] = useState(prefersReducedMotion)
  const [shown, setShown] = useState(reduced ? current : before)
  useEffect(() => {
    if (reduced) return
    const id = setTimeout(() => setShown(current), ROLL_DELAY_MS)
    return () => clearTimeout(id)
  }, [reduced, current])

  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => ref.current?.focus({ preventScroll: true }), [])

  return (
    <div className="flex flex-col items-center gap-5">
      <h2 ref={ref} tabIndex={-1} className="sr-only">
        {t.streak.label(current)}
      </h2>
      <div aria-hidden className="flex flex-col items-center gap-1">
        <Flame lit className="stamp-in size-20" />
        <div className="h-16 overflow-hidden">
          <span
            key={shown}
            data-testid="streak-number"
            className={`block font-content text-6xl leading-[4rem] tabular-nums ${shown === before && shown !== current ? '' : 'streak-roll'}`}
          >
            {shown}
          </span>
        </div>
        <span className="text-ink-muted">{t.streak.unit(shown)}</span>
      </div>
      <ol className="flex gap-2" aria-hidden>
        {week.map((d, i) => (
          <li
            key={d.studyDay}
            data-status={d.status}
            {...(i === week.length - 1 ? { 'aria-current': 'date' as const } : {})}
            className="flex flex-col items-center gap-1"
          >
            <DayDot status={d.status} />
            <span
              className={`text-xs ${i === week.length - 1 ? 'font-semibold text-ink underline underline-offset-4' : 'text-ink-muted'}`}
            >
              {weekdayInitial(d.studyDay)}
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}
