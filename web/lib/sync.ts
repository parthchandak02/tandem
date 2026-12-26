// Moves changes between the phone and the server. Nothing here blocks the UI.
import { api, noteAnswer, VIEW } from './view'
import { newRowId, overlay, type Change, type ChangeResult } from '../../shared/changes'
import type { Row } from '../../shared/doc'
import type { DataTab } from '../../shared/format'
import type { Lines } from '../../shared/map'
import type { ReadinessRowSummary, ReadinessSummary } from '../../shared/readiness'
import { db, getPref, setPref, type StoredDoc } from './db'
import { bootProblem } from './boot'

export type NetState = 'online' | 'offline'

let state: NetState = navigator.onLine ? 'online' : 'offline'
const listeners = new Set<() => void>()
const setState = (next: NetState) => {
  if (next !== state) {
    state = next
    listeners.forEach((l) => l())
  }
}
export const netState = () => state
export const onNetState = (fn: () => void) => {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}

declare const __BUILT__: string
let reportName = ''
/** Who is on this phone, sent with each request so the server knows which version each phone runs. */
export const reportAs = (name: string) => { reportName = name }

/** How long a request may take. Weak signal can leave a request open for minutes, and the app
 * would wait with it; past this it counts as no signal and the saved copy carries on. */
const WAIT_MS = 20_000

async function call(path: string, init?: RequestInit): Promise<Response | null> {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), WAIT_MS)
  try {
    const headers = new Headers(init?.headers)
    headers.set('X-Tandem-Built', __BUILT__)
    if (reportName) headers.set('X-Tandem-Who', reportName)
    const res = await fetch(api(path), { ...init, headers, cache: 'no-store', credentials: 'same-origin', signal: stop.signal })
    // Signed out or in since the page opened: it reloads into the right mode (web/lib/view.ts).
    if (noteAnswer(res) === 'switching') return null
    setState('online')
    return res
  } catch {
    setState('offline')
    return null
  } finally {
    clearTimeout(timer)
  }
}

// pickTrip and listTrips both run as the app opens, so they share one request for the list.
let tripList: Promise<TripChoice[] | null> | null = null
function fetchTrips() {
  if (!tripList) {
    const list = call('/api/trips').then((res) => {
      if (!res) bootProblem(navigator.onLine ? 'server' : 'offline')
      else if (!res.ok) bootProblem('server')
      return res?.ok ? (res.json() as Promise<TripChoice[]>) : null
    })
    tripList = list
    // Later calls, like switching trips in the menu, ask again.
    void list.catch(() => null).then(() => setTimeout(() => { if (tripList === list) tripList = null }, 2000))
  }
  return tripList
}

export async function pickTrip(): Promise<string | null> {
  const [saved, trips] = await Promise.all([getPref('trip'), fetchTrips()])
  if (!trips) return saved // Offline or locked: keep using the copy on this phone.
  const id = trips.find((t) => t.id === saved)?.id ?? trips[0]?.id ?? null
  if (id) await setPref('trip', id)
  return id
}

export interface TripChoice {
  id: string
  name: string
  startDate?: string
  endDate?: string
}

/** Every trip on the server, kept so the picker still works with no signal. */
export async function listTrips(): Promise<TripChoice[]> {
  const trips = await fetchTrips()
  if (trips) {
    await setPref('trips', JSON.stringify(trips))
    return trips
  }
  return JSON.parse((await getPref('trips')) ?? '[]') as TripChoice[]
}

export async function refresh(tripId: string): Promise<boolean> {
  const stored = await db.docs.get(tripId)
  const res = await call(`/api/trips/${tripId}`, {
    headers: stored ? { 'If-None-Match': `"${stored.version}"` } : {},
  })
  if (!res) {
    bootProblem(navigator.onLine ? 'server' : 'offline')
    return false
  }
  if (!res.ok && res.status !== 304) bootProblem('server')
  const at = new Date().toISOString()
  if (res.status === 304 && stored) await db.docs.put({ ...stored, fetchedAt: at })
  else if (res.ok) await db.docs.put((await res.json()) as StoredDoc)
  else return false
  await setPref('lastSync', at)
  await refreshLines(tripId)
  return true
}

/** Road shapes for the map. A failure just leaves the last ones in place. */
async function refreshLines(tripId: string) {
  const stored = await db.lines.get(tripId)
  const res = await call(`/api/trips/${tripId}/lines`, { headers: stored ? { 'If-None-Match': stored.etag } : {} })
  if (res?.status !== 200) return
  await db.lines.put({ tripId, etag: res.headers.get('etag') ?? '', lines: (await res.json()) as Lines })
}

let flushing = false
let again = false

