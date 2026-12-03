export type CardTextSize = 'huge' | 'large' | 'medium' | 'base'

const STRUCTURED = /```|\$\$|^\s*(?:[-*+]|\d+\.)\s|!\[/m

function stripInline(text: string): string {
  return text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`$]/g, '')
}

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter('und', { granularity: 'grapheme' })
    : undefined

/** Caracteres visíveis: normaliza para NFC antes (hangul em jamos e acentos combinados contam como um). */
function countChars(text: string): number {
  const nfc = text.normalize('NFC')
  if (segmenter) return [...segmenter.segment(nfc)].length
  return Array.from(nfc).length
}

/** Tamanho do texto de um lado do cartão, pelo texto visível: pouco texto cresce. */
export function cardTextSize(source: string): CardTextSize {
  if (STRUCTURED.test(source)) return 'base'
  const lines = stripInline(source)
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
  if (lines.length === 0 || lines.length > 3) return 'base'
  const counts = lines.map(countChars)
  const total = counts.reduce((a, b) => a + b, 0)
  if (total > 40) return 'base'
  const longest = Math.max(...counts)
  if (longest <= 4) return 'huge'
  if (longest <= 12) return 'large'
  return 'medium'
}

const CLASSES: Record<CardTextSize, string> = {
  huge: 'text-center leading-tight text-[clamp(2.5rem,19vw,6rem)]',
  large: 'text-center leading-tight text-[clamp(2rem,12vw,3rem)]',
  medium: 'text-center text-[clamp(1.5rem,8vw,2rem)]',
  base: '',
}

export function cardTextClass(size: CardTextSize): string {
  return CLASSES[size]
}
