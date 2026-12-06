import { cardStage, type Rating, type ScratchpadMode } from '@kioku/core'
import {
  DataError,
  getCardView,
  getQueue,
  previewCardIntervals,
  type QueueItem,
  reviewCard,
} from '@kioku/data'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ctx } from '../../data/app-data'

export interface CardView {
  cardId: string
  noteId: string
  ordinal: number
  front: string
  back: string
  deckId: string
  isNew: boolean
  lapses: number
  isLeech: boolean
  scratchpad: ScratchpadMode
  /** Nota que o usuário acabou de dar ao cartão anterior desta rodada (só retorno visual). */
  previousRating?: Rating | undefined
}

export type SessionState =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'asking'; index: number; total: number; card: CardView }
  | {
      status: 'answered'
      index: number
      total: number
      card: CardView
      intervals: Record<Rating, { label: string }>
    }
  | { status: 'done'; summary: { reviewed: number; totalMs: number; goalMetNow: boolean } }

/** Cartão que sumiu (nota/baralho apagado) é pulado sem alarde. */
function isGone(e: unknown): boolean {
  return e instanceof DataError && (e.code === 'card_inactive' || e.code === 'card_not_found')
}

/**
 * Quanto um cartão em aprendizado pode ser adiantado quando só faltam cartões em aprendizado
 * (o "learn ahead" do Anki). Cobre os passos do agendador (1–2 min; 10–15 min no reaprendizado).
 */
export const LEARN_AHEAD_MS = 20 * 60_000

interface Pending {
  item: QueueItem
  due: number
}

/**
 * Escolhe o próximo cartão: primeiro um em aprendizado que já venceu (o mais antigo), depois o
 * próximo da fila do dia e, quando ela acaba, o em aprendizado que vence primeiro, se vencer
 * dentro de `LEARN_AHEAD_MS`. Ao adiantar, evita repetir em seguida o cartão que acabou de sair
 * (`lastCardId`) se houver outro; sendo o único, ele volta. Tira o escolhido de onde estava.
 */
function takeNext(
  queue: QueueItem[],
  pos: { current: number },
  learning: Pending[],
  now: number,
  lastCardId: string | null,
): QueueItem | null {
  learning.sort((a, b) => a.due - b.due)
  const first = learning[0]
  if (first && first.due <= now) return (learning.shift() as Pending).item
  if (pos.current < queue.length) return queue[pos.current++] as QueueItem
  const ahead = learning.filter((p) => p.due <= now + LEARN_AHEAD_MS)
  const pick = ahead.find((p) => p.item.cardId !== lastCardId) ?? ahead[0]
  if (!pick) return null
  learning.splice(learning.indexOf(pick), 1)
  return pick.item
}

/**
 * Sessão de revisão: parte da fila do dia tirada ao abrir; cartões que ficam em aprendizado
 * (passos de minutos do FSRS) voltam à sessão quando vencem. Cada nota é gravada na hora.
 * `nowMs` mede a duração (padrão: o relógio do ctx).
 */
