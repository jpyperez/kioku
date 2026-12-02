import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      'virtual:fsrs-native': fileURLToPath(new URL('./src/fsrs/native-stub.ts', import.meta.url)),
    },
  },
  // Dexie captura `indexedDB` ao ser importado: o polyfill precisa vir antes de qualquer teste.
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    setupFiles: ['fake-indexeddb/auto'],
    // Cada arquivo sobe um PGlite e aplica as migrações; em paralelo o primeiro teste passa de 5 s.
    testTimeout: 30_000,
  },
})
