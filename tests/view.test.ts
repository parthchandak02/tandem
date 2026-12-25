// The view-only server at /view has no password. These tests lock the boundary the browser
// tests also hit: reads only, private routes closed, and secrets stripped before they leave.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sampleRaw } from '../sample/sample-trip'
import type { LineBuilder } from '../server/lines'
import { Store } from '../server/store'
import { createView } from '../server/view'
import type { WeatherService } from '../server/weather'
import { buildDoc } from '../shared/doc'
import { blankPerson } from '../shared/people'
import { MASK } from '../shared/redact'
import { setCell } from './helpers'

const CODE = 'AVIS99'
const CONFIRMATION = 'TEA9921'
const PHONE = '+81 75 555 0101'

let root: string
let store: Store
let app: ReturnType<typeof createView>

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'tandem-view-'))
  const dataDir = path.join(root, 'data')
  const distDir = path.join(root, 'dist')
  const logosDir = path.join(root, 'logos')
  fs.mkdirSync(path.join(dataDir, 'photos', 'sample'), { recursive: true })
  fs.mkdirSync(path.join(dataDir, 'photos', 'looks'), { recursive: true })
  fs.mkdirSync(path.join(distDir, 'assets'), { recursive: true })
  fs.mkdirSync(logosDir, { recursive: true })
  fs.writeFileSync(path.join(dataDir, 'photos', 'sample', 'day.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]))
  fs.writeFileSync(path.join(dataDir, 'photos', 'looks', 'secret.png'), 'PRIVATE-PHOTO')
  fs.writeFileSync(path.join(distDir, 'assets', 'app.js'), 'console.log("app")')
  fs.writeFileSync(path.join(distDir, 'push-sw.js'), 'self.addEventListener("push", () => {})')
  fs.writeFileSync(path.join(distDir, 'manifest.webmanifest'), '{"name":"Tandem"}')
  fs.writeFileSync(path.join(distDir, 'version.json'), '{"built":"2026-12-25 05:12"}')
  fs.writeFileSync(
    path.join(distDir, 'index.html'),
    '<!doctype html><head><link rel="manifest" href="/manifest.webmanifest"><title>Tandem</title></head><body>app</body>',
  )
  fs.writeFileSync(path.join(logosDir, 'maps.google.com.png'), 'PNGLOGO')

  const raw = sampleRaw()
  setCell(raw, 'Bookings', 'bk-0002', 'Confirmation', CONFIRMATION)
  setCell(raw, 'Bookings', 'bk-0002', 'Link', `https://www.example.com/book?code=${CODE}`)
  setCell(raw, 'Itinerary', 'it-0005', 'Notes', `Use code ${CODE}. Booking ref ${CONFIRMATION}. Call ${PHONE}.`)
  setCell(raw, 'Flights', 'fl-0001', 'Seat', '42K')
  setCell(raw, 'Stays', 'st-0001', 'Address', '1 Secret Lane, Kyoto')
  setCell(raw, 'Stays', 'st-0001', 'Place ID', 'pl-gion')
  setCell(raw, 'Documents', 'dc-0001', 'File', '/files/sample/secret.pdf')
  setCell(raw, 'Documents', 'dc-0001', 'File name', 'passport.pdf')
  setCell(raw, 'Documents', 'dc-0001', 'Notes', 'Passport scan')

  store = new Store(':memory:')
  const built = buildDoc('sample', '', raw, '2027-01-05T10:00:00Z')
  store.putTrip('sample', built.settings, built.tabs, '2027-01-05T10:00:00Z')
  store.putPerson({ ...blankPerson('Alex'), codes: [{ id: 'code-0', label: 'Avis', code: CODE, notes: '' }] }, '2027-01-05T10:00:00Z')

  const lines = {
    read: (id: string) => (id === 'sample' ? { etag: '"road-1"', body: '{"kyoto":{"minutes":20}}' } : null),
  } as unknown as LineBuilder
  const weather = {
    read: (id: string) => (id === 'sample' ? { fetchedAt: '2027-04-01T00:00:00Z', days: [] } : null),
  } as unknown as WeatherService
  app = createView({ store, lines, weather, dataDir, distDir, logosDir })
})

afterEach(() => {
  vi.restoreAllMocks()
  store?.close()
  if (root) fs.rmSync(root, { recursive: true, force: true })
})

const text = async (res: Response) => res.text()

