import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      useCredentials: true,
      manifest: {
        name: 'Tandem',
        short_name: 'Tandem',
        description: 'Our trips, offline.',
        display: 'standalone',
        background_color: '#f6f3ec',
        theme_color: '#356854',
        icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api/, /^\/__gate/],
      },
    }),
  ],
  server: { proxy: { '/api': 'http://127.0.0.1:8793' } },
})
