// Empacota a API de produção (src/server.ts) num só ESM: dist/server.mjs.
// O runtime Node da Vercel não resolve imports TS sem extensão nem o `main: src/index.ts` de
// @kioku/core; empacotado, a função só depende deste arquivo.
import { build } from 'esbuild'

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
  external: [
    'bufferutil',
    'utf-8-validate',
    // Binário nativo do otimizador FSRS: carregado em tempo de execução, nunca empacotado.
    '@open-spaced-repetition/binding',
    '@open-spaced-repetition/binding-*',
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
