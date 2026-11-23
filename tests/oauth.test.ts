import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OAuth } from '../server/oauth'
import { DatabaseSync } from '../server/sqlite'

const ISSUER = 'https://tandem.test'
const PASS = 'correct horse battery staple'
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback'
const VERIFIER = 'v'.repeat(64)
const CHALLENGE = crypto.createHash('sha256').update(VERIFIER).digest('base64url')

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('base64url')
const form = (body: Record<string, string>) => ({
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(body).toString(),
})
const json = (body: unknown) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: typeof body === 'string' ? body : JSON.stringify(body),
})

let dir: string | null = null

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2027-01-05T10:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
  if (dir) { fs.rmSync(dir, { recursive: true, force: true }); dir = null }
})

async function registerClient(oauth: OAuth, uris: unknown = [CALLBACK], clientName?: unknown) {
  const payload: Record<string, unknown> = { redirect_uris: uris }
  if (clientName !== undefined) payload.client_name = clientName
  const res = await oauth.routes.request('/oauth/register', json(payload))
  return { res, body: (await res.json()) as { client_id?: string; client_name?: string; error?: string } }
}

const postAuthorize = (oauth: OAuth, clientId: string, redirect = CALLBACK, passphrase = PASS, state = 'st-1') =>
  oauth.routes.request('/oauth/authorize', form({
    client_id: clientId, redirect_uri: redirect, response_type: 'code',
    code_challenge: CHALLENGE, code_challenge_method: 'S256', state, passphrase, resource: `${ISSUER}/mcp`,
  }))

async function authorizeCode(oauth: OAuth, clientId: string, redirect = CALLBACK) {
  const res = await postAuthorize(oauth, clientId, redirect)
  return { res, code: new URL(res.headers.get('location')!).searchParams.get('code')! }
}

async function issuePair(oauth: OAuth, clientId: string, redirect = CALLBACK) {
  const { code } = await authorizeCode(oauth, clientId, redirect)
  const res = await oauth.routes.request('/oauth/token', form({
    grant_type: 'authorization_code', client_id: clientId, code, redirect_uri: redirect, code_verifier: VERIFIER,
  }))
  return (await res.json()) as { access_token: string; refresh_token: string }
}

describe('OAuth storage, migration, and bearer check', () => {
  it('migrates legacy token tables without losing clients or refresh tokens, and persists across restarts', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tandem-oauth-'))
    const file = path.join(dir, 'connector.sqlite')
    const now = Math.floor(Date.now() / 1000)

    // Pre-migration connector database lacking parent, used, and rotated columns.
    const legacy = new DatabaseSync(file)
    legacy.exec(`
      CREATE TABLE clients (id TEXT PRIMARY KEY, name TEXT NOT NULL, redirects TEXT NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE codes (hash TEXT PRIMARY KEY, client TEXT NOT NULL, redirect TEXT NOT NULL, challenge TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE TABLE tokens (hash TEXT PRIMARY KEY, kind TEXT NOT NULL, client TEXT NOT NULL, expires INTEGER NOT NULL);
    `)
    legacy.prepare('INSERT INTO clients VALUES (?, ?, ?, ?)').run('legacy-client', 'Claude', JSON.stringify([CALLBACK]), now)
    legacy.prepare('INSERT INTO tokens VALUES (?, ?, ?, ?)').run(sha256('legacy-refresh'), 'refresh', 'legacy-client', now + 86_400)
    legacy.prepare('INSERT INTO tokens VALUES (?, ?, ?, ?)').run(sha256('expired-old'), 'access', 'legacy-client', now - 10)
    legacy.close()

    const oauth = new OAuth(ISSUER, PASS, file)
    const renewed = await oauth.routes.request('/oauth/token', form({
      grant_type: 'refresh_token', client_id: 'legacy-client', refresh_token: 'legacy-refresh',
    }))
    expect(renewed.status).toBe(200)
    const pair = (await renewed.json()) as { access_token: string }

    const restarted = new OAuth(ISSUER, PASS, file)
    expect(restarted.check(`Bearer ${pair.access_token}`)).toBe(true)

    const inspect = new DatabaseSync(file)
    const cols = (inspect.prepare('PRAGMA table_info(tokens)').all() as { name: string }[]).map((c) => c.name)
    expect(cols).toEqual(expect.arrayContaining(['parent', 'used', 'rotated']))
    expect(inspect.prepare('SELECT 1 FROM tokens WHERE hash = ?').get(sha256('expired-old'))).toBeUndefined()
    expect((inspect.prepare('SELECT used FROM tokens WHERE hash = ?').get(sha256(pair.access_token)) as { used: number }).used).toBe(1)
    inspect.close()
  })

  it('rejects missing, non-Bearer, refresh, unknown, and expired access tokens', async () => {
    const oauth = new OAuth(ISSUER, PASS, ':memory:')
    const { body } = await registerClient(oauth)
    const pair = await issuePair(oauth, body.client_id!)

    expect(oauth.check(undefined)).toBe(false)
    expect(oauth.check('')).toBe(false)
    expect(oauth.check(`Basic ${pair.access_token}`)).toBe(false)
    expect(oauth.check('Bearer')).toBe(false)
    expect(oauth.check(`Bearer ${pair.refresh_token}`)).toBe(false)
    expect(oauth.check('Bearer unknown-token')).toBe(false)
    expect(oauth.check(`bearer ${pair.access_token}`)).toBe(true)

    vi.advanceTimersByTime(3600 * 1000)
    expect(oauth.check(`Bearer ${pair.access_token}`)).toBe(false)
  })
})

