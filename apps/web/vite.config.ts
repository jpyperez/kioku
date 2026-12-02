/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/** Opções do Workbox; exportadas para o teste conferir sem montar o plugin. */
export const workboxOptions = {
  globPatterns: ['**/*.{js,css,html,woff2,png,svg}'],
  navigateFallback: 'index.html',
  // O callback do OAuth (/api/auth/callback/google) é uma navegação; o SW não pode devolver a casca.
  navigateFallbackDenylist: [/^\/api\//],
  cleanupOutdatedCaches: true,
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // autoUpdate: app de um usuário só; a nova versão assume na próxima abertura, sem diálogo.
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['icons/apple-touch-icon.png'],
      workbox: workboxOptions,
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
