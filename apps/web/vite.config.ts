/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/** Globs pré-cacheados pelo service worker (src/sw.ts); exportados para o teste conferir. */
export const injectManifestOptions = {
  globPatterns: ['**/*.{js,css,html,woff2,png,svg}'],
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // autoUpdate: app de um usuário só; a nova versão assume na próxima abertura, sem diálogo.
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['icons/apple-touch-icon.png', 'favicon.ico', 'icons/favicon-32.png'],
      // SW próprio (src/sw.ts) para tratar push; precache, fallback SPA e autoUpdate ficam lá.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectManifest: injectManifestOptions,
      manifest: {
        name: 'Kioku',
        short_name: 'Kioku',
        lang: 'pt-BR',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        theme_color: '#f6efe0',
        background_color: '#f6efe0',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
  server: { proxy: { '/api': 'http://localhost:8787' } },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