describe('view-only server', () => {
  it('answers reads and refuses every other method', async () => {
    expect((await app.request('/view/api/health')).status).toBe(200)
    expect(await (await app.request('/view/api/health')).json()).toEqual({ ok: true, view: true })
    expect((await app.request('/view/api/trips/sample', { method: 'HEAD' })).status).toBe(200)
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      const res = await app.request('/view/api/trips/sample/changes', {
        method,
        headers: { 'content-type': 'application/json' },
        body: method === 'OPTIONS' ? undefined : JSON.stringify({ who: 'Alex', changes: [{ op: 'set' }] }),
      })
      expect(res.status, method).toBe(405)
      expect(await res.json()).toEqual({ error: 'This is a view-only copy of the trip.' })
    }
    const row = store.getDoc('sample', 'x')!.tabs.Bookings.find((r) => r.ID === 'bk-0002')!
    expect(row.Confirmation).toBe(CONFIRMATION)
  })

  it('sends the trip with private details already removed, including membership codes', async () => {
    const res = await app.request('/view/api/trips/sample')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('x-robots-tag')).toContain('noindex')
    expect(res.headers.get('etag')).toBe('"view-1"')
    const body = await text(res)
    expect(body).not.toContain(CONFIRMATION)
    expect(body).not.toContain(CODE)
    expect(body).not.toContain('42K')
    expect(body).not.toContain('555 0101')
    expect(body).not.toContain('Secret Lane')
    expect(body).not.toContain('passport.pdf')
    expect(body).not.toContain('/files/')
    expect(body).not.toContain('planned food')
    const doc = JSON.parse(body) as { tabs: { Expenses: unknown[]; Itinerary: { Notes: string }[]; Places: { ID: string; Lat: string }[]; Documents: { Title: string; Link: string; File: string }[]; Bookings: { Link: string; Confirmation: string }[] } }
    expect(doc.tabs.Expenses).toEqual([])
    expect(doc.tabs.Bookings.find((b) => b.Confirmation === MASK)).toBeTruthy()
    expect(doc.tabs.Bookings.every((b) => b.Link === '')).toBe(true)
    expect(doc.tabs.Itinerary.find((r) => r.Notes.includes(MASK))!.Notes).toContain(`Use code ${MASK}`)
    expect(doc.tabs.Documents).toEqual([])
    const gion = doc.tabs.Places.find((p) => p.ID === 'pl-gion')!
    const fushimi = doc.tabs.Places.find((p) => p.ID === 'pl-fushimi')!
    expect(gion.Lat).toBe('35.00')
    expect(fushimi.Lat).toBe('34.9671')

    const again = await app.request('/view/api/trips/sample', { headers: { 'If-None-Match': '"view-1"' } })
    expect(again.status).toBe(304)
    expect((await app.request('/view/api/trips/missing')).status).toBe(404)
    const listed = (await (await app.request('/view/api/trips')).json()) as { id: string }[]
    expect(listed.map((t) => t.id)).toEqual(['sample'])
  })

  it('answers the main address the same way, for the gate to send people without the password', async () => {
    const res = await app.request('/api/trips/sample')
    expect(res.status).toBe(200)
    expect(res.headers.get('x-tandem-view')).toBe('1')
    const body = await text(res)
    for (const secret of [CONFIRMATION, CODE, '42K', '555 0101', 'Secret Lane', 'passport.pdf', '/files/']) expect(body).not.toContain(secret)
    expect(JSON.parse(body).tabs.Expenses).toEqual([])
    expect((await (await app.request('/api/trips')).json()).map((t: { id: string }) => t.id)).toEqual(['sample'])
    const post = await app.request('/api/trips/sample/changes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ who: 'Alex', changes: [] }) })
    expect(post.status).toBe(405)
    expect(post.headers.get('x-tandem-view')).toBe('1')
    expect((await app.request('/api/people')).headers.get('x-tandem-view')).toBe('1')
    const page = await app.request('/')
    expect(page.status).toBe(200)
    const html = await page.text()
    expect(html).toContain('<meta name="tandem-view" content="1">')
    expect(html).toContain('noindex')
    expect(html).not.toContain('manifest')
  })

  it('does not serve people, readiness, uploads, link following, or the real API', async () => {
    for (const path of [
      '/view/api/people',
      '/view/api/readiness',
      '/view/api/trips/sample/changes',
      '/view/api/trips/sample/files',
      '/view/api/resolve-link?url=https://maps.google.com/',
      '/view/api/trips/sample/google-photos/st-0001',
      '/view/api/google-photo?name=places/x',
      '/view/api/push/key',
      '/api/people',
      '/api/readiness',
      '/api/trips/sample/files',
      '/api/push/key',
      '/files/sample/secret.pdf',
      '/oauth/token',
    ]) {
      const res = await app.request(path)
      expect(res.status, path).toBe(404)
    }
  })

  it('serves saved weather and road lines, and skips a line the client already has', async () => {
    expect(await (await app.request('/view/api/trips/sample/weather')).json()).toMatchObject({ fetchedAt: '2027-04-01T00:00:00Z' })
    expect((await app.request('/view/api/trips/other/weather')).status).toBe(404)
    const lines = await app.request('/view/api/trips/sample/lines')
    expect(lines.headers.get('etag')).toBe('"road-1"')
    expect(await lines.json()).toEqual({ kyoto: { minutes: 20 } })
    expect((await app.request('/view/api/trips/sample/lines', { headers: { 'If-None-Match': '"road-1"' } })).status).toBe(304)
    expect((await app.request('/view/api/trips/other/lines')).status).toBe(404)
  })

  it('serves a logo only when it is already saved, and never fetches one', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const logo = await app.request('/view/api/logo/maps.google.com')
    expect(logo.status).toBe(200)
    expect(logo.headers.get('content-type')).toContain('image/png')
    expect(logo.headers.get('cache-control')).toContain('public')
    expect(await logo.text()).toBe('PNGLOGO')
    expect((await app.request('/view/api/logo/evil.example')).status).toBe(404)
    expect((await app.request('/view/api/logo/a')).status).toBe(404)
    expect((await app.request('/view/api/logo/Bad_Host')).status).toBe(404)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('serves day photos and refuses uploads, screenshots, and paths that leave the folder', async () => {
    const day = await app.request('/photos/sample/day.jpg')
    expect(day.status).toBe(200)
    expect(day.headers.get('cache-control')).toContain('immutable')
    const looks = await app.request('/photos/looks/secret.png')
    expect(looks.status).toBe(404)
    expect(await looks.text()).not.toContain('PRIVATE-PHOTO')
    expect((await app.request('/photos/LOOKS/secret.png')).status).toBe(404)
    expect((await app.request('/photos/sample/note.txt')).status).toBe(404)
    expect((await app.request('/photos/sample/../../data/photos/looks/secret.png')).status).toBe(404)
  })

  it('starts quietly before any earlier build is kept', () => {
    const dataDir = path.join(root, 'quiet-data')
    const distDir = path.join(root, 'dist')
    const logosDir = path.join(root, 'logos')
    fs.mkdirSync(dataDir)
    const heard: string[] = []
    const error = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      heard.push(args.map(String).join(' '))
    })
    try {
      createView({ store, dataDir, distDir, logosDir })
    } finally {
      error.mockRestore()
    }
    expect(fs.existsSync(path.join(dataDir, 'old-builds'))).toBe(true)
    expect(heard.filter((line) => line.includes('serveStatic'))).toEqual([])
  })

  it('sends the app page with search engines turned away and no install manifest', async () => {
    for (const path of ['/view', '/view/Plan']) {
      const page = await app.request(path)
      expect(page.status, path).toBe(200)
      expect(page.headers.get('x-robots-tag')).toContain('noindex')
      const html = await page.text()
      expect(html).toContain('name="robots" content="noindex, nofollow, noarchive"')
      expect(html).not.toContain('manifest')
      expect(html).toContain('<title>Tandem</title>')
    }
    const asset = await app.request('/assets/app.js')
    expect(asset.status).toBe(200)
    expect(asset.headers.get('cache-control')).toContain('immutable')
    expect((await app.request('/view', { method: 'POST' })).status).toBe(405)
    expect((await app.request('/nope')).status).toBe(404)
  })

  it('answers an old offline app with a worker that clears it and steps aside', async () => {
    const res = await app.request('/sw.js')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('javascript')
    expect(res.headers.get('cache-control')).toBe('no-store')
    const js = await res.text()
    expect(js).toContain('skipWaiting')
    expect(js).toContain('caches.delete')
    expect(js).toContain('unregister')
    expect(() => new Function(js)).not.toThrow()
  })

  it('serves the files an installed app needs to update itself while signed out', async () => {
    for (const file of ['/push-sw.js', '/manifest.webmanifest', '/version.json']) expect((await app.request(file)).status, file).toBe(200)
  })
})
