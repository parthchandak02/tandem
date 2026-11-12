// The Claude connector: sign-in plus the MCP endpoint. Runs on its own port, so nothing else in
// the app can be reached this way, and it serves only the routes below.
import fs from 'node:fs'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { Hono } from 'hono'
import type { LineBuilder } from './lines'
import type { PushService } from './push'
import type { WeatherService } from './weather'
import { OAuth } from './oauth'
import type { Store } from './store'
import { createTools } from './tools'

export function createConnector({ store, lines, weather, push, dataDir, passphrase, issuer, authFile }: { store: Store; lines?: LineBuilder; weather?: WeatherService; push?: PushService; dataDir?: string; passphrase: string; issuer: string; authFile: string }) {
  const oauth = new OAuth(issuer, passphrase, authFile)
  const app = new Hono()
  app.route('/', oauth.routes)
  // Sits under /oauth because that is all the tunnel sends here. It is the same picture as the app icon.
  app.get('/oauth/icon.png', (c) => c.body(fs.readFileSync('public/icon-512.png'), 200, { 'Content-Type': 'image/png' }))

  app.all('/mcp', async (c) => {
    if (!oauth.check(c.req.header('authorization'))) {
      return c.json({ error: 'unauthorized' }, 401, { 'WWW-Authenticate': `Bearer resource_metadata="${oauth.metadataUrl}", scope="tandem offline_access"` })
    }
    // A fresh server per request: no session state to lose when the Mac restarts.
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
    await createTools(store, lines, issuer, { weather, push, dataDir }).connect(transport)
    return transport.handleRequest(c.req.raw)
  })

  return app
}
