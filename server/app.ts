// The HTTP API. Password protection sits in front of this, in site-gate.
import fs from 'node:fs'
import path from 'node:path'
import { Hono } from 'hono'
import type { Change } from '../shared/changes'
import { DATA_TABS } from '../shared/format'
import type { LineBuilder } from './lines'
import type { Store } from './store'
import { MAP_HOSTS, SHORT_LINK_HOSTS } from '../shared/maplink'
import { cleanPerson } from '../shared/people'
import type { PushService } from './push'
import type { WeatherService } from './weather'
import { parseTrip } from '../shared/trip'
import { publicUrl, type GooglePhotos } from './photos'
import { READY_KEYS, type ReadinessRowSummary, type ReadinessSummary } from '../shared/readiness'

export interface Services {
  weather?: WeatherService
  push?: PushService
  vapidPublic?: string
  /** Where uploaded documents go, like data/files. */
  filesDir?: string
  google?: GooglePhotos
  /** Where site logos are kept once fetched, like data/photos/logos. */
  logosDir?: string
  /** Where each phone's latest readiness summary lives, like data/readiness.json. */
  readinessFile?: string
}

/** Documents people upload: PDFs and photos of them, nothing that runs. */
const FILE_TYPES: Record<string, string> = {
  'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heic', 'image/gif': 'gif',
}
export const MAX_FILE_BYTES = 20 * 1024 * 1024
const PUSH_HOSTS = /^https:\/\/([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|web\.push\.apple\.com)\//
const ZONE_OK = (z: string) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: z })
    return true
  } catch {
    return false
  }
}

const MAX_CHANGES = 500

function validChange(c: Change): boolean {
  if (!c || typeof c.id !== 'string' || !DATA_TABS.includes(c.tab) || typeof c.rowId !== 'string' || !c.rowId) return false
  if (c.op === 'add') return typeof c.row === 'object' && c.row !== null
  return c.op === 'set' && typeof c.column === 'string' && typeof c.newValue === 'string' && typeof c.oldValue === 'string'
}

/** Edits that can change which roads the trip uses. */
const MOVES_ROUTE = new Set(['Places', 'Itinerary', 'Days', 'Stays'])

const READY_KEY_SET = new Set<string>(READY_KEYS)
const validReadinessRow = (r: unknown): r is ReadinessRowSummary => {
  const row = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>
  return typeof row.key === 'string' && READY_KEY_SET.has(row.key) && (row.status === 'ok' || row.status === 'fix') && typeof row.detail === 'string' && (row.label === undefined || typeof row.label === 'string')
}
const travellers = (store: Store) =>
  new Set(store.listTrips().flatMap((t) => store.getDoc(t.id, '')?.settings.travellers?.split(',').map((n) => n.trim()).filter(Boolean) ?? []))