export async function flush(tripId: string): Promise<void> {
  // An edit made during a send goes straight after it, not at the next timed sync.
  if (flushing) {
    again = true
    return
  }
  flushing = true
  try {
    const who = (await getPref('who')) ?? 'App'
    // Only this trip's edits: each trip's changes go to its own address.
    const changes = (await db.outbox.orderBy('at').toArray()).filter((c) => c.tripId === tripId)
    if (changes.length) {
      const res = await call(`/api/trips/${tripId}/changes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ who, changes }),
      })
      if (!res?.ok) return
      const { results } = (await res.json()) as { results: ChangeResult[] }
      await db.transaction('rw', db.outbox, db.conflicts, async () => {
        for (const r of results) {
          const change = changes.find((c) => c.id === r.id)
          if (r.status === 'conflict' && change) {
            await db.conflicts.put({ id: r.id, change, current: r.current ?? '', by: r.by ?? '' })
            await db.outbox.delete(r.id)
          }
        }
      })
      // Sent edits leave the queue only once the local copy has them, so the phone is never
      // behind and a quick follow-up edit, like Undo, knows what it is changing.
      if (await refresh(tripId)) {
        await db.outbox.bulkDelete(results.map((r) => r.id))
      } else {
        const appliedIds = new Set(results.filter((r) => r.status === 'applied').map((r) => r.id))
        const applied = changes.filter((c) => appliedIds.has(c.id))
        await db.transaction('rw', db.docs, db.outbox, async () => {
          const current = await db.docs.get(tripId)
          if (!current) return
          if (applied.length) {
            await db.docs.put({ ...overlay(current, applied), version: current.version, fetchedAt: current.fetchedAt })
          }
          await db.outbox.bulkDelete(results.map((r) => r.id))
        })
      }
    } else {
      await refresh(tripId)
    }
  } finally {
    flushing = false
    if (again) {
      again = false
      void flush(tripId)
    }
  }
}

let lastMs = 0
function nextAt(minAt?: string): string {
  const floor = minAt ? Date.parse(minAt) : 0
  const ms = Math.max(Date.now(), lastMs + 1, Number.isFinite(floor) ? floor + 1 : 0)
  lastMs = ms
  return new Date(ms).toISOString()
}

let writeChain = Promise.resolve()
function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeChain.then(fn, fn)
  writeChain = next.then(() => undefined, () => undefined)
  return next
}

async function enqueue(change: Change) {
  await db.outbox.put(change)
  void flush(change.tripId)
}

export function setCell(doc: StoredDoc, tab: DataTab, rowId: string, column: string, newValue: string): Promise<void> {
  // Nothing is ever changed from the view-only copy; the server would refuse it anyway.
  if (VIEW) return Promise.resolve()
  return serialize(async () => {
    const queued = await db.outbox.orderBy('at').toArray()
    const latest = (await db.docs.get(doc.tripId)) ?? doc
    const current = overlay(latest, queued).tabs[tab].find((r) => r.ID === rowId)
    await enqueue({
      op: 'set',
      id: crypto.randomUUID(),
      tripId: doc.tripId,
      tab,
      rowId,
      column,
      newValue,
      oldValue: current?.[column] ?? '',
      at: nextAt(queued.at(-1)?.at),
    })
  })
}

export function addRow(tripId: string, tab: DataTab, row: Row): string {
  const rowId = newRowId(tab)
  if (!VIEW) {
    const id = crypto.randomUUID()
    void serialize(async () => {
      const last = (await db.outbox.orderBy('at').toArray()).at(-1)?.at
      await enqueue({ op: 'add', id, tripId, tab, rowId, row, at: nextAt(last) })
    })
  }
  return rowId
}

export function startSync(tripId: string): () => void {
  const tick = () => {
    if (document.visibilityState === 'visible') void flush(tripId)
  }
  tick()
  const timer = setInterval(tick, 60_000)
  window.addEventListener('online', tick)
  document.addEventListener('visibilitychange', tick)
  const off = () => setState('offline')
  window.addEventListener('offline', off)
  return () => {
    clearInterval(timer)
    window.removeEventListener('online', tick)
    window.removeEventListener('offline', off)
    document.removeEventListener('visibilitychange', tick)
  }
}

export async function getReadiness(): Promise<Record<string, ReadinessSummary> | null> {
  if (VIEW) return null
  const res = await call('/api/readiness')
  return res?.ok ? ((await res.json()) as Record<string, ReadinessSummary>) : null
}

export async function postReadiness(who: string, rows: ReadinessRowSummary[], at = new Date().toISOString()): Promise<void> {
  if (VIEW || !who) return
  await call('/api/readiness', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'X-Tandem-Who': who },
    body: JSON.stringify({ at, rows }),
  })
}
