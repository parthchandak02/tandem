// OAuth 2.1 sign-in for the Claude connector, with one passphrase instead of user accounts.
// Follows Claude's connector rules: discovery metadata, dynamic client registration, S256 PKCE,
// refresh token rotation. Only hashes of codes and tokens are stored.
// A rotated refresh token may be sent again while nothing issued from it has been used: that means
// Claude never got the reply (a timeout or an outage), so it gets a fresh pair instead of having to
// sign in again. Once the new tokens are used, the old one is refused.
import crypto from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { Hono, type Context } from 'hono'

const ACCESS_SECONDS = 3600
const REFRESH_SECONDS = 60 * 86_400
const CODE_SECONDS = 300
const RETRY_SECONDS = 7 * 86_400
const MAX_GUESSES = 10
const GUESS_WINDOW_MS = 10 * 60_000
const HOSTED_CALLBACK = 'https://claude.ai/api/mcp/auth_callback'
const SCOPE = 'tandem'

const hash = (s: string) => crypto.createHash('sha256').update(s).digest('base64url')
const token = () => crypto.randomBytes(32).toString('base64url')
const seconds = () => Math.floor(Date.now() / 1000)
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

function same(a: string, b: string) {
  const x = crypto.createHash('sha256').update(a).digest()
  const y = crypto.createHash('sha256').update(b).digest()
  return crypto.timingSafeEqual(x, y)
}

const loopback = (uri: string) => {
  try {
    const u = new URL(uri)
    return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1') ? u : null
  } catch {
    return null
  }
}

/** Claude's hosted callback, or a local Claude Code one. Nothing else may receive a code. */
const allowedRedirect = (uri: string) => uri === HOSTED_CALLBACK || !!loopback(uri)

