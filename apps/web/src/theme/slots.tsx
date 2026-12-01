/** Slots de tema: o Washi A1 não desenha ilustração; o carimbo (hanko 済) é o da celebração. */
export function ThemeIllustration(): null {
  return null
}

export function SessionCelebration(_props: { studyDay?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 96 96"
      className="stamp-in size-24 text-accent"
      focusable="false"
    >
      <rect x="6" y="6" width="84" height="84" rx="10" className="fill-accent" />
      <rect
        x="12"
        y="12"
        width="72"
        height="72"
        rx="6"
        fill="none"
        className="stroke-accent-ink"
        strokeWidth="2"
      />
      <text
        x="48"
        y="50"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="52"
        fontWeight="700"
        className="fill-accent-ink"
        fontFamily="'Yu Mincho', 'Hiragino Mincho ProN', 'Noto Serif CJK JP', serif"
      >
        済
      </text>
    </svg>
  )
}
