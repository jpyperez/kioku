// Uma haste com um "V" perto da ponta; girada de 60 em 60 graus forma o cristal de seis pontas.
const ARM = 'M12 12V2.5M9.2 5.1 12 7.9l2.8-2.8'
const ANGLES = [0, 60, 120, 180, 240, 300]

/** Floco da proteção: decorativo; o rótulo do bloco ou o contexto carrega o significado. */
export function Snowflake({ className = 'size-5' }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ANGLES.map((a) => (
        <path key={a} d={ARM} transform={`rotate(${a} 12 12)`} />
      ))}
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
    </svg>
  )
}
