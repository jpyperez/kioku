import * as Dropdown from '@radix-ui/react-dropdown-menu'
import type { ReactNode } from 'react'

const content =
  'z-50 min-w-40 rounded-card border border-line bg-surface-raised p-1 text-ink shadow-lg font-ui'
const item =
  'flex min-h-11 cursor-pointer items-center rounded-control px-3 outline-none data-[highlighted]:bg-surface'

export function Menu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Dropdown.Root>
      <Dropdown.Trigger
        aria-label={label}
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-control text-ink focus-visible:outline-2 focus-visible:outline-focus"
      >
        <span aria-hidden="true">⋯</span>
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content align="end" className={content}>
          {children}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  )
}

export function MenuItem({
  onSelect,
  danger = false,
  children,
}: {
  onSelect(): void
  danger?: boolean
  children: ReactNode
}) {
  return (
    <Dropdown.Item onSelect={onSelect} className={`${item} ${danger ? 'text-danger' : ''}`}>
      {children}
    </Dropdown.Item>
  )
}
