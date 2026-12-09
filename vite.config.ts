/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: '/sombra/',
  worker: { format: 'es' },
  // Los tests de lógica corren en Node; los de interfaz llevan // @vitest-environment jsdom.
  test: { setupFiles: ['src/test/setup.ts'] },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'Sombra · rutas a pie por la sombra',
        short_name: 'Sombra',
        description: 'El camino con más sombra para ir andando, según la hora del día.',
        lang: 'es',
        theme_color: '#34495A',
        background_color: '#CBC2B4',
        display: 'standalone',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        globIgnores: ['data/**'],
        runtimeCaching: [
          { urlPattern: /\/data\/madrid\//, handler: 'StaleWhileRevalidate', options: { cacheName: 'datos-madrid', expiration: { maxEntries: 300 } } },
          { urlPattern: /tiles\.openfreemap\.org/, handler: 'StaleWhileRevalidate', options: { cacheName: 'mapa', expiration: { maxEntries: 500 } } },
        ],
      },
    }),
  ],
})
