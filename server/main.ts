import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { createApi, type Services } from './app'
import { createConnector } from './connector'
import { createView } from './view'
import { LineBuilder } from './lines'
import { Store } from './store'
import { PushService } from './push'
import { WeatherService } from './weather'
import { GooglePhotos } from './photos'

export function createApp(store: Store, dataDir: string, distDir = 'dist', lines?: LineBuilder, services: Services = {}) {
  const app = new Hono()
  app.route('/api', createApi(store, lines, { filesDir: path.join(dataDir, 'files'), logosDir: path.join(dataDir, 'photos', 'logos'), readinessFile: path.join(dataDir, 'readiness.json'), ...services }))
  // Everything is private: the password gate sits behind Cloudflare, so anything the edge may
  // cache would be served to people without the password. The phone keeps its own offline copy.
  app.use('*', async (c, next) => {
    await next()
    // A route may ask for a short private cache, like site logos; never a public one.
    if (c.res.headers.get('Cache-Control')?.startsWith('private, max-age')) return
    // Built files in /assets have their content's hash in the name, so the phone may keep them.
    c.header('Cache-Control', c.res.ok && /^\/(photos|files|assets)\//.test(c.req.path) ? 'private, max-age=31536000, immutable' : 'private, no-store')
  })
  const data = path.relative(process.cwd(), dataDir)
  for (const prefix of ['/photos/*', '/maps/*', '/files/*']) {
    app.use(prefix, serveStatic({ root: data }))
    app.all(prefix, (c) => c.json({ error: 'not found' }, 404))
  }
  app.use('/*', serveStatic({ root: distDir }))
  // Files from earlier builds, for pages still open on them (kept by scripts/deploy.sh).
  // The folder has to exist before serveStatic looks, or it prints an error on startup.
  const oldBuilds = path.relative(process.cwd(), path.join(dataDir, 'old-builds'))
  fs.mkdirSync(oldBuilds, { recursive: true })
  app.use('/assets/*', serveStatic({ root: oldBuilds }))
  app.get('/*', serveStatic({ path: path.join(distDir, 'index.html') }))
  return app
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  try {
    process.loadEnvFile('.env')
  } catch {
    // No .env file: the Claude connector simply stays off.
  }

  const dataDir = process.env.TANDEM_DATA_DIR ?? 'data'
  const port = Number(process.env.PORT ?? 8793)
  fs.mkdirSync(dataDir, { recursive: true })
  // The address people open, from .env. Push and the Claude connector name it.
  const publicUrl = process.env.TANDEM_PUBLIC_URL ?? `http://localhost:${port}`

  const store = new Store(path.join(dataDir, 'tandem.sqlite'))
  const lines = new LineBuilder(store, path.join(dataDir, 'lines'))
  const weather = new WeatherService(store)
  const vapid = process.env.TANDEM_VAPID_PUBLIC && process.env.TANDEM_VAPID_PRIVATE
    ? { publicKey: process.env.TANDEM_VAPID_PUBLIC, privateKey: process.env.TANDEM_VAPID_PRIVATE, subject: publicUrl }
    : null
  const push = new PushService(store, weather, vapid)
  const google = new GooglePhotos(store, process.env.TANDEM_GOOGLE_PLACES_KEY)
  const app = createApp(store, dataDir, 'dist', lines, { weather, push, vapidPublic: vapid?.publicKey, google })

  serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, () => console.log(`tandem on 127.0.0.1:${port}`))
  for (const t of store.listTrips()) lines.schedule(t.id)
  // Background jobs stay off in tests and throwaway servers, so they never send real notifications.
  if (process.env.TANDEM_JOBS !== 'off') {
    weather.start()
    push.start()
  }

  // The view-only copy at /view has its own port too, so the tunnel can send it past the password
  // while the app and its API stay behind it. VIEW_PORT=off turns it off.
  if (process.env.VIEW_PORT !== 'off') {
    const view = createView({ store, lines, weather, dataDir, logosDir: path.join(dataDir, 'photos', 'logos') })
    const viewPort = Number(process.env.VIEW_PORT ?? 8799)
    serve({ fetch: view.fetch, port: viewPort, hostname: '127.0.0.1' }, () => console.log(`view-only on 127.0.0.1:${viewPort}`))
  }

  // The Claude connector listens on its own port with its own sign-in, and the tunnel sends it only
  // these paths. The app and its data stay behind the site password.
  const passphrase = process.env.TANDEM_CONNECTOR_PASSPHRASE
  if (passphrase) {
    if (!process.env.TANDEM_PUBLIC_URL) console.warn('TANDEM_PUBLIC_URL is not set, so the Claude connector names http://localhost')
    const issuer = publicUrl
    const connector = createConnector({ store, lines, weather, push, dataDir, passphrase, issuer, authFile: path.join(dataDir, 'connector.sqlite') })
    const connectorPort = Number(process.env.CONNECTOR_PORT ?? 8795)
    serve({ fetch: connector.fetch, port: connectorPort, hostname: '127.0.0.1' }, () => console.log(`connector on 127.0.0.1:${connectorPort}`))
  }
}