/** Claude Code picks a new port each session, so ports are ignored for local addresses. */
function redirectMatches(registered: string[], uri: string) {
  const asked = loopback(uri)
  return registered.some((r) => {
    if (r === uri) return true
    const known = loopback(r)
    return !!known && !!asked && known.hostname === asked.hostname && known.pathname === asked.pathname
  })
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS clients (id TEXT PRIMARY KEY, name TEXT NOT NULL, redirects TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS codes (hash TEXT PRIMARY KEY, client TEXT NOT NULL, redirect TEXT NOT NULL, challenge TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tokens (hash TEXT PRIMARY KEY, kind TEXT NOT NULL, client TEXT NOT NULL, expires INTEGER NOT NULL);
`
/** Added later: which refresh token a pair came from, whether an access token was used, when a refresh token was rotated. */
const TOKEN_COLUMNS = { parent: 'TEXT', used: 'INTEGER NOT NULL DEFAULT 0', rotated: 'INTEGER' }

export class OAuth {
  private db: DatabaseSync
  private guesses: number[] = []
  readonly resource: string
  readonly metadataUrl: string
  readonly routes = new Hono()

  constructor(private issuer: string, private passphrase: string, file: string) {
    this.db = new DatabaseSync(file)
    this.db.exec(SCHEMA)
    const have = new Set((this.db.prepare('PRAGMA table_info(tokens)').all() as { name: string }[]).map((c) => c.name))
    for (const [name, type] of Object.entries(TOKEN_COLUMNS)) if (!have.has(name)) this.db.exec(`ALTER TABLE tokens ADD COLUMN ${name} ${type}`)
    this.resource = `${issuer}/mcp`
    this.metadataUrl = `${issuer}/.well-known/oauth-protected-resource`
    this.mount()
  }

  /** True when a request carries a live access token. */
  check(header: string | undefined): boolean {
    const m = header?.match(/^Bearer\s+(\S+)$/i)
    if (!m) return false
    const key = hash(m[1])
    const row = this.db.prepare("SELECT expires, used FROM tokens WHERE hash = ? AND kind = 'access'").get(key) as { expires: number; used: number } | undefined
    if (!row || row.expires <= seconds()) return false
    if (!row.used) this.db.prepare('UPDATE tokens SET used = 1 WHERE hash = ?').run(key)
    return true
  }

  private issue(client: string, parent: string | null = null) {
    const access = token()
    const refresh = token()
    const put = this.db.prepare('INSERT INTO tokens (hash, kind, client, expires, parent) VALUES (?, ?, ?, ?, ?)')
    put.run(hash(access), 'access', client, seconds() + ACCESS_SECONDS, parent)
    put.run(hash(refresh), 'refresh', client, seconds() + REFRESH_SECONDS, parent)
    this.db.prepare('DELETE FROM tokens WHERE expires < ?').run(seconds())
    return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_SECONDS, refresh_token: refresh, scope: SCOPE }
  }

  private limited() {
    const now = Date.now()
    this.guesses = this.guesses.filter((t) => now - t < GUESS_WINDOW_MS)
    return this.guesses.length >= MAX_GUESSES
  }

  private client(id: string) {
    const row = this.db.prepare('SELECT name, redirects FROM clients WHERE id = ?').get(id) as { name: string; redirects: string } | undefined
    return row ? { name: row.name, redirects: JSON.parse(row.redirects) as string[] } : null
  }

  private mount() {
    const app = this.routes
    app.use('*', async (c, next) => {
      await next()
      c.header('Cache-Control', 'private, no-store')
    })

    const resource = (c: Context) =>
      c.json({ resource: this.resource, authorization_servers: [this.issuer], scopes_supported: [SCOPE, 'offline_access'], bearer_methods_supported: ['header'] })
    app.get('/.well-known/oauth-protected-resource', resource)
    app.get('/.well-known/oauth-protected-resource/mcp', resource)
    app.get('/.well-known/oauth-authorization-server', (c) =>
      c.json({
        issuer: this.issuer,
        authorization_endpoint: `${this.issuer}/oauth/authorize`,
        token_endpoint: `${this.issuer}/oauth/token`,
        registration_endpoint: `${this.issuer}/oauth/register`,
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['none'],
        scopes_supported: [SCOPE, 'offline_access'],
      }),
    )

    app.post('/oauth/register', async (c) => {
      const body = (await c.req.json().catch(() => null)) as { redirect_uris?: unknown; client_name?: unknown } | null
      const uris = Array.isArray(body?.redirect_uris) ? body.redirect_uris.filter((u): u is string => typeof u === 'string') : []
      if (!uris.length || !uris.every(allowedRedirect)) return c.json({ error: 'invalid_redirect_uri' }, 400)
      const id = token()
      const name = typeof body?.client_name === 'string' ? body.client_name.slice(0, 80) : 'Claude'
      this.db.prepare('INSERT INTO clients (id, name, redirects, created) VALUES (?, ?, ?, ?)').run(id, name, JSON.stringify(uris), seconds())
      return c.json({ client_id: id, client_name: name, redirect_uris: uris, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }, 201)
    })

    type Ask = Record<string, string | undefined>
    const validate = (q: Ask) => {
      const client = q.client_id ? this.client(q.client_id) : null
      if (!client || !q.redirect_uri || !redirectMatches(client.redirects, q.redirect_uri)) return 'Unknown app or return address.'
      if (q.response_type !== 'code' || !q.code_challenge || q.code_challenge_method !== 'S256') return 'This request is missing its security check.'
      if (q.resource && q.resource !== this.resource) return 'This request is for a different server.'
      return null
    }
    const page = (c: Context, q: Ask, error = '', status: 200 | 401 | 429 = 200) => {
      const host = new URL(q.redirect_uri!).hostname
      const fields = ['client_id', 'redirect_uri', 'state', 'code_challenge', 'code_challenge_method', 'response_type', 'resource']
        .map((k) => (q[k] ? `<input type="hidden" name="${k}" value="${esc(q[k]!)}">` : ''))
        .join('')
      const local = host !== 'claude.ai' ? '<p class=w>This returns to a program on your own computer. Only continue if you started it.</p>' : ''
      const csp = `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${new URL(q.redirect_uri!).origin}; frame-ancestors 'none'; base-uri 'none'`
      return c.html(`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><meta name=robots content=noindex><title>Connect Tandem</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#efe6d2;color:#23301f;font:17px/1.45 Georgia,serif}form{display:grid;gap:12px;width:min(340px,86vw)}h1{margin:0;font-size:26px}p{margin:0}.w{color:#b5451b}input[type=password],button{font:inherit;padding:13px 14px;border-radius:6px;border:1.5px solid #5d6650;background:#fbf5e6;color:inherit}button{background:#2f5d3a;color:#fbf5e6;border:0;font-weight:700}@media(prefers-color-scheme:dark){body{background:#1f1810;color:#f3e7cd}input[type=password]{background:#2c2317;border-color:#4d3e2a}button{background:#e6b566;color:#241a0e}.w{color:#e8804a}}</style>
<form method=post action=/oauth/authorize><h1>Connect Tandem</h1><p>${esc(this.client(q.client_id!)!.name)}, returning to <b>${esc(host)}</b>, wants to read and change your trips.</p>${local}${fields}<input type=password name=passphrase autocomplete=off placeholder=Passphrase aria-label=Passphrase autofocus required><button>Allow</button>${error ? `<p class=w>${esc(error)}</p>` : ''}</form>`, status, { 'Content-Security-Policy': csp, 'X-Frame-Options': 'DENY' })
    }

    app.get('/oauth/authorize', (c) => {
      const q = c.req.query()
      const bad = validate(q)
      return bad ? c.text(bad, 400) : page(c, q)
    })

    app.post('/oauth/authorize', async (c) => {
      const q = Object.fromEntries(Object.entries(await c.req.parseBody()).map(([k, v]) => [k, String(v)]))
      const bad = validate(q)
      if (bad) return c.text(bad, 400)
      if (this.limited()) return page(c, q, 'Too many tries. Wait 10 minutes.', 429)
      if (!same(q.passphrase ?? '', this.passphrase)) {
        this.guesses.push(Date.now())
        return page(c, q, 'Wrong passphrase.', 401)
      }
      const code = token()
      this.db.prepare('INSERT INTO codes (hash, client, redirect, challenge, expires) VALUES (?, ?, ?, ?, ?)').run(hash(code), q.client_id, q.redirect_uri, q.code_challenge, seconds() + CODE_SECONDS)
      const back = new URL(q.redirect_uri)
      back.searchParams.set('code', code)
      if (q.state) back.searchParams.set('state', q.state)
      back.searchParams.set('iss', this.issuer)
      return c.redirect(back.toString(), 302)
    })

    app.post('/oauth/token', async (c) => {
      const form = Object.fromEntries(Object.entries(await c.req.parseBody()).map(([k, v]) => [k, String(v)]))
      const denied = () => c.json({ error: 'invalid_grant' }, 400)
      if (form.grant_type === 'authorization_code') {
        const key = hash(form.code ?? '')
        const row = this.db.prepare('SELECT client, redirect, challenge, expires FROM codes WHERE hash = ?').get(key) as { client: string; redirect: string; challenge: string; expires: number } | undefined
        this.db.prepare('DELETE FROM codes WHERE hash = ?').run(key) // A code works once, even if this attempt fails.
        if (!row || row.expires < seconds() || row.client !== form.client_id || row.redirect !== form.redirect_uri) return denied()
        if (!form.code_verifier || !same(hash(form.code_verifier), row.challenge)) return denied()
        return c.json(this.issue(row.client))
      }
      if (form.grant_type === 'refresh_token') {
        const key = hash(form.refresh_token ?? '')
        const row = this.db.prepare("SELECT client, expires, rotated FROM tokens WHERE hash = ? AND kind = 'refresh'").get(key) as { client: string; expires: number; rotated: number | null } | undefined
        const now = seconds()
        if (!row || row.expires < now || row.client !== form.client_id) return denied()
        if (row.rotated !== null) {
          // Sent again: allowed only if Claude never used what the first try handed out.
          const usedChild = this.db.prepare('SELECT 1 FROM tokens WHERE parent = ? AND (used = 1 OR rotated IS NOT NULL)').get(key)
          if (usedChild) {
            this.db.prepare('DELETE FROM tokens WHERE hash = ?').run(key)
            return denied()
          }
          this.db.prepare('DELETE FROM tokens WHERE parent = ?').run(key)
        } else {
          this.db.prepare('UPDATE tokens SET rotated = ?, expires = MIN(expires, ?) WHERE hash = ?').run(now, now + RETRY_SECONDS, key)
        }
        return c.json(this.issue(row.client, key))
      }
      return c.json({ error: 'unsupported_grant_type' }, 400)
    })
  }
}
