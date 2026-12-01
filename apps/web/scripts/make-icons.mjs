// Gera os ícones do PWA (记 em vermelho-tinta sobre creme). Uso: node scripts/make-icons.mjs
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons')
mkdirSync(out, { recursive: true })

const PAPER = '#f6efe0'
const INK = '#b23a2e'

function svg(size, glyphScale) {
  const fs = Math.round(size * glyphScale)
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
      <rect width="100%" height="100%" fill="${PAPER}"/>
      <text x="50%" y="50%" dy="0.35em" text-anchor="middle" font-size="${fs}"
        font-family="Yu Gothic, Meiryo, Noto Sans CJK JP, Hiragino Sans, sans-serif"
        font-weight="700" fill="${INK}">記</text>
    </svg>`,
  )
}

const jobs = [
  ['icon-192.png', 192, 0.62],
  ['icon-512.png', 512, 0.62],
  ['icon-maskable-512.png', 512, 0.46], // zona segura do maskable
  ['apple-touch-icon.png', 180, 0.62],
]
for (const [name, size, scale] of jobs) {
  await sharp(svg(size, scale)).png().toFile(join(out, name))
  console.log('ok', name)
}
