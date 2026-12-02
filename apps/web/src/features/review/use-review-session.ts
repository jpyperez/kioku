import type { Rating } from '@kioku/core'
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
  front: string
  back: string
  deckId: string
  isNew: boolean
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
 * Sessão de revisão sobre um instantâneo da fila tirado ao abrir. Cada nota é gravada na hora.
 * `nowMs` mede a duração (padrão: o relógio do ctx).
 */
export function useReviewSession(
  deckId?: string,
  nowMs: () => number = () => ctx.now(),
  more = false,
) {
  const [state, setState] = useState<SessionState>({ status: 'loading' })
  const queue = useRef<QueueItem[]>([])
  const shownAt = useRef(0)
  const stats = useRef({ reviewed: 0, totalMs: 0, goalMetNow: false })
  const busy = useRef(false)
  const previousRating = useRef<Rating | undefined>(undefined)
  const nowRef = useRef(nowMs)
  nowRef.current = nowMs
  const stateRef = useRef(state)
  stateRef.current = state

  const showFrom = useCallback(async (from: number, isCancelled: () => boolean = () => false) => {
    for (let i = from; i < queue.current.length; i++) {
      const item = queue.current[i] as QueueItem
      try {
        const v = await getCardView(ctx, item.cardId)
        if (isCancelled()) return
        shownAt.current = nowRef.current()
        setState({
          status: 'asking',
          index: i,
          total: queue.current.length,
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

  useEffect(() => {
    let cancelled = false
    stats.current = { reviewed: 0, totalMs: 0, goalMetNow: false }
    previousRating.current = undefined
    setState({ status: 'loading' })
    void (async () => {
      const q = await getQueue(ctx, { ...(deckId === undefined ? {} : { deckId }), more })
      if (cancelled) return
      queue.current = q
      if (q.length === 0) {
        setState({ status: 'empty' })
        return
      }
      await showFrom(0, () => cancelled)
    })()
    return () => {
      cancelled = true
    }
  }, [deckId, more, showFrom])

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
        await showFrom(s.index + 1)
      } finally {
        busy.current = false
      }
    })()
  }, [showFrom])

  const rate = useCallback(
    async (rating: Rating) => {
      const s = stateRef.current
      if (s.status !== 'answered' || busy.current) return
      busy.current = true
      try {
        const durationMs = Math.max(0, Math.round(nowRef.current() - shownAt.current))
        try {
          const { dayMark } = await reviewCard(ctx, s.card.cardId, rating, durationMs)
          stats.current.reviewed += 1
          previousRating.current = rating
          stats.current.totalMs += durationMs
          if (dayMark !== null) stats.current.goalMetNow = true
        } catch (e) {
          if (!isGone(e)) throw e
        }
        await showFrom(s.index + 1)
      } finally {
        busy.current = false
      }
    },
    [showFrom],
  )

  return { state, reveal, rate }
}
