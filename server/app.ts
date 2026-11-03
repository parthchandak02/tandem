// The HTTP API. Password protection sits in front of this, in site-gate.
import { Hono } from 'hono'
import type { Change } from '../shared/changes'
import { DATA_TABS } from '../shared/format'
import type { LineBuilder } from './lines'
import type { Store } from './store'
import { MAP_HOSTS, SHORT_LINK_HOSTS } from '../shared/maplink'
import { cleanPerson } from '../shared/people'

const MAX_CHANGES = 500

function validChange(c: Change): boolean {
  if (!c || typeof c.id !== 'string' || !DATA_TABS.includes(c.tab) || typeof c.rowId !== 'string' || !c.rowId) return false
  if (c.op === 'add') return typeof c.row === 'object' && c.row !== null
  return c.op === 'set' && typeof c.column === 'string' && typeof c.newValue === 'string' && typeof c.oldValue === 'string'
}

/** Edits that can change which roads the trip uses. */
const MOVES_ROUTE = new Set(['Places', 'Itinerary', 'Days', 'Stays'])

export function createApi(store: Store, lines?: LineBuilder) {
  const api = new Hono()

  api.get('/health', (c) => c.json({ ok: true }))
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
      const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(5000) }).catch(() => null)
      const next = res?.headers.get('location')
      if (!next) return c.json({ error: 'link did not lead anywhere' }, 502)
      url = new URL(next, url)
    }
    return c.json({ error: 'too many hops' }, 502)
  })
  api.get('/trips', (c) => c.json(store.listTrips()))
  // Everyone on any trip, with their details filled in from defaults when nothing is saved yet.
  api.get('/people', (c) => {
    const names = new Set(store.listTrips().flatMap((t) => store.getDoc(t.id, '')?.settings.travellers?.split(',').map((n) => n.trim()).filter(Boolean) ?? []))
    return c.json([...names].map((n) => store.person(n)))
  })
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
    return out ? c.json(out) : c.json({ error: 'not found' }, 404)
  })

  return api
}
