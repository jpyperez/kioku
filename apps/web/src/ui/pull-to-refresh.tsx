import { useEffect, useRef, useState } from 'react'
import { t } from '../strings/pt-BR'

const PULL_THRESHOLD = 70
const MAX_PULL = 110
/** O gesto é rápido; mantém o indicador um instante para o usuário ver que algo aconteceu. */
const MIN_SPIN_MS = 700

/**
 * Puxar para atualizar. O PWA instalado no iOS não tem o gesto nativo (e a rolagem do app é a do
 * `<main data-scroll-root>`, não a do documento). Atualizar aqui é sincronizar com o servidor e
 * recalcular as telas, sem recarregar a página.
 */
export function PullToRefresh({ onRefresh }: { onRefresh: () => void }) {
  const [pull, setPull] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const pullRef = useRef(0)
  const refreshingRef = useRef(false)
  const onRefreshRef = useRef(onRefresh)
  onRefreshRef.current = onRefresh

  useEffect(() => {
    let startY = 0
    let root: Element | null = null

    function setPullValue(v: number) {
      pullRef.current = v
      setPull(v)
    }

    function onMove(e: TouchEvent) {
      const touch = e.touches[0]
      if (!touch || !root) return
      const delta = touch.clientY - startY
      if (delta <= 0) {
        setPullValue(0)
        return
      }
      if (root.scrollTop > 0) {
        end(false)
        return
      }
      e.preventDefault()
      setPullValue(Math.min(delta, MAX_PULL))
    }

    function end(commit: boolean) {
      document.removeEventListener('touchmove', onMove)
      root = null
      const reached = pullRef.current >= PULL_THRESHOLD
      setPullValue(0)
      if (commit && reached) {
        refreshingRef.current = true
        setRefreshing(true)
        onRefreshRef.current()
        setTimeout(() => {
          refreshingRef.current = false
          setRefreshing(false)
        }, MIN_SPIN_MS)
      }
    }

    function onStart(e: TouchEvent) {
      if (refreshingRef.current || e.touches.length !== 1) return
      // Não puxa por baixo de um diálogo aberto.
      if (document.querySelector('[role="dialog"]')) return
      const el = e.target instanceof Element ? e.target.closest('[data-scroll-root]') : null
      // Toque fora da área rolável (navegação, cabeçalho): não é "topo da lista".
      if (!el || el.scrollTop > 0) return
      root = el
      startY = e.touches[0]?.clientY ?? 0
      // O touchmove não passivo só existe durante um gesto candidato: um ouvinte permanente
      // desligaria a rolagem rápida da página inteira.
      document.addEventListener('touchmove', onMove, { passive: false })
    }

    const onEnd = () => {
      if (root) end(true)
    }
    const onCancel = () => {
      if (root) end(false)
    }

    document.addEventListener('touchstart', onStart, { passive: true })
    document.addEventListener('touchend', onEnd)
    document.addEventListener('touchcancel', onCancel)
    return () => {
      document.removeEventListener('touchstart', onStart)
      document.removeEventListener('touchend', onEnd)
      document.removeEventListener('touchcancel', onCancel)
      document.removeEventListener('touchmove', onMove)
    }
  }, [])

  const reveal = refreshing ? 48 : pull
  const progress = Math.min(pull / PULL_THRESHOLD, 1)
  return (
    <div
      role="status"
      aria-live="polite"
      style={{ clipPath: `inset(0 0 ${MAX_PULL - reveal}px 0)` }}
      className="pointer-events-none fixed inset-x-0 top-0 z-[200] flex h-[110px] items-start justify-center pt-[calc(env(safe-area-inset-top)+8px)] transition-[clip-path] duration-150 md:hidden"
    >
      {refreshing ? <span className="sr-only">{t.common.refreshing}</span> : null}
      <div
        aria-hidden
        style={{
          opacity: refreshing ? 1 : progress,
          transform: refreshing ? undefined : `rotate(${progress * 360}deg)`,
        }}
        className={`size-7 rounded-full border-2 border-line border-t-accent bg-surface-raised ${refreshing ? 'animate-spin' : ''}`}
      />
    </div>
  )
}
