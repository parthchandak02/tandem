// The view-only Tandem: no password, nothing can be changed, and private details are taken out
// on the server (shared/redact.ts) before anything leaves it. Two ways in:
//  - the main address (Parth, 7 Dec 2026): the password gate sends every read from someone
//    without the password here (GATE_GUEST_UPSTREAM), so / and /api/* are answered too;
//  - the older /view address, which the tunnel sends here directly.
// The real API, uploads and people never come here. Only GET and HEAD are answered, so a viewer
// can never write anything, and every answer says X-Tandem-View so the page knows what it has.
import fs from 'node:fs'
import path from 'node:path'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono, type Context } from 'hono'
import { redactDoc } from '../shared/redact'
import type { LineBuilder } from './lines'
import type { Store } from './store'
import type { WeatherService } from './weather'

export interface ViewOptions {
  store: Store
  lines?: LineBuilder
  weather?: WeatherService
  dataDir: string
  distDir?: string
  logosDir?: string
}

/** Photos that are fine to show anyone: day pictures and option galleries, never uploads. */
const PUBLIC_PHOTOS = /^\/photos\/(?!looks\/)[\w-]+\/[\w.-]+\.(jpe?g|png|webp|avif)$/i
const NOINDEX = 'noindex, nofollow, noarchive'
/** Replaces an old offline app with nothing: clear its files, unregister, reload open pages. */
export const STEP_ASIDE = `self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const key of await caches.keys()) await caches.delete(key)
  await self.registration.unregister()
  for (const page of await self.clients.matchAll({ type: 'window' })) page.navigate(page.url)
})()))
`

export function createView({ store, lines, weather, dataDir, distDir = 'dist', logosDir }: ViewOptions) {
  const app = new Hono()

  app.use('*', async (c, next) => {
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return c.json({ error: 'This is a view-only copy of the trip.' }, 405, { 'X-Tandem-View': '1' })
    await next()
    c.header('X-Tandem-View', '1')
    c.header('X-Robots-Tag', NOINDEX)
    if (!c.res.headers.get('Cache-Control')) c.header('Cache-Control', 'no-store')
    return
  })

  const api = new Hono()
  api.get('/health', (c) => c.json({ ok: true, view: true }))
  api.get('/trips', (c) => c.json(store.listTrips()))
  api.get('/trips/:id', (c) => {
    const id = c.req.param('id')
    const version = store.version(id)
    if (version === null) return c.json({ error: 'not found' }, 404)
    const etag = `"view-${version}"`
    c.header('ETag', etag)
    if (c.req.header('If-None-Match') === etag) return c.body(null, 304)
    const doc = store.getDoc(id, new Date().toISOString())
    if (!doc) return c.json({ error: 'not found' }, 404)
    // Discount and membership codes live with the people, not the trip, so they are masked too.
    const codes = store.people().flatMap((p) => p.codes.map((x) => x.code))
    return c.json(redactDoc(doc, codes))
  })
  api.get('/trips/:id/lines', (c) => {
    const file = lines?.read(c.req.param('id'))
    if (!file) return c.json({ error: 'not found' }, 404)
    c.header('ETag', file.etag)
    if (c.req.header('If-None-Match') === file.etag) return c.body(null, 304)
    return c.body(file.body, 200, { 'content-type': 'application/json' })
  })
  api.get('/trips/:id/weather', (c) => {
    const w = weather?.read(c.req.param('id'))
    return w ? c.json(w) : c.json({ error: 'not yet' }, 404)
  })
  // Only logos already saved: a viewer can't make the server fetch anything.
  api.get('/logo/:host', (c) => {
    const host = c.req.param('host').toLowerCase()
    const file = logosDir && /^[a-z0-9.-]{3,100}$/.test(host) ? path.join(logosDir, `${host}.png`) : ''
    if (!file || !fs.existsSync(file)) return c.json({ error: 'no logo' }, 404)
    return c.body(fs.readFileSync(file), 200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=2592000' })
  })
  api.all('*', (c) => c.json({ error: 'Not part of the view-only trip.' }, 404))
  app.route('/view/api', api)
  app.route('/api', api)

  // The app's own files hold no trip data, so they can be cached anywhere.
  const data = path.relative(process.cwd(), dataDir)
  // These paths are shared with the travellers' own app, so they get the same long caching.
  for (const prefix of ['/assets/*', '/photos/*']) {
    app.use(prefix, async (c, next) => {
      await next()
      if (c.res.ok) c.header('Cache-Control', 'public, max-age=31536000, immutable')
    })
  }
  for (const prefix of ['/map/*', '/maps/*']) {
    app.use(prefix, async (c, next) => {
      await next()
      if (c.res.ok || c.res.status === 206) c.header('Cache-Control', 'public, max-age=86400')
    })
  }
  app.use('/assets/*', serveStatic({ root: distDir }))
  // Files from earlier builds, for pages still open on them (kept by scripts/deploy.sh).
  // The folder has to exist before serveStatic looks, or it prints an error on startup.
  const oldBuilds = path.join(data, 'old-builds')
  fs.mkdirSync(oldBuilds, { recursive: true })
  app.use('/assets/*', serveStatic({ root: oldBuilds }))
  app.use('/map/*', serveStatic({ root: distDir }))
  app.use('/maps/*', serveStatic({ root: data }))
  app.get('/photos/*', async (c, next) => (PUBLIC_PHOTOS.test(c.req.path) ? next() : c.json({ error: 'not found' }, 404)))
  app.use('/photos/*', serveStatic({ root: data }))
  for (const file of ['favicon.ico', 'favicon-32.png', 'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png']) {
    app.get(`/${file}`, serveStatic({ path: path.join(distDir, file) }))
  }
  // A phone with the app installed updates it while signed out too: the gate sends it the app's
  // own /sw.js, which loads push-sw.js and saves the manifest. Here they were missing, so every
  // update failed and the phone kept its old copy (Parth, 17 Dec 2026). version.json is saved the
  // same way, and tells an open page that a newer version is out. None of them hold trip data.
  for (const file of ['push-sw.js', 'manifest.webmanifest', 'version.json']) {
    app.get(`/${file}`, serveStatic({ path: path.join(distDir, file) }))
  }

  // A phone that once had the full app installed keeps its offline copy, and the browser keeps
  // asking for /sw.js to update it. A 404 here left that old copy in charge forever (Parth, 17 Dec
  // 2026: his phone kept the old site after a deploy). So the view-only copy answers with a worker
  // that clears the old offline files, removes itself and reloads open pages onto the live site.
  // Saved edits in the app's database are left alone; signing in installs the full app again.
  app.get('/sw.js', (c) => c.body(STEP_ASIDE, 200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' }))

  // The page itself: the normal app, marked so it opens view-only.
  const page = (c: Context) => {
    const html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8')
      .replace('<head>', `<head><meta name="robots" content="${NOINDEX}"><meta name="tandem-view" content="1">`)
      .replace(/<link rel="manifest"[^>]*>/, '')
    return c.html(html)
  }
  // The app moves between screens with #hash, so the main address only needs / itself.
  app.get('/', page)
  app.get('/index.html', page)
  app.get('/view', page)
  app.get('/view/*', page)
  app.all('*', (c) => c.json({ error: 'not found' }, 404))
  return app
}
