import type { ButtonHTMLAttributes } from 'react'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'

const base =
  'inline-flex items-center justify-center gap-2 rounded-control font-ui font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50 disabled:pointer-events-none'

export type ButtonSize = 'md' | 'sm'

// `sm`: mais compacto na largura e no texto, mas com os mesmos 44px de toque que a Apple pede.
const sizes: Record<ButtonSize, string> = {
  md: 'min-h-11 min-w-11 px-4 text-base',
  sm: 'min-h-11 min-w-11 px-3 text-sm',
}

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-accent-ink',
  secondary: 'border border-line bg-surface-raised text-ink',
  ghost: 'text-ink',
  danger: 'border border-danger text-danger',
}

export function buttonClass(
  variant: ButtonVariant = 'secondary',
  extra = '',
  size: ButtonSize = 'md',
): string {
  return `${base} ${sizes[size]} ${variants[variant]} ${extra}`.trim()
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <button type={type} className={buttonClass(variant, className, size)} {...rest} />
}