describe('/oauth/register validation and defaults', () => {
  it('rejects malformed bodies and invalid redirect lists, and defaults or truncates client_name', async () => {
    const oauth = new OAuth(ISSUER, PASS, ':memory:')

    expect((await oauth.routes.request('/oauth/register', json('{bad json'))).status).toBe(400)
    expect((await registerClient(oauth, CALLBACK)).res.status).toBe(400)
    expect((await registerClient(oauth, [])).res.status).toBe(400)
    expect((await registerClient(oauth, [123])).res.status).toBe(400)
    expect((await registerClient(oauth, [CALLBACK, 'https://evil.example/cb'])).res.status).toBe(400)

    const fallback = await registerClient(oauth, ['http://127.0.0.1:4123/cb'], 42)
    expect(fallback.res.status).toBe(201)
    expect(fallback.body.client_name).toBe('Claude')

    const long = await registerClient(oauth, [CALLBACK], 'x'.repeat(120))
    expect(long.res.status).toBe(201)
    expect(long.body.client_name).toHaveLength(80)
  })
})

describe('/oauth/authorize checks, headers, and lockout window', () => {
  it('validates client, PKCE, response_type, and resource, and sets security headers and local warnings', async () => {
    const oauth = new OAuth(ISSUER, PASS, ':memory:')
    const id = (await registerClient(oauth, ['http://127.0.0.1:4123/cb'])).body.client_id!
    const valid = {
      client_id: id, redirect_uri: 'http://127.0.0.1:4999/cb', response_type: 'code',
      code_challenge: CHALLENGE, code_challenge_method: 'S256', resource: `${ISSUER}/mcp`,
    }

    for (const bad of [
      { ...valid, client_id: 'missing' },
      { ...valid, redirect_uri: '' },
      { ...valid, response_type: 'token' },
      { ...valid, code_challenge: '' },
      { ...valid, code_challenge_method: 'plain' },
      { ...valid, resource: 'https://other.example/mcp' },
    ]) {
      expect((await oauth.routes.request(`/oauth/authorize?${new URLSearchParams(bad)}`)).status).toBe(400)
      expect((await oauth.routes.request('/oauth/authorize', form({ ...bad, passphrase: PASS }))).status).toBe(400)
    }

    const page = await oauth.routes.request(`/oauth/authorize?${new URLSearchParams(valid)}`)
    expect(page.status).toBe(200)
    expect(page.headers.get('cache-control')).toBe('private, no-store')
    expect(page.headers.get('x-frame-options')).toBe('DENY')
    expect(page.headers.get('content-security-policy')).toContain("form-action 'self' http://127.0.0.1:4999")
    expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    expect(await page.text()).toContain('This returns to a program on your own computer.')

    const hosted = (await registerClient(oauth, [CALLBACK])).body.client_id!
    const hostedPage = await oauth.routes.request(`/oauth/authorize?${new URLSearchParams({ ...valid, client_id: hosted, redirect_uri: CALLBACK })}`)
    expect(await hostedPage.text()).not.toContain('This returns to a program on your own computer.')

    const redirect = await oauth.routes.request('/oauth/authorize', form({ ...valid, state: 'keep-me', passphrase: PASS }))
    const loc = new URL(redirect.headers.get('location')!)
    expect(loc.searchParams.get('state')).toBe('keep-me')
    expect(loc.searchParams.get('iss')).toBe(ISSUER)
  })

  it('unlocks passphrase attempts once the 10-minute window has passed', async () => {
    const oauth = new OAuth(ISSUER, PASS, ':memory:')
    const id = (await registerClient(oauth)).body.client_id!

    for (let i = 0; i < 10; i++) expect((await postAuthorize(oauth, id, CALLBACK, 'wrong')).status).toBe(401)
    expect((await postAuthorize(oauth, id, CALLBACK, PASS)).status).toBe(429)

    vi.advanceTimersByTime(10 * 60_000 + 1)
    expect((await postAuthorize(oauth, id, CALLBACK, PASS)).status).toBe(302)
  })
})

