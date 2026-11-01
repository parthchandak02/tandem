// The HTTP API. Password protection sits in front of this, in site-gate.
import { Hono } from 'hono'
import type { Change } from '../shared/changes'
import { DATA_TABS } from '../shared/format'
import type { Store } from './store'

const MAX_CHANGES = 500

function validChange(c: Change): boolean {
  if (!c || typeof c.id !== 'string' || !DATA_TABS.includes(c.tab) || typeof c.rowId !== 'string' || !c.rowId) return false
  if (c.op === 'add') return typeof c.row === 'object' && c.row !== null
  return c.op === 'set' && typeof c.column === 'string' && typeof c.newValue === 'string' && typeof c.oldValue === 'string'
}

export function createApi(store: Store) {
  const api = new Hono()

  api.get('/health', (c) => c.json({ ok: true }))
  api.get('/trips', (c) => c.json(store.listTrips()))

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

  api.post('/trips/:id/changes', async (c) => {
    const id = c.req.param('id')
    const body = (await c.req.json().catch(() => null)) as { who?: string; changes?: Change[] } | null
    const changes = body?.changes
    const who = body?.who?.trim()
    if (!who || !Array.isArray(changes) || changes.length > MAX_CHANGES || !changes.every(validChange)) {
      return c.json({ error: 'bad request' }, 400)
    }
    const out = store.applyChanges(id, who, changes)
    return out ? c.json(out) : c.json({ error: 'not found' }, 404)
  })

  return api
}
