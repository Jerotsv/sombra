/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { CSP, runtimeCaching } from './src/pwa'

/** La política de seguridad solo en la web publicada: en desarrollo, Vite necesita scripts en línea. */
const csp = (): Plugin => ({
  name: 'sombra-csp',
  apply: 'build',
  transformIndexHtml: (html) => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
})

export default defineConfig({
  base: '/sombra/',
  worker: { format: 'es' },
  // Los tests de lógica corren en Node; los de interfaz llevan // @vitest-environment jsdom.
  // unstubGlobals: lo que un test sustituye (fetch, Worker…) se restaura solo al terminar.
  test: { setupFiles: ['src/test/setup.ts'], unstubGlobals: true },
  plugins: [
    react(),
    tailwindcss(),
    csp(),
    VitePWA({
      // Una versión nueva se instala en segundo plano y se usa la próxima vez que abras la app:
      // nunca recarga la página a mitad de una ruta.
      registerType: 'prompt',
      includeAssets: ['icon-192.png', 'icon-512.png'],
      manifest: {
        id: '/sombra/',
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
        runtimeCaching,
      },
    }),
  ],
})
