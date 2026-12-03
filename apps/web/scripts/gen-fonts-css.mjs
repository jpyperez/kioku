// Gera src/fonts-scripts.css e font-slices.json a partir dos pacotes Noto do Fontsource.
// Uso: node scripts/gen-fonts-css.mjs (rodar de apps/web; o resultado é versionado).
//
// - Cada @font-face mantém o unicode-range da fatia, menos o que é latim/ASCII (< U+0100): letras,
//   dígitos e pontuação ficam sempre no Source Serif 4, mesmo em cartões mistos ("あ (a)").
// - "Eager" = fatias com muitos caracteres de kana/hangul: entram no pré-cache do PWA. As demais
//   (kanji e hangul raros) entram em assets/fonts-lazy/ e só são baixadas e cacheadas quando usadas.
import fs from 'node:fs'

const FAMILIES = [
  {
    pkg: '@fontsource-variable/noto-sans-jp',
    family: 'Noto Sans JP Variable',
    base: 'noto-sans-jp',
    // hiragana e katakana inteiros: qualquer fatia com ao menos um kana é pré-cacheada
    wanted: [
      [0x3041, 0x3096],
      [0x309d, 0x309f],
      [0x30a1, 0x30fa],
      [0x30fc, 0x30ff],
    ],
    minHit: 1,
  },
  {
    pkg: '@fontsource-variable/noto-sans-kr',
    family: 'Noto Sans KR Variable',
    base: 'noto-sans-kr',
    // jamo, compatibility jamo, syllables
    wanted: [
      [0x1100, 0x11ff],
      [0x3131, 0x318e],
      [0xac00, 0xd7a3],
    ],
    minHit: 5,
  },
]

function parseRange(list) {
  const out = []
  for (const part of list.split(',')) {
    const [a, b] = part.trim().replace(/U\+/g, '').split('-')
    const lo = Number.parseInt(a, 16)
    out.push([lo, b ? Number.parseInt(b, 16) : lo])
  }
  return out
}

function dropLatin(ranges) {
  const out = []
  for (const [lo, hi] of ranges) {
    if (hi < 0x100) continue
    out.push([Math.max(lo, 0x100), hi])
  }
  return out
}

const hex = (n) => n.toString(16).toUpperCase()
const fmt = (ranges) =>
  ranges.map(([a, b]) => (a === b ? `U+${hex(a)}` : `U+${hex(a)}-${hex(b)}`)).join(',')

function countHits(ranges, wanted) {
  let hit = 0
  for (const [lo, hi] of ranges) {
    for (const [wl, wh] of wanted) {
      const a = Math.max(lo, wl)
      const b = Math.min(hi, wh)
      if (b >= a) hit += b - a + 1
    }
  }
  return hit
}

const eager = []
let css = '/* GERADO por scripts/gen-fonts-css.mjs — não editar à mão. */\n'

for (const f of FAMILIES) {
  const src = fs.readFileSync(`node_modules/${f.pkg}/wght.css`, 'utf8')
  const faces = [
    ...src.matchAll(
      /url\(\.\/files\/([^)]+)\) format\('woff2-variations'\);\s*unicode-range: ([^;]+);/g,
    ),
  ]
  // Guarda: se o Fontsource mudar o formato do CSS, o regex deixaria de casar e o gerador
  // produziria um CSS vazio ou incompleto sem avisar.
  const declared = (src.match(/@font-face/g) ?? []).length
  if (faces.length === 0 || faces.length !== declared) {
    throw new Error(
      `${f.pkg}: ${faces.length} de ${declared} @font-face reconhecidos em wght.css; o formato do pacote mudou, ajuste o regex.`,
    )
  }
  for (const m of faces) {
    const file = m[1]
    const ranges = dropLatin(parseRange(m[2]))
    if (ranges.length === 0) continue
    if (countHits(ranges, f.wanted) >= f.minHit) eager.push(file)
    css += `@font-face {
  font-family: "${f.family}";
  font-style: normal;
  font-display: swap;
  font-weight: 100 900;
  src: url(../node_modules/${f.pkg}/files/${file}) format("woff2-variations");
  unicode-range: ${fmt(ranges)};
}
`
  }
}

// Hebraico: um único bloco pequeno (~8 KB por peso), sempre pré-cacheado.
for (const weight of [400, 700]) {
  css += `@font-face {
  font-family: "Noto Serif Hebrew";
  font-style: normal;
  font-display: swap;
  font-weight: ${weight};
  src: url(../node_modules/@fontsource/noto-serif-hebrew/files/noto-serif-hebrew-hebrew-${weight}-normal.woff2) format("woff2");
  unicode-range: U+0307-0308,U+0590-05FF,U+200C-2010,U+20AA,U+25CC,U+FB1D-FB4F;
}
`
}

if (eager.length === 0) throw new Error('nenhuma fatia eager: confira `wanted` e `minHit`.')

fs.writeFileSync('src/fonts-scripts.css', css)
fs.writeFileSync('font-slices.json', `${JSON.stringify({ eager }, null, 2)}\n`)
console.log(`eager: ${eager.length} fatias; css: ${css.length} bytes`)
