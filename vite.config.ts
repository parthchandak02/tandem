/// <reference types="vitest/config" />
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// The site password also covers icon files, and a phone doesn't sign in to fetch them, so the
// Home Screen icon travels inside the page itself.
const inlineTouchIcon = {
  name: 'inline-touch-icon',
  transformIndexHtml: (html: string) =>
    html.replace('/apple-touch-icon.png', `data:image/png;base64,${fs.readFileSync('public/apple-touch-icon.png').toString('base64')}`),
}

// web/styles.css imports the font packages by name; these lines swap in trimmed copies in web/fonts:
// Latin and Latin Extended only, woff2 only, and a small italic for the trip's name. The phone then
// stores about 0.6 MB less, and the Plan's title font is about 45 kB instead of 150 kB.
const fonts = (file: string) => fileURLToPath(new URL(`web/fonts/${file}`, import.meta.url))
const fontAlias = [
  { find: /^@fontsource-variable\/fraunces$/, replacement: fonts('fraunces.css') },
  { find: /^@fontsource-variable\/fraunces\/full-italic\.css$/, replacement: fonts('fraunces-title.css') },
  { find: /^@fontsource-variable\/inter\/opsz\.css$/, replacement: fonts('inter.css') },
  { find: /^@fontsource\/dm-mono\/500\.css$/, replacement: fonts('dm-mono.css') },
  { find: /^@fontsource\/bebas-neue$/, replacement: fonts('bebas-neue.css') },
]

// When this copy was built. The page carries it, and version.json says it for the saved copy, so an
// open page can tell that a newer version is in charge (web/lib/useUpdate.ts).
const built = new Date().toISOString().slice(0, 16).replace('T', ' ')
const versionFile = {
  name: 'version-file',
  generateBundle(this: { emitFile: (file: { type: 'asset'; fileName: string; source: string }) => void }) {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ built }) })
  },
}

export default defineConfig({
  resolve: { alias: fontAlias },
  define: { __BUILT__: JSON.stringify(built) },
  plugins: [
    inlineTouchIcon,
    versionFile,
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      useCredentials: true,
      manifest: {
        name: 'Tandem',
        short_name: 'Tandem',
        description: 'Our trips, offline.',
        display: 'standalone',
        background_color: '#efe6d2',
        theme_color: '#2f5d3a',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // A new version takes over as soon as it's downloaded, instead of waiting for every tab to
        // close; the page asks before reloading (web/lib/useUpdate.ts).
        skipWaiting: true,
        clientsClaim: true,
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,pbf,json,pmtiles}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api/, /^\/__gate/, /^\/photos/, /^\/maps/, /^\/files/, /^\/oauth/, /^\/mcp/, /^\/\.well-known/],
        // Shows reminders sent from the Mac mini and opens the right screen when one is tapped.
        importScripts: ['push-sw.js'],
        runtimeCaching: [
          {
            urlPattern: /\/photos\//,
            handler: 'CacheFirst',
            options: { cacheName: 'photos', expiration: { maxEntries: 400 } },
          },
          {
            // Uploaded documents never change once saved, so a copy kept here works with no signal.
            urlPattern: /\/files\//,
            handler: 'CacheFirst',
            options: { cacheName: 'documents', expiration: { maxEntries: 300 } },
          },
        ],
      },
    }),
  ],
  worker: { format: 'es' },
  server: {
    host: '127.0.0.1',
    port: Number(process.env.VITE_PORT ?? 5173),
    proxy: { '/api': `http://127.0.0.1:${process.env.API_PORT ?? 8793}` },
  },
  // maplibre-gl is its own chunk at about 1.1 MB and loads only when a map opens; the app shell is
  // about 380 kB. Both are expected, so the limit sits above them instead of the 500 kB default.
  // The PWA closeBundle and map worker load often take a few seconds; that is expected, so
  // Rolldown's PLUGIN_TIMINGS check stays off rather than printing on every CI build.
  build: {
    chunkSizeWarningLimit: 1200,
    rolldownOptions: { checks: { bundlerTimings: false } },
  },
  // One worker per test file, so a mock or a warning cannot leak into the next file.
  // Written down on purpose: left unset, Vitest suggests sharing workers instead.
  test: { isolate: true },
})
