import {
  type Card,
  createEmptyCard,
  type FSRS,
  fsrs,
  type Grade,
  generatorParameters,
  State,
} from 'ts-fsrs'
import type { Rating, ReviewLog } from './types'

export type CardMemory = Card
export type Scheduler = FSRS

export function createScheduler(opts: {
  targetRetention: number
  params: number[] | null
}): Scheduler {
  return fsrs(
    generatorParameters({
      request_retention: opts.targetRetention,
      enable_fuzz: true,
      // Um passo só: num cartão novo, Errei volta em 1 min e Difícil em 2 min (1,5 × o passo);
      // Bom e Fácil saem do aprendizado e o FSRS agenda em dias. Reaprendizado segue no padrão (10 min).
      learning_steps: ['1m'],
      ...(opts.params ? { w: opts.params } : {}),
    }),
  )
}

/** Pesos padrão do FSRS-6 (21 valores) da biblioteca de agendamento. */
export function defaultFsrs6Params(): number[] {
  return [...generatorParameters().w]
}

export function isDue(mem: CardMemory, now: number): boolean {
  return mem.state !== State.New && mem.due.getTime() <= now
}

export type CardStage = 'new' | 'learning' | 'learned'

/**
 * Onde o cartão está na jornada: `new` (nunca estudado), `learning` (passos iniciais ou de
 * reaprendizado depois de um erro) ou `learned` (já em revisão espaçada).
 */
export function cardStage(mem: CardMemory): CardStage {
  if (mem.state === State.New) return 'new'
  return mem.state === State.Review ? 'learned' : 'learning'
}

export const LEECH_THRESHOLD = 8

export function isLeech(mem: Pick<CardMemory, 'lapses'>, threshold = LEECH_THRESHOLD): boolean {
  return mem.lapses >= threshold
}

export function newCardMemory(createdAt: number): CardMemory {
  return createEmptyCard(new Date(createdAt))
}

export function applyReview(s: Scheduler, mem: CardMemory, rating: Rating, at: number): CardMemory {
  return s.next(mem, new Date(at), rating as Grade).card
}

export function rebuildCardMemory(s: Scheduler, createdAt: number, logs: ReviewLog[]): CardMemory {
  const byId = new Map<string, ReviewLog>()
  for (const l of logs) if (!byId.has(l.id)) byId.set(l.id, l)
  const ordered = [...byId.values()].sort(
    (a, b) => a.reviewedAt - b.reviewedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )
  return ordered.reduce(
    (mem, l) => applyReview(s, mem, l.rating, l.reviewedAt),
    newCardMemory(createdAt),
  )
}

export function previewIntervals(
  s: Scheduler,
  mem: CardMemory,
  now: number,
): Record<Rating, number> {
  const rec = s.repeat(mem, new Date(now))
  const ms = (g: Grade) => rec[g].card.due.getTime() - now
  return { 1: ms(1), 2: ms(2), 3: ms(3), 4: ms(4) }
}
