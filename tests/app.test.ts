import dns from 'node:dns/promises'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApi, MAX_FILE_BYTES } from '../server/app'
import { createApp } from '../server/main'
import type { LineBuilder } from '../server/lines'
import type { GooglePhotos } from '../server/photos'
import type { PushService } from '../server/push'
import { Store } from '../server/store'
import type { WeatherService } from '../server/weather'
import type { Change } from '../shared/changes'
import type { TripWeather } from '../shared/weather'
import { doc } from './helpers'

const AT = '2027-01-05T10:00:00Z'

let dir: string
let store: Store

const jsonPost = (body: unknown) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

const jsonPut = (body: unknown) => ({
  method: 'PUT',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tandem-app-'))
  store = new Store(':memory:')
  const d = doc()
  store.putTrip('sample', d.settings, d.tabs, AT)
})

afterEach(() => {
  vi.restoreAllMocks()
  store.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('health, config, and trips listing', () => {
  it('returns ok from /health and reads TANDEM_LINZ_KEY in /map-config', async () => {
    const api = createApi(store)
    expect(await (await api.request('/health')).json()).toEqual({ ok: true })

    const prev = process.env.TANDEM_LINZ_KEY
    process.env.TANDEM_LINZ_KEY = 'linz-test-key'
    try {
      expect(await (await api.request('/map-config')).json()).toEqual({ linzKey: 'linz-test-key' })
    } finally {
      if (prev === undefined) delete process.env.TANDEM_LINZ_KEY
      else process.env.TANDEM_LINZ_KEY = prev
    }
  })

  it('lists trips sorted by start date', async () => {
    const second = doc()
    second.settings = { ...second.settings, name: 'Earlier trip', 'start date': '2026-11-01', 'end date': '2026-11-05' }
    store.putTrip('earlier', second.settings, second.tabs, AT)
    const api = createApi(store)
    const res = await api.request('/trips')
    expect(res.status).toBe(200)
    const list = (await res.json()) as { id: string; startDate: string }[]
    expect(list.map((t) => t.id)).toEqual(['earlier', 'sample'])
  })
})

describe('/resolve-link', () => {
  it('rejects missing, malformed, insecure, and non-map URLs', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const api = createApi(store)

    expect((await api.request('/resolve-link')).status).toBe(400)
    expect((await api.request('/resolve-link?url=not-a-url')).status).toBe(400)
    expect((await api.request(`/resolve-link?url=${encodeURIComponent('http://maps.google.com/?q=kyoto')}`)).status).toBe(400)
    expect((await api.request(`/resolve-link?url=${encodeURIComponent('https://evil.example/maps')}`)).status).toBe(400)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('returns direct map links without fetching', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const api = createApi(store)
    const direct = 'https://www.google.com/maps/place/Kyoto/@35.01,135.76,13z'
    const res = await api.request(`/resolve-link?url=${encodeURIComponent(direct)}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ url: direct })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('follows short map link redirects to an allowed map host and blocks unsafe redirect targets', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const api = createApi(store)

    fetchSpy
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: '/redir' } }))
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'https://www.google.com/maps/place/Gion' } }))
    const ok = await api.request(`/resolve-link?url=${encodeURIComponent('https://maps.app.goo.gl/abc')}`)
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({ url: 'https://www.google.com/maps/place/Gion' })

    fetchSpy.mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'https://evil.example/steal' } }))
    const blocked = await api.request(`/resolve-link?url=${encodeURIComponent('https://goo.gl/maps/bad')}`)
    expect(blocked.status).toBe(400)
    expect(await blocked.json()).toEqual({ error: 'not a map link' })
  })

  it('returns 502 and logs the URL and reason when a short link has no redirect location, errors, or exceeds 5 hops', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const api = createApi(store)
    try {
      fetchSpy.mockResolvedValueOnce(new Response('ok', { status: 200 }))
      const noLoc = await api.request(`/resolve-link?url=${encodeURIComponent('https://maps.app.goo.gl/noloc')}`)
      expect(noLoc.status).toBe(502)
      expect(await noLoc.json()).toEqual({ error: 'link did not lead anywhere' })
      expect(errSpy).toHaveBeenCalledWith('resolve-link', 'https://maps.app.goo.gl/noloc', 'HTTP 200 without location')

      errSpy.mockClear()
      fetchSpy.mockRejectedValueOnce(new Error('network down'))
      const errRes = await api.request(`/resolve-link?url=${encodeURIComponent('https://maps.app.goo.gl/err')}`)
      expect(errRes.status).toBe(502)
      expect(await errRes.json()).toEqual({ error: 'link did not lead anywhere' })
      expect(errSpy).toHaveBeenCalledWith('resolve-link', 'https://maps.app.goo.gl/err', 'network down')

      errSpy.mockClear()
      fetchSpy.mockResolvedValue(new Response(null, { status: 302, headers: { location: 'https://maps.app.goo.gl/loop' } }))
      const loop = await api.request(`/resolve-link?url=${encodeURIComponent('https://maps.app.goo.gl/loop')}`)
      expect(loop.status).toBe(502)
      expect(await loop.json()).toEqual({ error: 'too many hops' })
      expect(errSpy).toHaveBeenCalledWith('resolve-link', 'https://maps.app.goo.gl/loop', 'too many hops')
    } finally {
      errSpy.mockRestore()
    }
  })
})

describe('/people', () => {
  it('deduplicates travellers across trips and persists cleaned updates', async () => {
    const second = doc()
    second.settings = { ...second.settings, travellers: 'Sam, Jordan' }
    store.putTrip('second', second.settings, second.tabs, AT)
    const api = createApi(store)

    const initial = await api.request('/people')
    expect(initial.status).toBe(200)
    const people = (await initial.json()) as { name: string; rentalCar: string }[]
    expect(people.map((p) => p.name)).toEqual(['Alex', 'Sam', 'Jordan'])
    expect(people[0].rentalCar).toBe('Avis')

    const bad = await api.request('/people/Sam', { method: 'PUT', body: '{bad json' })
    expect(bad.status).toBe(400)

    const put = await api.request('/people/Sam', jsonPut({
      rentalCar: '  Hertz  ',
      codes: [
        { label: '  Hertz CDP ', code: ' 12345 ', notes: ' corporate ' },
        { label: 'Empty', code: '   ' },
      ],
    }))
    expect(put.status).toBe(200)
    const saved = (await put.json()) as { name: string; rentalCar: string; codes: { label: string; code: string; notes: string }[] }
    expect(saved.rentalCar).toBe('Hertz')
    expect(saved.codes).toEqual([{ id: 'code-0', label: 'Hertz CDP', code: '12345', notes: 'corporate' }])

    const after = (await (await api.request('/people')).json()) as { name: string; rentalCar: string }[]
    expect(after.find((p) => p.name === 'Sam')?.rentalCar).toBe('Hertz')
  })
})

describe('/trips/:id/changes triggers and limits', () => {
  const change = (over: Partial<Change> = {}): Change => ({
    op: 'set',
    id: 'c1',
    tripId: 'sample',
    tab: 'Itinerary',
    rowId: 'it-0005',
    column: 'Start',
    newValue: '14:00',
    oldValue: '13:00',
    at: AT,
    ...over,
  } as Change)

  it('schedules lines only for route-affecting tabs and notifies push service', async () => {
    const schedule = vi.fn()
    const onChanges = vi.fn(async () => {})
    const api = createApi(
      store,
      { schedule } as unknown as LineBuilder,
      { push: { onChanges } as unknown as PushService },
    )

    const nonRoute = await api.request('/trips/sample/changes', jsonPost({
      who: 'Alex',
      changes: [change({ id: 'c-exp', tab: 'Expenses', rowId: 'ex-0001', column: 'Amount', oldValue: '3000', newValue: '3500' })],
    }))
    expect(nonRoute.status).toBe(200)
    expect(schedule).not.toHaveBeenCalled()
    expect(onChanges).toHaveBeenCalledTimes(1)

    const route = await api.request('/trips/sample/changes', jsonPost({
      who: 'Alex',
      changes: [change({ id: 'c-it' })],
    }))
    expect(route.status).toBe(200)
    expect(schedule).toHaveBeenCalledWith('sample')
    expect(onChanges).toHaveBeenCalledTimes(2)
  })

  it('rejects batches over 500 changes and returns 404 for an unknown trip', async () => {
    const api = createApi(store)
    const tooMany = Array.from({ length: 501 }, (_, i) => change({ id: `c-${i}` }))
    expect((await api.request('/trips/sample/changes', jsonPost({ who: 'Alex', changes: tooMany }))).status).toBe(400)
    expect((await api.request('/trips/missing/changes', jsonPost({ who: 'Alex', changes: [change()] }))).status).toBe(404)
  })
})

describe('/trips/:id/weather', () => {
  it('returns 404 when unavailable, then 200 with ETag and 304 on matching If-None-Match', async () => {
    const weatherData: TripWeather = {
      tripId: 'sample',
      fetchedAt: '2027-04-10T06:00:00Z',
      typicalYears: '2016 to 2025',
      days: {},
    }
    let current: TripWeather | null = null
    const weather = { read: () => current } as unknown as WeatherService
    const api = createApi(store, undefined, { weather })

    expect((await api.request('/trips/sample/weather')).status).toBe(404)

    current = weatherData
    const first = await api.request('/trips/sample/weather')
    expect(first.status).toBe(200)
    expect(first.headers.get('etag')).toBe(`"${weatherData.fetchedAt}"`)
    expect(await first.json()).toEqual(weatherData)

    const cached = await api.request('/trips/sample/weather', {
      headers: { 'If-None-Match': `"${weatherData.fetchedAt}"` },
    })
    expect(cached.status).toBe(304)
  })
})

describe('/trips/:id/google-photos/:rowId and /google-photo', () => {
  it('looks up stay and booking places, handles failures, and proxies media', async () => {
    const find = vi.fn(async () => [{ name: 'places/p1/photos/ph1', credit: 'Traveler' }])
    const media = vi.fn(async (name: string) =>
      name === 'places/p1/photos/ph1'
        ? new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'image/png' } })
        : null,
    )
    const google = { enabled: true, find, media } as unknown as GooglePhotos
    const api = createApi(store, undefined, { google })

    expect((await api.request('/trips/missing/google-photos/st-0001')).status).toBe(404)
    expect(await (await api.request('/trips/sample/google-photos/unknown-id')).json()).toEqual({ photos: [] })

    const stayRes = await api.request('/trips/sample/google-photos/st-0001')
    expect(stayRes.status).toBe(200)
    expect(await stayRes.json()).toEqual({
      photos: [{ src: '/api/google-photo?name=places%2Fp1%2Fphotos%2Fph1', credit: 'Traveler via Google' }],
    })
    expect(find).toHaveBeenCalledWith('Hotel Kyoto Sample Kyoto', undefined)

    // bk-0002 is linked to it-0005, which uses pl-gion.
    await api.request('/trips/sample/google-photos/bk-0002')
    expect(find).toHaveBeenLastCalledWith('Tea ceremony', expect.objectContaining({ id: 'pl-gion', lat: 35.0037, lng: 135.7788 }))

    find.mockRejectedValueOnce(new Error('quota'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(await (await api.request('/trips/sample/google-photos/st-0001')).json()).toEqual({ photos: [] })
      expect(spy).toHaveBeenCalledWith('google-photos', 'find', 'Hotel Kyoto Sample Kyoto', 'quota')
    } finally {
      spy.mockRestore()
    }

    const photoOk = await api.request('/google-photo?name=places%2Fp1%2Fphotos%2Fph1')
    expect(photoOk.status).toBe(200)
    expect(photoOk.headers.get('content-type')).toBe('image/png')
    expect(photoOk.headers.get('cache-control')).toBe('private, max-age=86400')
    expect(new Uint8Array(await photoOk.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]))

    expect((await api.request('/google-photo?name=bad')).status).toBe(404)

    media.mockRejectedValueOnce(new Error('timeout'))
    const mediaSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const failed = await api.request('/google-photo?name=places%2Fp1%2Fphotos%2Fph1')
      expect(failed.status).toBe(404)
      expect(await failed.json()).toEqual({ error: 'not found' })
      expect(mediaSpy).toHaveBeenCalledWith('google-photos', 'media', 'places/p1/photos/ph1', 'timeout')
    } finally {
      mediaSpy.mockRestore()
    }

    const disabledApi = createApi(store, undefined, { google: { enabled: false } as GooglePhotos })
    expect(await (await disabledApi.request('/trips/sample/google-photos/st-0001')).json()).toEqual({ photos: [] })
  })
})

describe('/logo/:host', () => {
  it('validates hosts, serves cached logos from disk, and fetches public favicons safely', async () => {
    const logosDir = path.join(dir, 'logos')
    const noDirApi = createApi(store)
    expect((await noDirApi.request('/logo/example.com')).status).toBe(400)

    const api = createApi(store, undefined, { logosDir })
    expect((await api.request('/logo/ab')).status).toBe(400)
    expect((await api.request('/logo/bad_host')).status).toBe(400)

    fs.mkdirSync(logosDir, { recursive: true })
    fs.writeFileSync(path.join(logosDir, 'cached.example.png'), Buffer.from([9, 8, 7]))
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const cached = await api.request('/logo/CACHED.example')
    expect(cached.status).toBe(200)
    expect(cached.headers.get('content-type')).toBe('image/png')
    expect(cached.headers.get('cache-control')).toBe('private, max-age=2592000')
    expect(new Uint8Array(await cached.arrayBuffer())).toEqual(new Uint8Array([9, 8, 7]))
    expect(fetchSpy).not.toHaveBeenCalled()

    vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '127.0.0.1', family: 4 }] as never)
    expect((await api.request('/logo/private.example')).status).toBe(404)
    expect(fetchSpy).not.toHaveBeenCalled()

    vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as never)
    fetchSpy.mockResolvedValueOnce(new Response('not image', { status: 200, headers: { 'content-type': 'text/html' } }))
    expect((await api.request('/logo/html.example')).status).toBe(404)

    fetchSpy.mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3, 4]), { status: 200, headers: { 'content-type': 'image/png' } }))
    const fetched = await api.request('/logo/booking.example')
    expect(fetched.status).toBe(200)
    expect(fs.existsSync(path.join(logosDir, 'booking.example.png'))).toBe(true)
  })
})

describe('push unsubscribe/test and file upload limits', () => {
  it('unsubscribes and tests push endpoints', async () => {
    store.putPushSub({
      endpoint: 'https://web.push.apple.com/sub1',
      who: 'Alex',
      zone: 'Asia/Tokyo',
      sub: { endpoint: 'https://web.push.apple.com/sub1', keys: { p256dh: 'k', auth: 'a' } },
    })
    const test = vi.fn(async (endpoint: string) => endpoint === 'https://web.push.apple.com/ok')
    const api = createApi(store, undefined, { push: { test } as unknown as PushService })

    expect((await api.request('/push/unsubscribe', jsonPost({ endpoint: 'https://web.push.apple.com/sub1' }))).status).toBe(200)
    expect(store.pushSubs()).toHaveLength(0)

    expect((await api.request('/push/test', jsonPost({ endpoint: 'https://web.push.apple.com/ok' }))).status).toBe(200)
    expect((await api.request('/push/test', jsonPost({ endpoint: 'https://web.push.apple.com/fail' }))).status).toBe(502)
    expect((await api.request('/push/test', jsonPost({}))).status).toBe(502)
  })

  it('enforces trip existence, file presence, and 20 MB upload limits', async () => {
    const filesDir = path.join(dir, 'files')
    const noDirApi = createApi(store)
    expect((await noDirApi.request('/trips/sample/files', { method: 'POST' })).status).toBe(404)

    const api = createApi(store, undefined, { filesDir })
    expect((await api.request('/trips/unknown/files', { method: 'POST' })).status).toBe(404)
    expect((await api.request('/trips/Bad_ID/files', { method: 'POST' })).status).toBe(404)

    expect((await api.request('/trips/sample/files', { method: 'POST', body: new FormData() })).status).toBe(400)

    const tooBigHeader = await api.request('/trips/sample/files', {
      method: 'POST',
      headers: { 'content-length': String(MAX_FILE_BYTES + 65 * 1024) },
      body: new FormData(),
    })
    expect(tooBigHeader.status).toBe(413)

    const huge = new File([new Uint8Array(MAX_FILE_BYTES + 1)], 'huge.pdf', { type: 'application/pdf' })
    const form = new FormData()
    form.append('file', huge)
    const tooBigBody = await api.request('/trips/sample/files', { method: 'POST', body: form })
    expect(tooBigBody.status).toBe(413)
  })
})

describe('which build each phone runs', () => {
  it('remembers the build a traveller last sent, and lists every traveller', async () => {
    const api = createApi(store)
    const before = await (await api.request('/clients')).json() as { name: string; built: string }[]
    expect(before.map((c) => c.name).sort()).toEqual(['Alex', 'Sam'])
    expect(before.every((c) => c.built === '')).toBe(true)
    await api.request('/trips', { headers: { 'X-Tandem-Built': '2026-11-15 10:00', 'X-Tandem-Who': 'Sam' } })
    const after = await (await api.request('/clients')).json() as { name: string; built: string; at: string }[]
    const sam = after.find((c) => c.name === 'Sam')!
    expect(sam.built).toBe('2026-11-15 10:00')
    expect(sam.at).toMatch(/^\d{4}-/)
    expect(after.find((c) => c.name === 'Alex')!.built).toBe('')
  })

  it('ignores a request with no name, or a name that is not a plain name', async () => {
    const api = createApi(store)
    await api.request('/trips', { headers: { 'X-Tandem-Built': 'x' } })
    await api.request('/trips', { headers: { 'X-Tandem-Built': 'x', 'X-Tandem-Who': '<script>' } })
    expect(store.getKv('client:<script>')).toBeNull()
  })
})

describe('/readiness', () => {
  it('stores and reads the latest summary per traveller in mode 600 JSON, and refuses unknown names', async () => {
    const readinessFile = path.join(dir, 'readiness.json')
    const api = createApi(store, undefined, { readinessFile })

    expect(await (await api.request('/readiness')).json()).toEqual({})

    const rows = [
      { key: 'home', status: 'ok', detail: 'Opened from Home Screen' },
      { key: 'map', status: 'fix', detail: 'Towns and main roads only' },
    ]
    expect((await api.request('/readiness', jsonPost({ at: AT, rows }))).status).toBe(400)
    expect((await api.request('/readiness', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Tandem-Who': 'Stranger' },
      body: JSON.stringify({ at: AT, rows }),
    })).status).toBe(400)
    expect((await api.request('/readiness', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Tandem-Who': 'Sam' },
      body: JSON.stringify({ at: AT, rows: [] }),
    })).status).toBe(400)

    const saved = await api.request('/readiness', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Tandem-Who': 'Sam' },
      body: JSON.stringify({ at: AT, rows }),
    })
    expect(saved.status).toBe(200)
    expect((fs.statSync(readinessFile).mode & 0o777)).toBe(0o600)
    expect(fs.readdirSync(dir)).toEqual(['readiness.json'])

    const reread = createApi(store, undefined, { readinessFile })
    expect(await (await reread.request('/readiness')).json()).toEqual({
      Sam: { who: 'Sam', at: AT, rows },
    })

    const later = '2027-01-05T12:00:00Z'
    const allOk = rows.map((r) => ({ ...r, status: 'ok' as const }))
    await reread.request('/readiness', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Tandem-Who': 'Sam' },
      body: JSON.stringify({ at: later, rows: allOk }),
    })
    await reread.request('/readiness', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Tandem-Who': 'Alex' },
      body: JSON.stringify({ at: AT, rows }),
    })
    expect(await (await reread.request('/readiness')).json()).toEqual({
      Sam: { who: 'Sam', at: later, rows: allOk },
      Alex: { who: 'Alex', at: AT, rows },
    })
  })
})

describe('static files and SPA fallback', () => {
  it('serves uploaded files, photos, and maps when present and returns 404 instead of SPA HTML when missing', async () => {
    const dataDir = path.join(dir, 'data')
    const distDir = path.join(dir, 'dist')
    for (const sub of [['files', 'sample'], ['photos', 'sample'], ['maps']]) fs.mkdirSync(path.join(dataDir, ...sub), { recursive: true })
    fs.mkdirSync(distDir, { recursive: true })
    fs.writeFileSync(path.join(dataDir, 'files', 'sample', 'ticket.pdf'), '%PDF-1.4')
    fs.writeFileSync(path.join(dataDir, 'photos', 'sample', 'day.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]))
    fs.writeFileSync(path.join(dataDir, 'maps', 'south-island.pmtiles'), 'PMTILES')
    fs.writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><title>Tandem</title>')

    const app = createApp(store, dataDir, distDir)
    const fileRes = await app.request('/files/sample/ticket.pdf')
    expect([fileRes.status, fileRes.headers.get('cache-control'), await fileRes.text()]).toEqual([200, 'private, max-age=31536000, immutable', '%PDF-1.4'])
    expect((await app.request('/photos/sample/day.jpg')).status).toBe(200)
    expect(await (await app.request('/maps/south-island.pmtiles')).text()).toBe('PMTILES')

    for (const missing of ['/files/sample/missing.pdf', '/photos/sample/missing.jpg', '/maps/missing.pmtiles']) {
      const res = await app.request(missing)
      expect([res.status, res.headers.get('cache-control'), await res.json()], missing).toEqual([404, 'private, no-store', { error: 'not found' }])
    }

    const spa = await app.request('/Plan')
    expect([spa.status, (await spa.text()).includes('<title>Tandem</title>')]).toEqual([200, true])
  })
})

