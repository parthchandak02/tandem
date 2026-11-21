// Local phone preferences in web/lib/prefs.ts: map view persistence, basemap, LINZ key fetch and
// offline fallback, temperature unit, intro tour, recent search history, and card style events.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  basemap,
  cardStyle,
  clearSearches,
  linzKey,
  loadLinzKey,
  onCardStyle,
  recentSearches,
  rememberMap,
  rememberSearch,
  savedView,
  saveView,
  seenIntro,
  setBasemap,
  setCardStyle,
  setRememberMap,
  setSeenIntro,
  setTempUnit,
  tempUnit,
  type CardStyle,
  type MapView,
} from '../web/lib/prefs'

interface FakeWindow {
  localStorage: Storage
  addEventListener: (type: string, fn: EventListener) => void
  removeEventListener: (type: string, fn: EventListener) => void
  dispatchEvent: (event: Event) => boolean
  listenerCount: (type: string) => number
}

function installBrowser(opts: { throwOnWriteKeys?: string[] } = {}) {
  const data = new Map<string, string>()
  const blocked = new Set(opts.throwOnWriteKeys ?? [])
  const listeners = new Map<string, Set<EventListener>>()

  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (blocked.has(k)) throw new Error('QuotaExceededError')
      data.set(k, String(v))
    },
    removeItem: (k: string) => {
      data.delete(k)
    },
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size
    },
  } satisfies Storage

  const win: FakeWindow = {
    localStorage: storage,
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type)!.add(fn)
    },
    removeEventListener: (type, fn) => {
      listeners.get(type)?.delete(fn)
    },
    dispatchEvent: (event) => {
      for (const fn of listeners.get(event.type) ?? []) fn(event)
      return true
    },
    listenerCount: (type) => listeners.get(type)?.size ?? 0,
  }

  vi.stubGlobal('window', win)
  return { data, storage, win }
}

beforeEach(() => {
  vi.unstubAllGlobals()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('map view and basemap preferences', () => {
  const sampleView: MapView = { lng: 170.5, lat: -44.0, zoom: 7.5, day: 2 }

  it('remembers the map view by default and clears saved view when turned off', () => {
    const { data } = installBrowser()
    expect(rememberMap()).toBe(true)
    expect(savedView()).toBeNull()

    saveView(sampleView)
    expect(savedView()).toEqual(sampleView)

    setRememberMap(false)
    expect(rememberMap()).toBe(false)
    expect(data.has('mapView')).toBe(false)
    expect(savedView()).toBeNull()

    // While off, saveView is a no-op and writes nothing.
    saveView(sampleView)
    expect(data.has('mapView')).toBe(false)
    expect(savedView()).toBeNull()

    setRememberMap(true)
    expect(rememberMap()).toBe(true)
    saveView({ ...sampleView, day: null })
    expect(savedView()).toEqual({ ...sampleView, day: null })
  })

  it('falls back to defaults when stored JSON is malformed or storage is unavailable', () => {
    expect(rememberMap()).toBe(true)
    expect(savedView()).toBeNull()
    expect(basemap()).toBe('map')

    const { data } = installBrowser()
    data.set('rememberMap', '{not-json')
    data.set('mapView', '{broken')
    data.set('basemap', '"invalid')
    expect(rememberMap()).toBe(true)
    expect(savedView()).toBeNull()
    expect(basemap()).toBe('map')

    setBasemap('aerial')
    expect(basemap()).toBe('aerial')
    setBasemap('topo')
    expect(basemap()).toBe('topo')
  })
})

describe('loadLinzKey and offline fallback', () => {
  it('stores the LINZ key from /api/map-config and keeps the cached key when offline or on error', async () => {
    installBrowser()
    expect(linzKey()).toBe('')

    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ linzKey: 'linz-live-123' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    ))
    expect(await loadLinzKey()).toBe('linz-live-123')
    expect(linzKey()).toBe('linz-live-123')

    // Offline: fetch throws, cached key stands.
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('offline')
    }))
    expect(await loadLinzKey()).toBe('linz-live-123')

    // Non-200 response: cached key stands.
    vi.stubGlobal('fetch', vi.fn(async () => new Response('locked', { status: 401 })))
    expect(await loadLinzKey()).toBe('linz-live-123')

    // Server returns an empty payload when no key is configured.
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } }),
    ))
    expect(await loadLinzKey()).toBe('')
  })
})

describe('temperature unit and intro tour', () => {
  it('defaults to Fahrenheit and unseen intro, and persists updates', () => {
    installBrowser()
    expect(tempUnit()).toBe('F')
    expect(seenIntro()).toBe(false)

    setTempUnit('C')
    setSeenIntro()
    expect(tempUnit()).toBe('C')
    expect(seenIntro()).toBe(true)
  })
})

describe('recent search history', () => {
  it('trims, deduplicates case-insensitively, caps at 6 newest first, and clears', () => {
    installBrowser()
    expect(recentSearches()).toEqual([])

    rememberSearch('   ')
    expect(recentSearches()).toEqual([])

    for (const q of ['Milford', 'Queenstown', 'Wanaka', 'Tekapo', 'Kaikoura', 'Franz Josef', 'Aoraki']) {
      rememberSearch(q)
    }
    expect(recentSearches()).toEqual(['Aoraki', 'Franz Josef', 'Kaikoura', 'Tekapo', 'Wanaka', 'Queenstown'])

    // Re-searching an existing entry with different casing and whitespace moves it to the front.
    rememberSearch('  wanaka  ')
    expect(recentSearches()).toEqual(['wanaka', 'Aoraki', 'Franz Josef', 'Kaikoura', 'Tekapo', 'Queenstown'])

    clearSearches()
    expect(recentSearches()).toEqual([])
  })

  it('swallows storage quota errors without throwing', () => {
    installBrowser({ throwOnWriteKeys: ['recentSearches'] })
    expect(() => rememberSearch('Queenstown')).not.toThrow()
    expect(recentSearches()).toEqual([])
  })
})

describe('card style and profile change events', () => {
  it('defaults to compact, coerces unknown values, and broadcasts changes even in private mode', () => {
    const { data, win } = installBrowser()
    expect(cardStyle()).toBe('compact')

    data.set('cardStyle', JSON.stringify('unexpected'))
    expect(cardStyle()).toBe('compact')

    const heard: CardStyle[] = []
    const stop = onCardStyle((s) => heard.push(s))

    setCardStyle('expanded')
    expect(cardStyle()).toBe('expanded')
    expect(heard).toEqual(['expanded'])

    stop()
    expect(win.listenerCount('tandem:cardstyle')).toBe(0)
    setCardStyle('compact')
    expect(cardStyle()).toBe('compact')
    expect(heard).toEqual(['expanded'])

    // Private mode where localStorage.setItem throws still dispatches the event for the session.
    installBrowser({ throwOnWriteKeys: ['cardStyle'] })
    const privateHeard: CardStyle[] = []
    const stopPrivate = onCardStyle((s) => privateHeard.push(s))
    expect(() => setCardStyle('expanded')).not.toThrow()
    expect(privateHeard).toEqual(['expanded'])
    stopPrivate()
  })
})