export function createApi(store: Store, lines?: LineBuilder, services: Services = {}) {
  const api = new Hono()

  let memReadiness: Record<string, ReadinessSummary> = {}
  const readReadiness = (): Record<string, ReadinessSummary> => {
    const file = services.readinessFile
    if (!file) return memReadiness
    try {
      const parsed = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, ReadinessSummary>) : {}
    } catch { return {} }
  }
  const writeReadiness = (next: Record<string, ReadinessSummary>) => {
    const file = services.readinessFile
    if (!file) { memReadiness = next; return }
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const tmp = `${file}.${process.pid}.${crypto.randomUUID()}.tmp`
    try {
      fs.writeFileSync(tmp, JSON.stringify(next, null, 2), { mode: 0o600 })
      fs.chmodSync(tmp, 0o600)
      fs.renameSync(tmp, file)
    } catch (e) { fs.rmSync(tmp, { force: true }); throw e }
  }

  // Each phone says which build it runs, so a phone stuck on an old copy shows up in the profile.
  const seen = new Map<string, string>()
  api.use('*', async (c, next) => {
    const built = c.req.header('X-Tandem-Built')?.slice(0, 20)
    const who = c.req.header('X-Tandem-Who')?.trim().slice(0, 40)
    if (built && who && /^[\w .'-]+$/.test(who)) {
      const day = new Date().toISOString().slice(0, 13)
      // One write an hour per phone and build is plenty.
      if (seen.get(who) !== `${built}|${day}`) {
        seen.set(who, `${built}|${day}`)
        store.putKv(`client:${who}`, { built, at: new Date().toISOString() })
      }
    }
    await next()
  })

  api.get('/health', (c) => c.json({ ok: true }))
  // The build each traveller's phone last ran, and when it was last seen.
  api.get('/clients', (c) => c.json([...travellers(store)].map((name) => ({ name, ...(store.getKv<{ built: string; at: string }>(`client:${name}`) ?? { built: '', at: '' }) }))))
  // Each traveller's latest no-signal readiness summary, kept in its own small file.
  api.get('/readiness', (c) => c.json(readReadiness()))
  api.post('/readiness', async (c) => {
    const who = c.req.header('X-Tandem-Who')?.trim() ?? ''
    if (!who || !travellers(store).has(who)) return c.json({ error: 'unknown traveller' }, 400)
    const body = (await c.req.json().catch(() => null)) as { at?: unknown; rows?: unknown } | null
    if (!body || typeof body !== 'object' || Array.isArray(body) || !Array.isArray(body.rows) || !body.rows.length || body.rows.length > 20 || !body.rows.every(validReadinessRow)) {
      return c.json({ error: 'bad request' }, 400)
    }
    if (body.at !== undefined && (typeof body.at !== 'string' || !Number.isFinite(Date.parse(body.at)))) return c.json({ error: 'bad request' }, 400)
    const summary: ReadinessSummary = {
      who,
      at: typeof body.at === 'string' ? body.at : new Date().toISOString(),
      rows: body.rows.map((r) => ({ key: r.key, status: r.status, detail: r.detail.slice(0, 200), ...(typeof r.label === 'string' && r.label.trim() ? { label: r.label.trim().slice(0, 120) } : {}) })),
    }
    writeReadiness({ ...readReadiness(), [who]: summary })
    return c.json(summary)
  })
  // LINZ keys are free and sent with every tile request, so the phone may see it.
  api.get('/map-config', (c) => c.json({ linzKey: process.env.TANDEM_LINZ_KEY ?? '' }))
  // Short Google Maps links only say where they lead when opened, and the phone can't follow
  // them itself. Only map sites are followed, one hop at a time.
  api.get('/resolve-link', async (c) => {
    let url: URL
    try {
      url = new URL(c.req.query('url') ?? '')
    } catch {
      return c.json({ error: 'not a link' }, 400)
    }
    for (let hop = 0; hop < 5; hop++) {
      if (url.protocol !== 'https:' || !MAP_HOSTS.includes(url.hostname)) return c.json({ error: 'not a map link' }, 400)
      if (!SHORT_LINK_HOSTS.includes(url.hostname)) return c.json({ url: url.href })
      const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(5000) }).catch((e) => {
        console.error('resolve-link', url.href, e instanceof Error ? e.message : String(e))
        return null
      })
      const next = res?.headers.get('location')
      if (!next) {
        if (res) console.error('resolve-link', url.href, `HTTP ${res.status} without location`)
        return c.json({ error: 'link did not lead anywhere' }, 502)
      }
      url = new URL(next, url)
    }
    console.error('resolve-link', url.href, 'too many hops')
    return c.json({ error: 'too many hops' }, 502)
  })
  api.get('/trips', (c) => c.json(store.listTrips()))
  // Everyone on any trip, with their details filled in from defaults when nothing is saved yet.
  api.get('/people', (c) => c.json([...travellers(store)].map((n) => store.person(n))))
  api.put('/people/:name', async (c) => {
    const body = await c.req.json().catch(() => null)
    if (!body) return c.json({ error: 'bad body' }, 400)
    return c.json(store.putPerson(cleanPerson(c.req.param('name'), body), new Date().toISOString()))
  })

  api.get('/trips/:id', (c) => {
    const id = c.req.param('id')
    const version = store.version(id)
    if (version === null) return c.json({ error: 'not found' }, 404)
    const etag = `"${version}"`
    c.header('ETag', etag)
    c.header('Cache-Control', 'no-store')
    if (c.req.header('If-None-Match') === etag) return c.body(null, 304)
    return c.json(store.getDoc(id, new Date().toISOString()))
  })

  // Road shapes are built on the Mac mini and kept apart from the trip, so sync stays small.
  api.get('/trips/:id/lines', (c) => {
    const file = lines?.read(c.req.param('id'))
    if (!file) return c.json({ error: 'not found' }, 404)
    c.header('ETag', file.etag)
    if (c.req.header('If-None-Match') === file.etag) return c.body(null, 304)
    return c.body(file.body, 200, { 'content-type': 'application/json' })
  })

  api.post('/trips/:id/changes', async (c) => {
    const id = c.req.param('id')
    const body = (await c.req.json().catch(() => null)) as { who?: string; changes?: Change[] } | null
    const changes = body?.changes
    const who = body?.who?.trim()
    if (!who || !Array.isArray(changes) || changes.length > MAX_CHANGES || !changes.every(validChange)) {
      return c.json({ error: 'bad request' }, 400)
    }
    const out = store.applyChanges(id, who, changes)
    if (out && changes.some((x) => MOVES_ROUTE.has(x.tab))) lines?.schedule(id)
    if (out) void services.push?.onChanges(id, who, changes)
    return out ? c.json(out) : c.json({ error: 'not found' }, 404)
  })

  // The day's weather, fetched once a day on the Mac mini and shared by both phones.
  // Live Google photos for an option with none saved. The phone gets addresses on this server only.
  api.get('/trips/:id/google-photos/:rowId', async (c) => {
    const google = services.google
    if (!google?.enabled) return c.json({ photos: [] })
    const doc = store.getDoc(c.req.param('id'), new Date().toISOString())
    if (!doc) return c.json({ error: 'not found' }, 404)
    const trip = parseTrip(doc)
    const rowId = c.req.param('rowId')
    const stay = trip.stays.find((s) => s.id === rowId)
    const booking = trip.bookings.find((b) => b.id === rowId)
    const placeId = stay?.placeId || trip.items.find((i) => booking?.itemIds.includes(i.id) && i.placeId)?.placeId
    const place = trip.places.find((p) => p.id === placeId)
    const name = stay ? `${stay.place} ${stay.base}` : booking ? booking.what.replace(/,.*$/, '') : ''
    if (!name) return c.json({ photos: [] })
    try {
      const found = await google.find(name, place)
      return c.json({ photos: found.map((p) => ({ src: `/api/google-photo?name=${encodeURIComponent(p.name)}`, credit: `${p.credit} via Google` })) })
    } catch (e) {
      // Keep the empty list for the phone; name the query so a quota or network fail shows up in the Mac mini log.
      console.error('google-photos', 'find', name, e instanceof Error ? e.message : String(e))
      return c.json({ photos: [] })
    }
  })
  api.get('/google-photo', async (c) => {
    const name = c.req.query('name') ?? ''
    let res: Response | null | undefined = null
    try {
      res = await services.google?.media(name)
    } catch (e) {
      // Keep the 404 for the phone; name the photo so a timeout or network fail shows up in the Mac mini log.
      console.error('google-photos', 'media', name, e instanceof Error ? e.message : String(e))
    }
    if (!res) return c.json({ error: 'not found' }, 404)
    return new Response(res.body, { headers: { 'Content-Type': res.headers.get('content-type') ?? 'image/jpeg', 'Cache-Control': 'private, max-age=86400' } })
  })
  // The small logo of the site something gets booked on, fetched once and kept.
  api.get('/logo/:host', async (c) => {
    const host = c.req.param('host').toLowerCase()
    if (!/^[a-z0-9.-]{3,100}$/.test(host) || !services.logosDir) return c.json({ error: 'bad host' }, 400)
    const file = path.join(services.logosDir, `${host}.png`)
    const send = () => c.body(fs.readFileSync(file), 200, { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=2592000' })
    if (fs.existsSync(file)) return send()
    const url = await publicUrl(`https://www.google.com/s2/favicons?domain=${host}&sz=64`)
    const res = url ? await fetch(url, { signal: AbortSignal.timeout(10_000) }).catch(() => null) : null
    if (!res?.ok || !(res.headers.get('content-type') ?? '').startsWith('image/')) return c.json({ error: 'no logo' }, 404)
    fs.mkdirSync(services.logosDir, { recursive: true })
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()))
    return send()
  })
  api.get('/trips/:id/weather', (c) => {
    const w = services.weather?.read(c.req.param('id'))
    if (!w) return c.json({ error: 'not yet' }, 404)
    const etag = `"${w.fetchedAt}"`
    c.header('ETag', etag)
    if (c.req.header('If-None-Match') === etag) return c.body(null, 304)
    return c.json(w)
  })

  api.get('/push/key', (c) => (services.vapidPublic ? c.json({ key: services.vapidPublic }) : c.json({ error: 'off' }, 404)))
  api.post('/push/subscribe', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { who?: string; zone?: string; sub?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } } } | null
    const sub = body?.sub
    const who = body?.who?.trim() ?? ''
    const zone = body?.zone ?? ''
    if (!who || who.length > 60 || !ZONE_OK(zone) || !sub?.endpoint || !PUSH_HOSTS.test(sub.endpoint) || !sub.keys?.p256dh || !sub.keys.auth) return c.json({ error: 'bad request' }, 400)
    store.putPushSub({ endpoint: sub.endpoint, who, zone, sub: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } } })
    return c.json({ ok: true })
  })
  api.post('/push/unsubscribe', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { endpoint?: string } | null
    if (body?.endpoint) store.deletePushSub(body.endpoint)
    return c.json({ ok: true })
  })
  api.post('/push/test', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { endpoint?: string } | null
    const ok = body?.endpoint ? await services.push?.test(body.endpoint) : false
    return ok ? c.json({ ok: true }) : c.json({ error: 'not sent' }, 502)
  })

  // Uploaded documents live beside the database and sit behind the same password as the app.
  api.post('/trips/:id/files', async (c) => {
    const id = c.req.param('id')
    if (!services.filesDir || store.version(id) === null || !/^[a-z0-9-]+$/.test(id)) return c.json({ error: 'not found' }, 404)
    if (Number(c.req.header('content-length') ?? 0) > MAX_FILE_BYTES + 64 * 1024) return c.json({ error: 'That file is over 20 MB.' }, 413)
    const form = await c.req.parseBody().catch(() => null)
    const file = form?.file
    if (!(file instanceof File)) return c.json({ error: 'No file.' }, 400)
    const ext = FILE_TYPES[file.type]
    if (!ext) return c.json({ error: 'Upload a PDF or a photo.' }, 415)
    if (file.size > MAX_FILE_BYTES) return c.json({ error: 'That file is over 20 MB.' }, 413)
    const dir = path.join(services.filesDir, id)
    fs.mkdirSync(dir, { recursive: true })
    const name = `${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}.${ext}`
    fs.writeFileSync(path.join(dir, name), Buffer.from(await file.arrayBuffer()))
    return c.json({ file: `/files/${id}/${name}`, fileName: file.name.slice(0, 120) })
  })

  return api
}
