/** Binário nativo do otimizador FSRS embutido pelo build (scripts/build.mjs); `null` sem ele. */
declare module 'virtual:fsrs-native' {
  const blob: { platform: string; arch: string; file: string; gz64: string } | null
  export default blob
}
