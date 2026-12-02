import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  type Modifier,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { type ReactNode, useEffect, useState } from 'react'
import { t } from '../strings/pt-BR'

/** O item só anda na vertical, mesmo que o ponteiro saia para os lados. */
const lockToVerticalAxis: Modifier = ({ transform }) => ({ ...transform, x: 0 })

function GripIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
      <circle cx="9" cy="6" r="1.6" />
      <circle cx="15" cy="6" r="1.6" />
      <circle cx="9" cy="12" r="1.6" />
      <circle cx="15" cy="12" r="1.6" />
      <circle cx="9" cy="18" r="1.6" />
      <circle cx="15" cy="18" r="1.6" />
    </svg>
  )
}

function Row({
  id,
  label,
  className,
  children,
}: {
  id: string
  label: string
  className: string
  children(handle: ReactNode): ReactNode
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id })
  const handle = (
    <button
      ref={setActivatorNodeRef}
      type="button"
      aria-label={t.sortable.handle(label)}
      {...attributes}
      {...listeners}
      // touch-none: o dedo na alça arrasta o item em vez de rolar a página.
      className="grid min-h-11 w-8 shrink-0 cursor-grab touch-none place-items-center rounded-control text-ink-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-focus active:cursor-grabbing"
    >
      <GripIcon />
    </button>
  )
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`${className} ${isDragging ? 'relative z-10 shadow-lg' : ''}`}
    >
      {children(handle)}
    </li>
  )
}

/**
 * Lista que o usuário reordena arrastando pela alça (mouse, toque ou teclado). A nova ordem
 * aparece na hora e é entregue a `onReorder` como a lista completa de ids.
 */
export function SortableList<T>({
  items,
  getId,
  getLabel,
  onReorder,
  renderItem,
  itemClassName,
  className,
}: {
  items: T[]
  getId(item: T): string
  /** Nome do item, para a alça e os anúncios de leitor de tela. */
  getLabel(item: T): string
  onReorder(ids: string[]): void
  /** `handle` é o botão de arrastar; o item decide onde colocá-lo. */
  renderItem(item: T, handle: ReactNode): ReactNode
  itemClassName: string
  className?: string
}) {
  // Ordem otimista: vale até os dados persistidos chegarem (`items` novo), sem o item "voltar".
  const [override, setOverride] = useState<string[] | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `items` novo = dados persistidos chegaram
  useEffect(() => setOverride(null), [items])

  const byId = new Map(items.map((i) => [getId(i), i]))
  const ids = override ?? items.map(getId)
  const shown = ids.map((id) => byId.get(id)).filter((i): i is T => i !== undefined)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const label = (id: string) => {
    const item = byId.get(id)
    return item === undefined ? '' : getLabel(item)
  }
  const place = (id: string, order: string[]) =>
    t.sortable.position(order.indexOf(id) + 1, order.length)

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    const from = ids.indexOf(String(active.id))
    const to = ids.indexOf(String(over.id))
    if (from < 0 || to < 0) return
    const next = arrayMove(ids, from, to)
    setOverride(next)
    onReorder(next)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[lockToVerticalAxis]}
      onDragEnd={onDragEnd}
      accessibility={{
        screenReaderInstructions: { draggable: t.sortable.instructions },
        announcements: {
          onDragStart: ({ active }) =>
            t.sortable.picked(label(String(active.id)), place(String(active.id), ids)),
          onDragOver: ({ active, over }) =>
            over
              ? t.sortable.moved(label(String(active.id)), place(String(over.id), ids))
              : undefined,
          onDragEnd: ({ active, over }) =>
            t.sortable.dropped(label(String(active.id)), place(String(over?.id ?? active.id), ids)),
          onDragCancel: ({ active }) => t.sortable.cancelled(label(String(active.id))),
        },
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul className={className}>
          {shown.map((item) => (
            <Row
              key={getId(item)}
              id={getId(item)}
              label={getLabel(item)}
              className={itemClassName}
            >
              {(handle) => renderItem(item, handle)}
            </Row>
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  )
}