describe('/oauth/token grant and expiry checks', () => {
  it('enforces grant types, code expiry, client/redirect bindings, verifier presence, and refresh limits', async () => {
    const oauth = new OAuth(ISSUER, PASS, ':memory:')
    const c1 = (await registerClient(oauth, ['http://localhost:1111/cb'])).body.client_id!
    const c2 = (await registerClient(oauth, ['http://localhost:2222/cb'])).body.client_id!
    const tokenReq = (body: Record<string, string>) => oauth.routes.request('/oauth/token', form(body))

    const unsupported = await tokenReq({ grant_type: 'client_credentials' })
    expect(unsupported.status).toBe(400)
    expect(await unsupported.json()).toEqual({ error: 'unsupported_grant_type' })

    const a1 = await authorizeCode(oauth, c1, 'http://localhost:1111/cb')
    expect((await tokenReq({ grant_type: 'authorization_code', client_id: c2, code: a1.code, redirect_uri: 'http://localhost:1111/cb', code_verifier: VERIFIER })).status).toBe(400)
    expect((await tokenReq({ grant_type: 'authorization_code', client_id: c1, code: a1.code, redirect_uri: 'http://localhost:1111/cb', code_verifier: VERIFIER })).status).toBe(400)

    const a2 = await authorizeCode(oauth, c1, 'http://localhost:1111/cb')
    expect((await tokenReq({ grant_type: 'authorization_code', client_id: c1, code: a2.code, redirect_uri: 'http://localhost:9999/cb', code_verifier: VERIFIER })).status).toBe(400)
    const a3 = await authorizeCode(oauth, c1, 'http://localhost:1111/cb')
    expect((await tokenReq({ grant_type: 'authorization_code', client_id: c1, code: a3.code, redirect_uri: 'http://localhost:1111/cb' })).status).toBe(400)

    const a4 = await authorizeCode(oauth, c1, 'http://localhost:1111/cb')
    vi.advanceTimersByTime(301 * 1000)
    expect((await tokenReq({ grant_type: 'authorization_code', client_id: c1, code: a4.code, redirect_uri: 'http://localhost:1111/cb', code_verifier: VERIFIER })).status).toBe(400)

    const p1 = await issuePair(oauth, c1, 'http://localhost:1111/cb')
    expect((await tokenReq({ grant_type: 'refresh_token', client_id: c2, refresh_token: p1.refresh_token })).status).toBe(400)
    expect((await tokenReq({ grant_type: 'refresh_token', client_id: c1, refresh_token: p1.refresh_token })).status).toBe(200)
    vi.advanceTimersByTime(7 * 86_400 * 1000 + 1000)
    expect((await tokenReq({ grant_type: 'refresh_token', client_id: c1, refresh_token: p1.refresh_token })).status).toBe(400)

    const p2 = await issuePair(oauth, c1, 'http://localhost:1111/cb')
    vi.advanceTimersByTime(60 * 86_400 * 1000 + 1000)
    expect((await tokenReq({ grant_type: 'refresh_token', client_id: c1, refresh_token: p2.refresh_token })).status).toBe(400)
  })
})
