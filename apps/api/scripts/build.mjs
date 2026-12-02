// Empacota a API de produção (src/server.ts) num só ESM: dist/server.mjs.
// O runtime Node da Vercel não resolve imports TS sem extensão nem o `main: src/index.ts` de
// @kioku/core; empacotado, a função só depende deste arquivo.
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'

// A Vercel não leva pacotes externos para a função (só o bundle), então o otimizador FSRS vai
// dentro de dist/server.mjs: o carregador JS do binding é empacotado e o binário nativo do Linux
// entra comprimido (gzip + base64) pelo módulo virtual `virtual:fsrs-native`. Em tempo de
// execução ele é gravado em /tmp e apontado por NAPI_RS_NATIVE_LIBRARY_PATH.
// Fora do Linux (ex.: Windows local) não há binário a embutir: o módulo vale `null` e o
// otimizador usa o pacote instalado. FSRS_NATIVE_PACKAGE (ex.: binding-win32-x64-msvc) força
// outro pacote, só para simular a função fora do Linux.
function nativeBlob() {
  const name =
    process.env.FSRS_NATIVE_PACKAGE ??
    (process.platform === 'linux' && process.arch === 'x64' ? 'binding-linux-x64-gnu' : null)
  if (!name) return null
  // No pnpm os pacotes opcionais ficam ao lado do binding, na pasta virtual do .pnpm.
  const bindingDir = realpathSync('node_modules/@open-spaced-repetition/binding')
  const dir = join(dirname(bindingDir), name)
  if (!existsSync(dir)) {
    console.warn(`aviso: ${name} não instalado; o otimizador FSRS não será embutido`)
    return null
  }
  const file = readdirSync(dir).find((f) => f.endsWith('.node'))
  if (!file) return null
  const [, platform, arch] = name.split('-')
  return {
    platform,
    arch,
    file,
    gz64: gzipSync(readFileSync(join(dir, file)), { level: 9 }).toString('base64'),
  }
}

const fsrsNativePlugin = {
  name: 'fsrs-native',
  setup(b) {
    b.onResolve({ filter: /^virtual:fsrs-native$/ }, () => ({
      path: 'fsrs-native',
      namespace: 'fsrs-native',
    }))
    b.onLoad({ filter: /.*/, namespace: 'fsrs-native' }, () => ({
      contents: `export default ${JSON.stringify(nativeBlob())}`,
      loader: 'js',
    }))
  },
}

const result = await build({
  entryPoints: ['src/server.ts'],
  outfile: 'dist/server.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: true,
  metafile: true,
  logLevel: 'warning',
  // Opcionais do `ws` (aceleração nativa), carregados com try/catch.
  plugins: [fsrsNativePlugin],
  external: [
    'bufferutil',
    'utf-8-validate',
    // O carregador do binding é empacotado; os binários por plataforma não (ver acima).
    '@open-spaced-repetition/binding-*',
    '*.node',
  ],
  // Dependências CommonJS empacotadas em ESM ainda chamam `require` para módulos do Node.
  banner: {
    js: "import { createRequire as __kiokuCreateRequire } from 'node:module'; const require = __kiokuCreateRequire(import.meta.url);",
  },
})

// A autenticação falsa do servidor local nunca pode ir para produção.
const forbidden = Object.keys(result.metafile.inputs).filter((p) => /(^|\/)src\/dev\.ts$/.test(p))
if (forbidden.length > 0) {
  console.error(`dist/server.mjs não pode incluir: ${forbidden.join(', ')}`)
  process.exit(1)
}
