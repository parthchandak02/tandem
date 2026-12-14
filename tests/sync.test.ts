import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApi } from '../server/app'
import { LineBuilder } from '../server/lines'
import { Store } from '../server/store'
import type { Change } from '../shared/changes'
import type { Conflict, StoredDoc, StoredLines } from '../web/lib/db'
import { doc } from './helpers'

const AT = '2027-01-05T10:00:00Z'

interface MemDb {
  docs: Map<string, StoredDoc>
  outbox: Map<string, Change>
  conflicts: Map<string, Conflict>
  prefs: Map<string, string>
  lines: Map<string, StoredLines>
}

const mem: MemDb = {
  docs: new Map(),
  outbox: new Map(),
  conflicts: new Map(),
  prefs: new Map(),
  lines: new Map(),
}

vi.mock('../web/lib/db', () => {
  const db = {
    docs: {
      get: async (id: string) => mem.docs.get(id),
      put: async (d: StoredDoc) => {
        mem.docs.set(d.tripId, structuredClone(d))
        return d.tripId
      },
    },
    lines: {
      get: async (id: string) => mem.lines.get(id),
      put: async (l: StoredLines) => {
        mem.lines.set(l.tripId, structuredClone(l))
        return l.tripId
      },
    },
    outbox: {
      put: async (c: Change) => {
        mem.outbox.set(c.id, structuredClone(c))
        return c.id
      },
      toArray: async () =>
        [...mem.outbox.values()]
          .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
          .map((c) => structuredClone(c)),
      orderBy: (field: 'at') => ({
        toArray: async () =>
          [...mem.outbox.values()]
            .sort((a, b) => (a[field] < b[field] ? -1 : a[field] > b[field] ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
            .map((c) => structuredClone(c)),
      }),
      delete: async (id: string) => {
        mem.outbox.delete(id)
      },
      bulkDelete: async (ids: string[]) => {
        for (const id of ids) mem.outbox.delete(id)
      },
      where: (field: 'at') => ({
        above: (value: string) => ({
          sortBy: async (sortField: 'at') =>
            [...mem.outbox.values()]
              .filter((c) => c[field] > value)
              .sort((a, b) =>
                a[sortField] < b[sortField] ? -1 : a[sortField] > b[sortField] ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
              )
              .map((c) => structuredClone(c)),
        }),
      }),
    },
    conflicts: {
      put: async (c: Conflict) => {
        mem.conflicts.set(c.id, structuredClone(c))
        return c.id
      },
    },
    transaction: async (_mode: string, ...args: unknown[]) => {
      const fn = args[args.length - 1] as () => Promise<unknown>
      return fn()
    },
  }
  return {
    db,
    getPref: async (key: string) => mem.prefs.get(key) ?? null,
    setPref: async (key: string, value: string) => {
      mem.prefs.set(key, value)
      return key
    },
  }
})

function resetMem() {
  mem.docs.clear()
  mem.outbox.clear()
  mem.conflicts.clear()
  mem.prefs.clear()
  mem.lines.clear()
}

function makeFakeWindow() {
  const listeners = new Map<string, Set<EventListener>>()
  const target = {
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener: (type: string, fn: EventListener) => {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type)!.add(fn)
    },
    removeEventListener: (type: string, fn: EventListener) => {
      listeners.get(type)?.delete(fn)
    },
    dispatch: (type: string) => {
      for (const fn of listeners.get(type) ?? []) fn(new Event(type))
    },
    listenerCount: (type: string) => listeners.get(type)?.size ?? 0,
  }
  return target
}

function apiFetch(
  api: ReturnType<typeof createApi>,
  intercept?: (url: string, init?: RequestInit) => Promise<Response | undefined> | Response | undefined,
): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.pathname + input.search : input.url
    if (intercept) {
      const hit = await intercept(raw, init)
      if (hit) return hit
    }
    const route = raw.replace(/^\/api/, '') || '/'
    return api.request(route, init)
  }) as typeof fetch
}

function goOffline() {
  const fn = vi.fn(async () => {
    throw new TypeError('offline')
  })
  vi.stubGlobal('fetch', fn)
  return async (minCalls = 1) => {
    await vi.waitFor(() => expect(fn.mock.calls.length).toBeGreaterThanOrEqual(minCalls))
    let prev = -1
    while (fn.mock.calls.length !== prev) {
      prev = fn.mock.calls.length
      await new Promise((r) => setTimeout(r, 0))
    }
  }
}

