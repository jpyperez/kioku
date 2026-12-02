// Gera os ícones do PWA a partir de scripts/icon-source.jpg (1024×1024, cartões vermelhos com 記
// sobre creme). Uso: node scripts/make-icons.mjs
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const here = dirname(fileURLToPath(import.meta.url))
const source = join(here, 'icon-source.jpg')
const out = join(here, '..', 'public', 'icons')
mkdirSync(out, { recursive: true })

// Os cartões ocupam o miolo da imagem; os ícones comuns recortam esse miolo para eles
// aparecerem maiores. O maskable usa a imagem inteira: os cartões já cabem na zona segura.
const CROP = { left: 191, top: 169, width: 640, height: 640 }

const jobs = [
  ['icon-192.png', 192, true],
  ['icon-512.png', 512, true],
  ['icon-maskable-512.png', 512, false],
  ['apple-touch-icon.png', 180, true],
]
for (const [name, size, crop] of jobs) {
  const img = sharp(source)
  await (crop ? img.extract(CROP) : img).resize(size, size).png().toFile(join(out, name))
  console.log('ok', name)
}
