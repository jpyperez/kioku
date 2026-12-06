import { type PointerEvent, useCallback, useEffect, useRef, useState } from 'react'
import { t } from '../../strings/pt-BR'
import { Button } from '../../ui/button'

interface Point {
  x: number
  y: number
}

type Stroke = Point[]

const MIN_STEP_PX = 2.5
const SMOOTH_ALPHA = 0.65

function strokeColor(el: HTMLCanvasElement): string {
  const val = getComputedStyle(el).color
  return val || '#1c1917'
}

function redraw(canvas: HTMLCanvasElement, strokes: readonly Stroke[]) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const dpr = window.devicePixelRatio || 1
  const w = canvas.clientWidth || 300
  const h = canvas.clientHeight || 200
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.strokeStyle = strokeColor(canvas)
  ctx.lineWidth = 4.5
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const stroke of strokes) {
    if (stroke.length === 0) continue
    const first = stroke[0] as Point
    if (stroke.length === 1) {
      ctx.beginPath()
      ctx.arc(first.x, first.y, 2.25, 0, Math.PI * 2)
      ctx.fillStyle = ctx.strokeStyle
      ctx.fill()
      continue
    }
    ctx.beginPath()
    ctx.moveTo(first.x, first.y)
    if (stroke.length === 2) {
      const second = stroke[1] as Point
      ctx.lineTo(second.x, second.y)
      ctx.stroke()
      continue
    }
    // Curvas quadráticas pelos pontos médios para suavizar cantos e tremor.
    for (let i = 1; i < stroke.length - 1; i++) {
      const p1 = stroke[i] as Point
      const p2 = stroke[i + 1] as Point
      ctx.quadraticCurveTo(p1.x, p1.y, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2)
    }
    const last = stroke[stroke.length - 1] as Point
    ctx.lineTo(last.x, last.y)
    ctx.stroke()
  }
}

/**
 * Área efêmera para traçar caracteres à mão durante a revisão.
 * Reinicia ao trocar de cartão (`key={cardId}`) e não grava nada em disco nem sync.
 */
export function Scratchpad() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const strokesRef = useRef<Stroke[]>([])
  const activeStroke = useRef<Stroke | null>(null)
  const [hasStrokes, setHasStrokes] = useState(false)

  const paint = useCallback(() => {
    const canvas = canvasRef.current
    if (canvas) redraw(canvas, strokesRef.current)
  }, [])

  useEffect(() => {
    paint()
    const onResize = () => paint()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [paint])

  function pointOf(e: PointerEvent<HTMLCanvasElement>): Point {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  function onPointerDown(e: PointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const stroke: Stroke = [pointOf(e)]
    activeStroke.current = stroke
    strokesRef.current.push(stroke)
    setHasStrokes(true)
    paint()
  }

  function onPointerMove(e: PointerEvent<HTMLCanvasElement>) {
    const stroke = activeStroke.current
    if (!stroke) return
    const raw = pointOf(e)
    const prev = stroke[stroke.length - 1]
    if (prev) {
      if (Math.hypot(raw.x - prev.x, raw.y - prev.y) < MIN_STEP_PX) return
      stroke.push({
        x: prev.x + (raw.x - prev.x) * SMOOTH_ALPHA,
        y: prev.y + (raw.y - prev.y) * SMOOTH_ALPHA,
      })
    } else {
      stroke.push(raw)
    }
    paint()
  }

  function onPointerUp(e: PointerEvent<HTMLCanvasElement>) {
    if (!activeStroke.current) return
    activeStroke.current = null
    e.currentTarget.releasePointerCapture?.(e.pointerId)
  }

  function undo() {
    if (strokesRef.current.length === 0) return
    strokesRef.current.pop()
    setHasStrokes(strokesRef.current.length > 0)
    paint()
  }

  function clear() {
    strokesRef.current = []
    activeStroke.current = null
    setHasStrokes(false)
    paint()
  }

  return (
    <div className="flex flex-col gap-2" data-testid="scratchpad">
      <canvas
        ref={canvasRef}
        aria-label={t.review.scratchpadLabel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="h-44 w-full touch-none rounded-card border border-line bg-surface-raised text-ink"
      />
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" disabled={!hasStrokes} onClick={undo}>
          {t.review.scratchpadUndo}
        </Button>
        <Button size="sm" variant="ghost" disabled={!hasStrokes} onClick={clear}>
          {t.review.scratchpadClear}
        </Button>
      </div>
    </div>
  )
}
