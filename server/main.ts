import fs from 'node:fs'
import path from 'node:path'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { createApi } from './app'
import { Store } from './store'

const dataDir = process.env.TANDEM_DATA_DIR ?? 'data'
const port = Number(process.env.PORT ?? 8793)
fs.mkdirSync(dataDir, { recursive: true })

const app = new Hono()
app.route('/api', createApi(new Store(path.join(dataDir, 'tandem.sqlite'))))
// Everything is private: the password gate sits behind Cloudflare, so anything the edge may
// cache would be served to people without the password. The phone keeps its own offline copy.
app.use('*', async (c, next) => {
  await next()
  c.header('Cache-Control', c.req.path.startsWith('/photos/') ? 'private, max-age=31536000, immutable' : 'private, no-store')
})
app.use('/photos/*', serveStatic({ root: path.relative(process.cwd(), dataDir) }))
app.use('/*', serveStatic({ root: 'dist' }))
app.get('/*', serveStatic({ path: 'dist/index.html' }))

serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, () => console.log(`tandem on 127.0.0.1:${port}`))
