import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Dexie captura `indexedDB` ao ser importado: o polyfill precisa vir antes de qualquer teste.
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    setupFiles: ['fake-indexeddb/auto'],
  },
})
