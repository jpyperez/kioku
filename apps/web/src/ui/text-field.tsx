import { type InputHTMLAttributes, useId } from 'react'

export function TextField({
  label,
  error,
  ...rest
}: { label: string; error?: string | undefined } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm text-ink-muted">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        className="min-h-11 rounded-control border border-line bg-surface px-3 text-base text-ink focus-visible:outline-2 focus-visible:outline-focus"
        {...rest}
      />
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}