let dir: string
let store: Store
let lines: LineBuilder
let api: ReturnType<typeof createApi>

beforeEach(async () => {
  vi.resetModules()
  resetMem()
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tandem-sync-'))
  store = new Store(':memory:')
  const d = doc()
  store.putTrip('sample', d.settings, d.tabs, AT)
  lines = new LineBuilder(store, dir)
  api = createApi(store, lines)
  vi.stubGlobal('navigator', { onLine: true })
  vi.stubGlobal('fetch', apiFetch(api))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  store.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('netState and auth/offline transitions', () => {
  it('tracks online and offline without duplicate notifications, and a 401 changes nothing on the phone', async () => {
    const sync = await import('../web/lib/sync')
    expect(sync.netState()).toBe('online')

    const seen: string[] = []
    const stop = sync.onNetState(() => seen.push(sync.netState()))

    // Signing in and out is handled by web/lib/view.ts (it reloads the page); the copy stays.
    vi.stubGlobal('fetch', vi.fn(async () => new Response('locked', { status: 401 })))
    expect(await sync.refresh('sample')).toBe(false)

    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('network down')
    }))
    await sync.refresh('sample')
    expect(sync.netState()).toBe('offline')
    await sync.refresh('sample')
    expect(seen).toEqual(['offline'])

    vi.stubGlobal('fetch', apiFetch(api))
    await sync.refresh('sample')
    expect(sync.netState()).toBe('online')
    expect(seen).toEqual(['offline', 'online'])

    stop()
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('network down')
    }))
    await sync.refresh('sample')
    expect(seen).toEqual(['offline', 'online'])
  })

  it('starts offline when navigator.onLine is false', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    const sync = await import('../web/lib/sync')
    expect(sync.netState()).toBe('offline')
  })
})

describe('pickTrip and listTrips', () => {
  it('selects saved trip when valid, falls back to first online trip, and uses cached prefs offline', async () => {
    const second = doc()
    second.settings = { ...second.settings, name: 'Earlier', 'start date': '2026-11-01', 'end date': '2026-11-05' }
    store.putTrip('earlier', second.settings, second.tabs, AT)

    const sync = await import('../web/lib/sync')
    expect(await sync.pickTrip()).toBe('earlier')
    expect(mem.prefs.get('trip')).toBe('earlier')

    mem.prefs.set('trip', 'sample')
    expect(await sync.pickTrip()).toBe('sample')

    mem.prefs.set('trip', 'deleted-trip')
    expect(await sync.pickTrip()).toBe('earlier')

    const trips = await sync.listTrips()
    expect(trips.map((t) => t.id)).toEqual(['earlier', 'sample'])

    // Offline and 401 both fall back to saved prefs without throwing.
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('offline')
    }))
    mem.prefs.set('trip', 'sample')
    expect(await sync.pickTrip()).toBe('sample')
    expect((await sync.listTrips()).map((t) => t.id)).toEqual(['earlier', 'sample'])

    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 401 })))
    expect(await sync.pickTrip()).toBe('sample')
    expect((await sync.listTrips()).map((t) => t.id)).toEqual(['earlier', 'sample'])
  })

  it('returns an empty list when offline with no cached trips', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('offline')
    }))
    const sync = await import('../web/lib/sync')
    expect(await sync.listTrips()).toEqual([])
  })
})

describe('refresh and ETag caching', () => {
  it('stores docs and lines, sends If-None-Match, and keeps cached data on 304', async () => {
    fs.writeFileSync(path.join(dir, 'sample.json'), JSON.stringify({ leg1: { coords: [[1, 2], [3, 4]], minutes: 15, km: 10 } }))
    const headersSeen: Record<string, string | null>[] = []
    const baseFetch = apiFetch(api, (url, init) => {
      const h = new Headers(init?.headers)
      headersSeen.push({ url, inm: h.get('If-None-Match') })
      return undefined
    })
    vi.stubGlobal('fetch', baseFetch)

    const sync = await import('../web/lib/sync')
    await sync.refresh('sample')

    const firstDoc = mem.docs.get('sample')!
    expect(firstDoc.version).toBe(1)
    expect(mem.lines.get('sample')?.lines).toHaveProperty('leg1')
    const firstFetchedAt = firstDoc.fetchedAt
    const lineEtag = mem.lines.get('sample')!.etag

    await new Promise((r) => setTimeout(r, 10))
    await sync.refresh('sample')

    expect(headersSeen.slice(-2)).toEqual([
      { url: '/api/trips/sample', inm: '"1"' },
      { url: '/api/trips/sample/lines', inm: lineEtag },
    ])
    const after304 = mem.docs.get('sample')!
    expect(after304.version).toBe(1)
    expect(after304.fetchedAt).not.toBe(firstFetchedAt)
    expect(mem.prefs.get('lastSync')).toBe(after304.fetchedAt)
  })
})

