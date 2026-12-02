/** Chama da sequência: decorativa; o número ao lado (ou o rótulo do bloco) carrega o significado. */
export function Flame({ lit, className = '' }: { lit: boolean; className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill={lit ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={lit ? 1 : 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`${lit ? 'text-accent' : 'text-ink-muted'} ${className}`}
    >
      <path d="M12 2c.6 3.2-1.4 4.8-3 6.6C7.3 10.5 6 12.3 6 14.6 6 18.1 8.7 21 12 21s6-2.9 6-6.4c0-2.2-1-3.9-2.2-5.2-.3 1.2-.9 2-1.8 2.5.4-3.6-.4-6.9-2-9.9z" />
    </svg>
  )
}