export function useReviewSession(
  deckId?: string,
  nowMs: () => number = () => ctx.now(),
  more = false,
) {
  const [state, setState] = useState<SessionState>({ status: 'loading' })
  const queue = useRef<QueueItem[]>([])
  const pos = useRef(0)
  const learning = useRef<Pending[]>([])
  /** Cartões já passados nesta sessão (respondidos ou pulados): o índice exibido. */
  const shown = useRef(0)
  const current = useRef<QueueItem | null>(null)
  const lastCardId = useRef<string | null>(null)
  const shownAt = useRef(0)
  const stats = useRef({ reviewed: 0, totalMs: 0, goalMetNow: false })
  const busy = useRef(false)
  const previousRating = useRef<Rating | undefined>(undefined)
  const nowRef = useRef(nowMs)
  nowRef.current = nowMs
  const stateRef = useRef(state)
  stateRef.current = state

  const showNext = useCallback(async (isCancelled: () => boolean = () => false) => {
    for (;;) {
      const item = takeNext(queue.current, pos, learning.current, ctx.now(), lastCardId.current)
      if (!item) break
      try {
        const v = await getCardView(ctx, item.cardId)
        if (isCancelled()) return
        current.current = item
        shownAt.current = nowRef.current()
        setState({
          status: 'asking',
          index: shown.current,
          total: shown.current + 1 + (queue.current.length - pos.current) + learning.current.length,
          card: { cardId: item.cardId, ...v, previousRating: previousRating.current },
        })
        return
      } catch (e) {
        if (!isGone(e)) throw e
      }
    }
    if (isCancelled()) return
    setState({ status: 'done', summary: { ...stats.current } })
  }, [])

  /** Encerra o cartão atual; se ele seguiu em aprendizado, agenda a volta na sessão. */
  const finishCurrent = useCallback((stage?: { due: number; learning: boolean }) => {
    const item = current.current
    current.current = null
    lastCardId.current = item?.cardId ?? null
    shown.current += 1
    if (item && stage?.learning) learning.current.push({ item, due: stage.due })
  }, [])

  useEffect(() => {
    let cancelled = false
    stats.current = { reviewed: 0, totalMs: 0, goalMetNow: false }
    previousRating.current = undefined
    pos.current = 0
    learning.current = []
    shown.current = 0
    current.current = null
    lastCardId.current = null
    setState({ status: 'loading' })
    void (async () => {
      const q = await getQueue(ctx, { ...(deckId === undefined ? {} : { deckId }), more })
      if (cancelled) return
      queue.current = q
      if (q.length === 0) {
        setState({ status: 'empty' })
        return
      }
      await showNext(() => cancelled)
    })()
    return () => {
      cancelled = true
    }
  }, [deckId, more, showNext])

  const reveal = useCallback(() => {
    const s = stateRef.current
    if (s.status !== 'asking' || busy.current) return
    busy.current = true
    void (async () => {
      try {
        const iv = await previewCardIntervals(ctx, s.card.cardId)
        setState({
          status: 'answered',
          index: s.index,
          total: s.total,
          card: s.card,
          intervals: { 1: iv[1], 2: iv[2], 3: iv[3], 4: iv[4] },
        })
      } catch (e) {
        if (!isGone(e)) throw e
        finishCurrent()
        await showNext()
      } finally {
        busy.current = false
      }
    })()
  }, [finishCurrent, showNext])

  const rate = useCallback(
    async (rating: Rating) => {
      const s = stateRef.current
      if (s.status !== 'answered' || busy.current) return
      busy.current = true
      try {
        const durationMs = Math.max(0, Math.round(nowRef.current() - shownAt.current))
        let stage: { due: number; learning: boolean } | undefined
        try {
          const { dayMark, memory } = await reviewCard(ctx, s.card.cardId, rating, durationMs)
          stats.current.reviewed += 1
          previousRating.current = rating
          stats.current.totalMs += durationMs
          if (dayMark !== null) stats.current.goalMetNow = true
          stage = { due: memory.due.getTime(), learning: cardStage(memory) === 'learning' }
        } catch (e) {
          if (!isGone(e)) throw e
        }
        finishCurrent(stage)
        await showNext()
      } finally {
        busy.current = false
      }
    },
    [finishCurrent, showNext],
  )

  const reloadCurrent = useCallback(async () => {
    const item = current.current
    if (!item) return
    try {
      const v = await getCardView(ctx, item.cardId)
      setState((prev) => {
        if (prev.status !== 'asking' && prev.status !== 'answered') return prev
        if (prev.card.cardId !== item.cardId) return prev
        return {
          ...prev,
          card: { cardId: item.cardId, ...v, previousRating: prev.card.previousRating },
        }
      })
    } catch (e) {
      if (!isGone(e)) throw e
      finishCurrent()
      await showNext()
    }
  }, [finishCurrent, showNext])

  return { state, reveal, rate, reloadCurrent }
}