describe('offline editing and flush', () => {
  it('chains queued setCell edits with overlaid oldValue and flushes them in order', async () => {
    const sync = await import('../web/lib/sync')
    await sync.refresh('sample')
    const stored = mem.docs.get('sample')!
    mem.prefs.set('who', 'Alex')

    // Go offline while making two consecutive edits to the same cell.
    const waitOffline = goOffline()
    await sync.setCell(stored, 'Itinerary', 'it-0005', 'Start', '14:00')
    await sync.setCell(stored, 'Itinerary', 'it-0005', 'Start', '14:30')

    await waitOffline(1)
    const queued = [...mem.outbox.values()]
    expect(queued).toHaveLength(2)
    expect(queued[0]).toMatchObject({ oldValue: '13:00', newValue: '14:00' })
    expect(queued[1]).toMatchObject({ oldValue: '14:00', newValue: '14:30' })

    // Reconnect and flush to the real server Store.
    vi.stubGlobal('fetch', apiFetch(api))
    await sync.flush('sample')

    expect(mem.outbox.size).toBe(0)
    expect(mem.conflicts.size).toBe(0)
    const serverDoc = store.getDoc('sample', AT)!
    expect(serverDoc.tabs.Itinerary.find((r) => r.ID === 'it-0005')?.Start).toBe('14:30')
    expect(serverDoc.tabs.Itinerary.find((r) => r.ID === 'it-0005')?.['Updated by']).toBe('Alex')
    expect(mem.docs.get('sample')?.version).toBe(serverDoc.version)
  })

  it('chains 3+ offline edits in chronological order even when later UUIDs sort earlier or share the same millisecond', async () => {
    const sync = await import('../web/lib/sync')
    await sync.refresh('sample')
    const stored = mem.docs.get('sample')!

    const uuids = [
      'f0000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000002',
      '80000000-0000-4000-8000-000000000003',
    ]
    let i = 0
    vi.spyOn(crypto, 'randomUUID').mockImplementation(() => uuids[i++] as `${string}-${string}-${string}-${string}-${string}`)
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-05T10:00:01.000Z'))

    const waitOffline = goOffline()
    await sync.setCell(stored, 'Itinerary', 'it-0005', 'Start', '14:00')
    await sync.setCell(stored, 'Itinerary', 'it-0005', 'Start', '14:30')
    await sync.setCell(stored, 'Itinerary', 'it-0005', 'Start', '15:00')
    await waitOffline(1)

    expect(mem.outbox.get(uuids[2])).toMatchObject({ oldValue: '14:30', newValue: '15:00' })

    vi.stubGlobal('fetch', apiFetch(api))
    await sync.flush('sample')

    expect(mem.outbox.size).toBe(0)
    expect(mem.conflicts.size).toBe(0)
    expect(store.getDoc('sample', AT)!.tabs.Itinerary.find((r) => r.ID === 'it-0005')?.Start).toBe('15:00')
  })

  it('keeps addRow before a follow-up setCell on the new row even when setCell has an earlier UUID and same millisecond', async () => {
    const sync = await import('../web/lib/sync')
    await sync.refresh('sample')
    const stored = mem.docs.get('sample')!

    const uuids = [
      'f0000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000002',
    ]
    let i = 0
    vi.spyOn(crypto, 'randomUUID').mockImplementation(() => uuids[i++] as `${string}-${string}-${string}-${string}-${string}`)
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-05T10:00:01.000Z'))

    const waitOffline = goOffline()
    const rowId = sync.addRow('sample', 'Expenses', { Date: '2027-04-12', Description: 'Matcha', Amount: '600', Currency: 'JPY' })
    await sync.setCell(stored, 'Expenses', rowId, 'Deleted', 'TRUE')
    await waitOffline(1)

    vi.stubGlobal('fetch', apiFetch(api))
    await sync.flush('sample')

    expect(mem.outbox.size).toBe(0)
    expect(mem.conflicts.size).toBe(0)
    expect(store.getDoc('sample', AT)!.tabs.Expenses.find((r) => r.ID === rowId)?.Deleted).toBe('TRUE')
  })

  it('serializes back-to-back unawaited setCell calls on the same cell', async () => {
    const sync = await import('../web/lib/sync')
    await sync.refresh('sample')
    const stored = mem.docs.get('sample')!

    const waitOffline = goOffline()
    void sync.setCell(stored, 'Itinerary', 'it-0005', 'Start', '14:00')
    await sync.setCell(stored, 'Itinerary', 'it-0005', 'Start', '14:30')
    await waitOffline(1)

    vi.stubGlobal('fetch', apiFetch(api))
    await sync.flush('sample')

    expect(mem.outbox.size).toBe(0)
    expect(mem.conflicts.size).toBe(0)
    expect(store.getDoc('sample', AT)!.tabs.Itinerary.find((r) => r.ID === 'it-0005')?.Start).toBe('14:30')
  })

  it('falls back to the caller doc in setCell when db.docs has no cached copy yet', async () => {
    const sync = await import('../web/lib/sync')
    const waitOffline = goOffline()
    const passedDoc: StoredDoc = { ...doc(), version: 1 }

    await sync.setCell(passedDoc, 'Itinerary', 'it-0005', 'Start', '14:00')
    await waitOffline(1)
    expect([...mem.outbox.values()][0]).toMatchObject({ oldValue: '13:00', newValue: '14:00' })
  })

  it('queues addRow with a tab-prefixed ID and lands it once on flush', async () => {
    const sync = await import('../web/lib/sync')
    await sync.refresh('sample')

    const waitOffline = goOffline()
    const rowId = sync.addRow('sample', 'Expenses', { Date: '2027-04-12', Description: 'Matcha', Category: 'Food', Amount: '600', Currency: 'JPY', 'Paid by': 'Sam' })
    expect(rowId).toMatch(/^ex-[0-9a-z]{6}$/)
    await waitOffline(1)
    expect(mem.outbox.size).toBe(1)

    vi.stubGlobal('fetch', apiFetch(api))
    await sync.flush('sample')

    expect(mem.outbox.size).toBe(0)
    const expenses = store.getDoc('sample', AT)!.tabs.Expenses
    expect(expenses.find((r) => r.ID === rowId)).toMatchObject({ Description: 'Matcha', 'Updated by': 'App' })
  })

  it('sends only changes for the flushed trip and leaves other trips queued', async () => {
    const second = doc()
    store.putTrip('other', second.settings, second.tabs, AT)

    const sync = await import('../web/lib/sync')
    await sync.refresh('sample')
    await sync.refresh('other')

    const waitOffline = goOffline()
    await sync.setCell(mem.docs.get('sample')!, 'Itinerary', 'it-0005', 'Start', '14:00')
    await waitOffline(1)
    await sync.setCell(mem.docs.get('other')!, 'Itinerary', 'it-0005', 'Start', '15:00')
    await waitOffline(2)
    expect(mem.outbox.size).toBe(2)

    vi.stubGlobal('fetch', apiFetch(api))
    await sync.flush('sample')

    expect([...mem.outbox.values()].map((c) => c.tripId)).toEqual(['other'])
    expect(store.getDoc('sample', AT)!.tabs.Itinerary.find((r) => r.ID === 'it-0005')?.Start).toBe('14:00')
    expect(store.getDoc('other', AT)!.tabs.Itinerary.find((r) => r.ID === 'it-0005')?.Start).toBe('13:00')
  })

  it('preserves outbox changes when flush hits offline, 401, or 500 errors', async () => {
    const sync = await import('../web/lib/sync')
    await sync.refresh('sample')

    const waitOffline = goOffline()
    await sync.setCell(mem.docs.get('sample')!, 'Itinerary', 'it-0005', 'Notes', 'Bring umbrella')
    await waitOffline(1)
    expect(mem.outbox.size).toBe(1)

    vi.stubGlobal('fetch', vi.fn(async () => new Response('locked', { status: 401 })))
    await sync.flush('sample')
    expect(mem.outbox.size).toBe(1)

    vi.stubGlobal('fetch', vi.fn(async () => new Response('boom', { status: 500 })))
    await sync.flush('sample')
    expect(mem.outbox.size).toBe(1)
  })

  it('keeps applied edits in the local doc when post-flush refresh fails, preventing revert and false conflicts', async () => {
    const sync = await import('../web/lib/sync')
    await sync.refresh('sample')
    const initialLastSync = mem.prefs.get('lastSync')
    const stored = mem.docs.get('sample')!
    const initialVersion = stored.version

    const waitOffline = goOffline()
    await sync.setCell(stored, 'Itinerary', 'it-0005', 'Start', '14:00')
    await waitOffline(1)

    // POST /changes succeeds, but the follow-up GET /trips/sample fails with 500.
    vi.stubGlobal('fetch', apiFetch(api, (url, init) => {
      if (url === '/api/trips/sample' && (!init?.method || init.method === 'GET')) {
        return new Response('unavailable', { status: 500 })
      }
      return undefined
    }))
    await sync.flush('sample')

    expect(store.getDoc('sample', AT)!.tabs.Itinerary.find((r) => r.ID === 'it-0005')?.Start).toBe('14:00')
    expect(mem.outbox.size).toBe(0)
    expect(mem.prefs.get('lastSync')).toBe(initialLastSync)
    expect(mem.docs.get('sample')!.version).toBe(initialVersion)
    expect(mem.docs.get('sample')!.tabs.Itinerary.find((r) => r.ID === 'it-0005')?.Start).toBe('14:00')

    // A follow-up edit before a successful refresh uses 14:00 as its base, not stale 13:00.
    const waitOffline2 = goOffline()
    await sync.setCell(stored, 'Itinerary', 'it-0005', 'Start', '14:30')
    await waitOffline2(1)
    expect([...mem.outbox.values()][0]).toMatchObject({ oldValue: '14:00', newValue: '14:30' })

    // POST /changes succeeds, then connection drops before GET /trips/sample finishes.
    vi.stubGlobal('fetch', apiFetch(api, (url, init) => {
      if (url === '/api/trips/sample' && (!init?.method || init.method === 'GET')) {
        throw new TypeError('offline')
      }
      return undefined
    }))
    await sync.flush('sample')

    expect(store.getDoc('sample', AT)!.tabs.Itinerary.find((r) => r.ID === 'it-0005')?.Start).toBe('14:30')
    expect(mem.outbox.size).toBe(0)
    expect(mem.conflicts.size).toBe(0)
    expect(mem.docs.get('sample')!.version).toBe(initialVersion)
    expect(mem.docs.get('sample')!.tabs.Itinerary.find((r) => r.ID === 'it-0005')?.Start).toBe('14:30')

    // Another person updates the server before our phone can refresh again.
    const curNotes = store.getDoc('sample', AT)!.tabs.Itinerary.find((r) => r.ID === 'it-0005')?.Notes ?? ''
    store.applyChanges('sample', 'Sam', [
      { op: 'set', id: 'srv-2', tripId: 'sample', tab: 'Itinerary', rowId: 'it-0005', column: 'Notes', oldValue: curNotes, newValue: 'Arrive early', at: AT },
    ])

    // Once back online, re-flushing fetches the newer server version cleanly with zero conflicts.
    await new Promise((r) => setTimeout(r, 5))
    vi.stubGlobal('fetch', apiFetch(api))
    await sync.flush('sample')

    expect(mem.conflicts.size).toBe(0)
    expect(mem.outbox.size).toBe(0)
    const serverDoc = store.getDoc('sample', AT)!
    const localDoc = mem.docs.get('sample')!
    expect(localDoc.version).toBe(serverDoc.version)
    expect(localDoc.tabs.Itinerary.find((r) => r.ID === 'it-0005')?.Start).toBe('14:30')
    expect(localDoc.tabs.Itinerary.find((r) => r.ID === 'it-0005')?.Notes).toBe('Arrive early')
    expect(mem.prefs.get('lastSync')).not.toBe(initialLastSync)
  })

  it('records conflicts, removes conflicted items from outbox, refreshes doc, and applies non-conflicting edits', async () => {
    const sync = await import('../web/lib/sync')
    await sync.refresh('sample')
    const stored = mem.docs.get('sample')!

    // Another person updates Start on the server first.
    store.applyChanges('sample', 'Sam', [
      { op: 'set', id: 'srv-1', tripId: 'sample', tab: 'Itinerary', rowId: 'it-0005', column: 'Start', oldValue: '13:00', newValue: '15:00', at: AT },
    ])

    const waitOffline = goOffline()
    await sync.setCell(stored, 'Itinerary', 'it-0005', 'Start', '14:00')
    await sync.setCell(stored, 'Itinerary', 'it-0005', 'Notes', 'Book ahead')
    await waitOffline(1)
    expect(mem.outbox.size).toBe(2)

    vi.stubGlobal('fetch', apiFetch(api))
    await sync.flush('sample')

    expect(mem.outbox.size).toBe(0)
    expect(mem.conflicts.size).toBe(1)
    const conflict = [...mem.conflicts.values()][0]
    expect(conflict.change).toMatchObject({ column: 'Start', newValue: '14:00' })
    expect(conflict.current).toBe('15:00')
    expect(conflict.by).toBe('Sam')

    const refreshed = mem.docs.get('sample')!
    expect(refreshed.tabs.Itinerary.find((r) => r.ID === 'it-0005')?.Start).toBe('15:00')
    expect(refreshed.tabs.Itinerary.find((r) => r.ID === 'it-0005')?.Notes).toBe('Book ahead')
  })

  it('queues a follow-up flush when flush is called while another flush is in flight', async () => {
    const sync = await import('../web/lib/sync')
    await sync.refresh('sample')
    const stored = mem.docs.get('sample')!

    // Hold the first POST /changes request open until we queue a second edit.
    let releaseFirst!: () => void
    const firstPosted = new Promise<void>((resolve) => {
      let postCount = 0
      vi.stubGlobal('fetch', apiFetch(api, async (url, init) => {
        if (url === '/api/trips/sample/changes' && init?.method === 'POST') {
          postCount++
          if (postCount === 1) {
            resolve()
            await new Promise<void>((r) => {
              releaseFirst = r
            })
          }
        }
        return undefined
      }))
    })

    await sync.setCell(stored, 'Itinerary', 'it-0005', 'Notes', 'First note')
    await firstPosted

    // Queue a second edit while the first POST is still in flight; this calls flush() concurrently.
    await sync.setCell(stored, 'Itinerary', 'it-0005', 'Plan B', 'Backup walk')
    releaseFirst()

    await vi.waitFor(() => {
      const item = store.getDoc('sample', AT)!.tabs.Itinerary.find((r) => r.ID === 'it-0005')!
      expect(item.Notes).toBe('First note')
      expect(item['Plan B']).toBe('Backup walk')
    })
    expect(mem.outbox.size).toBe(0)
  })
})

