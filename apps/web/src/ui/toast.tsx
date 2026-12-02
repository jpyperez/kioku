import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

const DURATION_MS = 4000

interface ToastItem {
  id: number
  message: string
}

type Show = (message: string) => void

// Sem provedor (ex.: um componente renderizado sozinho em teste) o aviso simplesmente não aparece.
const ToastContext = createContext<Show>(() => {})

/** Mostra um aviso passageiro: `const toast = useToast(); toast('Nota salva')`. */
export function useToast(): Show {
  return useContext(ToastContext)
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const nextId = useRef(0)
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())

  useEffect(() => {
    const pending = timers.current
    return () => {
      for (const timer of pending) clearTimeout(timer)
    }
  }, [])

  const show = useCallback<Show>((message) => {
    const id = nextId.current++
    setItems((prev) => [...prev.slice(-2), { id, message }])
    const timer = setTimeout(() => {
      timers.current.delete(timer)
      setItems((prev) => prev.filter((i) => i.id !== id))
    }, DURATION_MS)
    timers.current.add(timer)
  }, [])

  const value = useMemo(() => show, [show])

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Fica acima da navegação inferior no celular. */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex flex-col items-center gap-2 px-4 md:bottom-6"
      >
        {items.map((i) => (
          <p
            key={i.id}
            className="max-w-md rounded-card border border-line bg-surface-raised px-4 py-3 text-center text-ink shadow-lg"
          >
            {i.message}
          </p>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
