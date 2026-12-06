import type { ReactNode } from 'react'

type IconProps = { className?: string }

// Traço de ~1.75 sem preenchimento, na linha dos SF Symbols. Decorativos: o rótulo vem do texto.
function Svg({ className = 'size-6', children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {children}
    </svg>
  )
}

/** Hoje: sol nascendo. */
export function TodayIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
    </Svg>
  )
}

/** Baralhos: cartões empilhados. */
export function DecksIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="5" y="8" width="14" height="11" rx="2" />
      <path d="M8 5h8" />
    </Svg>
  )
}

/** Progresso: barras. */
export function ProgressIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M6 19v-6M12 19V5M18 19v-9" />
    </Svg>
  )
}

/** Ajustes: controles deslizantes. */
export function SettingsIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 8h9M17 8h3M4 16h3M11 16h9" />
      <circle cx="15" cy="8" r="2" />
      <circle cx="9" cy="16" r="2" />
    </Svg>
  )
}

/** Fechar (sair da revisão). */
export function CloseIcon(props: IconProps) {
  return (
    <Svg className="size-5" {...props}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Svg>
  )
}

/** Difícil: ondinha. */
export function HardIcon(props: IconProps) {
  return (
    <Svg className="size-5" {...props}>
      <path d="M4 12c2-4 4-4 6 0s4 4 6 0 3-3 4-2" />
    </Svg>
  )
}

/** Bom: um visto. */
export function GoodIcon(props: IconProps) {
  return (
    <Svg className="size-5" {...props}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </Svg>
  )
}

/** Fácil: dois vistos. */
export function EasyIcon(props: IconProps) {
  return (
    <Svg className="size-5" {...props}>
      <path d="M2.5 12.5l4.5 4.5L15 8.5M10.5 15.5l1.5 1.5L21.5 7.5" />
    </Svg>
  )
}

/** Editar: lápis discreto. */
export function EditIcon(props: IconProps) {
  return (
    <Svg className="size-5" {...props}>
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
      <path d="M14 6l4 4" />
    </Svg>
  )
}

/** Rascunho: rabisco com caneta. */
export function DrawIcon(props: IconProps) {
  return (
    <Svg className="size-5" {...props}>
      <path d="M4 17c2-4 5-4 6 0s4 4 6-2 3-7 4-9" />
    </Svg>
  )
}