describe('view-only mode and startSync lifecycle', () => {
  it('refuses to queue edits in view-only mode and routes reads through /view', async () => {
    vi.stubGlobal('location', { pathname: '/view' })
    vi.stubGlobal('document', { documentElement: { classList: { add: vi.fn() } } })
    const seenUrls: string[] = []
    vi.stubGlobal('fetch', apiFetch(api, (url) => {
      seenUrls.push(url)
      return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } })
    }))

    const sync = await import('../web/lib/sync')
    const base = doc()
    await sync.setCell({ ...base, version: 1 }, 'Itinerary', 'it-0005', 'Start', '14:00')
    sync.addRow('sample', 'Expenses', { Description: 'Coffee' })
    expect(mem.outbox.size).toBe(0)

    await sync.listTrips()
    expect(seenUrls).toEqual(['/view/api/trips'])
  })

  it('starts sync when visible, responds to online/offline/visibility events, and cleans up', async () => {
    vi.useFakeTimers()
    const win = makeFakeWindow()
    const docEl = makeFakeWindow()
    vi.stubGlobal('window', win)
    vi.stubGlobal('document', docEl)

    let getCalls = 0
    vi.stubGlobal('fetch', apiFetch(api, (url) => {
      if (url === '/api/trips/sample') getCalls++
      return undefined
    }))

    const sync = await import('../web/lib/sync')
    docEl.visibilityState = 'hidden'
    const stop = sync.startSync('sample')
    await vi.advanceTimersByTimeAsync(0)
    expect(getCalls).toBe(0)

    docEl.visibilityState = 'visible'
    docEl.dispatch('visibilitychange')
    await vi.advanceTimersByTimeAsync(0)
    expect(getCalls).toBe(1)

    win.dispatch('offline')
    expect(sync.netState()).toBe('offline')

    win.dispatch('online')
    await vi.advanceTimersByTimeAsync(0)
    expect(sync.netState()).toBe('online')
    expect(getCalls).toBe(2)

    await vi.advanceTimersByTimeAsync(60_000)
    expect(getCalls).toBe(3)

    stop()
    expect(win.listenerCount('online')).toBe(0)
    expect(win.listenerCount('offline')).toBe(0)
    expect(docEl.listenerCount('visibilitychange')).toBe(0)

    await vi.advanceTimersByTimeAsync(60_000)
    expect(getCalls).toBe(3)
  })
})
