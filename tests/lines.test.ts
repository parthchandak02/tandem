import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildDoc, type RawValues } from '../shared/doc'
import { COLUMNS } from '../shared/format'
import { optionLegs, tripLegs, type Leg } from '../shared/map'
import { parseTrip } from '../shared/trip'
import { LineBuilder, simplify } from '../server/lines'
import { Store } from '../server/store'

const AT = '2027-04-01T00:00:00Z'
const TRIP = 'sample'
const ROUTER = 'https://router.project-osrm.org/route/v1/driving'

const table = (tab: keyof typeof COLUMNS, rows: Record<string, string>[]): string[][] => [
  COLUMNS[tab],
  ...rows.map((r) => COLUMNS[tab].map((c) => r[c] ?? '')),
]

/** Two nights at A, with a day that drives A to B to C and back, so one leg is repeated. */
function raw(): RawValues {
  return {
    Trip: [
      ['Key', 'Value'],
      ['Name', 'Line test'],
      ['Start date', '2027-04-10'],
      ['End date', '2027-04-12'],
      ['Time zone', 'UTC'],
    ],
    Days: table('Days', [
      { ID: 'dy-0001', Day: '1', Date: '2027-04-10', Title: 'Arrive', 'Night at': 'st-a' },
      { ID: 'dy-0002', Day: '2', Date: '2027-04-11', Title: 'Out', 'Night at': 'st-a' },
      { ID: 'dy-0003', Day: '3', Date: '2027-04-12', Title: 'Leave', 'Night at': 'st-a' },
    ]),
    Itinerary: table('Itinerary', [
      { ID: 'it-0001', Day: '2', Date: '2027-04-11', Start: '09:00', Kind: 'Activity', Plan: 'Lookout', Status: 'No booking', 'Place ID': 'pl-b' },
      { ID: 'it-0002', Day: '2', Date: '2027-04-11', Start: '11:00', Kind: 'Activity', Plan: 'Ridge', Status: 'No booking', 'Place ID': 'pl-c' },
    ]),
    Stays: table('Stays', [
      { ID: 'st-a', Base: 'A', 'Check-in': '2027-04-10', 'Check-out': '2027-04-12', Place: 'Inn A', 'Place ID': 'pl-a', Pick: 'Pick' },
    ]),
    Places: table('Places', [
      { ID: 'pl-a', Name: 'Inn A', Lat: '35.00000', Lng: '135.00000' },
      { ID: 'pl-b', Name: 'Lookout', Lat: '35.10000', Lng: '135.20000' },
      { ID: 'pl-c', Name: 'Ridge', Lat: '35.40000', Lng: '135.40000' },
    ]),
  }
}

const etagOf = (body: string) => `"${crypto.createHash('sha256').update(body).digest('base64url').slice(0, 16)}"`

type Saved = Record<string, Leg & { from?: string; to?: string }>

const route = (duration = 600, distance = 12_300, coordinates: [number, number][] = [[135, 35], [135.05, 35.025], [135.1, 35.05]]) =>
  new Response(JSON.stringify({ routes: [{ duration, distance, geometry: { coordinates } }] }))

const untilAbort = (signal: AbortSignal | null | undefined) => new Promise<never>((_resolve, reject) => {
  if (!signal) {
    reject(new Error('missing signal'))
    return
  }
  if (signal.aborted) {
    reject(signal.reason)
    return
  }
  signal.addEventListener('abort', () => reject(signal.reason), { once: true })
})

const clean: { dir: string; store: Store }[] = []

afterEach(() => {
  for (const c of clean) {
    c.store.close()
    fs.rmSync(c.dir, { recursive: true, force: true })
  }
  clean.length = 0
})

function harness(fetchMs = 20_000, respond?: (url: string, init: RequestInit | undefined, n: number) => Promise<Response> | Response) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tandem-lines-'))
  const store = new Store(':memory:')
  clean.push({ dir, store })
  const doc = buildDoc(TRIP, '', raw(), AT)
  store.putTrip(TRIP, doc.settings, doc.tabs, AT)
  const hits: { url: string; init?: RequestInit }[] = []
  const fetcher = (async (url: string, init?: RequestInit) => {
    hits.push({ url, init })
    return respond ? respond(url, init, hits.length) : route()
  }) as typeof fetch
  const lines = new LineBuilder(store, dir, fetcher, 0, 0, fetchMs)
  const file = path.join(dir, `${TRIP}.json`)
  const saved = () => JSON.parse(fs.readFileSync(file, 'utf8')) as Saved
  return { store, lines, hits, file, saved }
}

describe('simplify', () => {
  it('returns a short line unchanged', () => {
    expect(simplify([])).toEqual([])
    expect(simplify([[1, 2]])).toEqual([[1, 2]])
    expect(simplify([[0, 0], [1, 1]])).toEqual([[0, 0], [1, 1]])
  })

  it('keeps both ends and drops points that sit on the line', () => {
    const line: [number, number][] = [[0, 0], [1, 0.00001], [2, -0.00001], [4, 0]]
    expect(simplify(line)).toEqual([[0, 0], [4, 0]])
  })

  it('keeps a corner and a bump past the tolerance, and drops one on the boundary', () => {
    expect(simplify([[0, 0], [1, 0], [1, 1]])).toEqual([[0, 0], [1, 0], [1, 1]])
    expect(simplify([[0, 0], [2, 0.00015], [4, 0]])).toEqual([[0, 0], [4, 0]])
    expect(simplify([[0, 0], [2, 0.00016], [4, 0]])).toEqual([[0, 0], [2, 0.00016], [4, 0]])
  })

  it('uses a caller tolerance when one is given', () => {
    const bump: [number, number][] = [[0, 0], [2, 0.0001], [4, 0]]
    expect(simplify(bump)).toEqual([[0, 0], [4, 0]])
    expect(simplify(bump, 0.00005)).toEqual(bump)
  })
})

describe('LineBuilder.read', () => {
  it('returns null when the trip is missing', () => {
    const { lines } = harness()
    expect(lines.read('missing')).toBeNull()
    expect(lines.read(TRIP)).toEqual({ body: '{}', etag: etagOf('{}') })
  })

  it('reads saved legs and changes the etag only when the file changes', () => {
    const { lines, file } = harness()
    const first = lines.read(TRIP)!
    const body = JSON.stringify({ 'pl-a>pl-b': { coords: [[135, 35]], minutes: 10, km: 12.3, from: '135.00000,35.00000', to: '135.20000,35.10000' } })
    fs.writeFileSync(file, body)
    const saved = lines.read(TRIP)!
    expect(saved.body).toBe(body)
    expect(saved.etag).toBe(etagOf(body))
    expect(saved.etag).not.toBe(first.etag)
    fs.writeFileSync(file, body)
    expect(lines.read(TRIP)!.etag).toBe(saved.etag)
    fs.writeFileSync(file, '{}')
    expect(lines.read(TRIP)).toEqual(first)
  })
})

describe('LineBuilder.build', () => {
  it('fetches each distinct leg once and keeps a leg whose ends have not moved', async () => {
    const { store, lines, hits, saved } = harness()
    const trip = parseTrip(store.getDoc(TRIP, AT)!)
    const keys = [...tripLegs(trip), ...optionLegs(trip)].map((l) => l.key)
    expect(keys.length).toBeGreaterThan(new Set(keys).size)

    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await lines.build(TRIP)
      expect(spy).not.toHaveBeenCalled()
    } finally {
      spy.mockRestore()
    }
    expect(hits).toHaveLength(new Set(keys).size)
    expect(hits[0].url).toBe(`${ROUTER}/135.00000,35.00000;135.20000,35.10000?overview=full&geometries=geojson`)
    expect(new Headers(hits[0].init?.headers).get('user-agent')).toBe('Tandem trip app (personal use)')
    expect(hits[0].init?.signal).toBeInstanceOf(AbortSignal)
    expect(hits[0].init?.signal?.aborted).toBe(false)

    const body = saved()
    expect(Object.keys(body).sort()).toEqual([...new Set(keys)].sort())
    expect(body['pl-a>pl-b']).toMatchObject({
      coords: [[135, 35], [135.1, 35.05]],
      minutes: 10,
      km: 12.3,
      from: '135.00000,35.00000',
      to: '135.20000,35.10000',
    })
    const etag = lines.read(TRIP)!.etag
    expect(etag).toBe(etagOf(JSON.stringify(body)))

    await lines.build(TRIP)
    expect(hits).toHaveLength(new Set(keys).size)
    expect(lines.read(TRIP)!.etag).toBe(etag)
  })

  it('refetches only the legs whose coordinates moved', async () => {
    const { store, lines, hits, saved } = harness(20_000, (_url, _init, n) => route(n * 60, n * 1_000))
    await lines.build(TRIP)
    const before = saved()
    const calls = hits.length
    store.applyChanges(TRIP, 'Sam', [{
      op: 'set', id: 'c', tripId: TRIP, tab: 'Places', rowId: 'pl-b', column: 'Lat',
      newValue: '36.00000', oldValue: '35.10000', at: '2027-04-02T00:00:00Z',
    }])
    await lines.build(TRIP)
    const fresh = hits.slice(calls)
    expect(fresh).toHaveLength(2)
    expect(fresh.every((h) => h.url.includes('135.20000,36.00000'))).toBe(true)
    const after = saved()
    expect(after['pl-c>pl-a']).toEqual(before['pl-c>pl-a'])
    expect(after['pl-a>pl-b'].minutes).not.toBe(before['pl-a>pl-b'].minutes)
    expect(after['pl-a>pl-b'].to).toBe('135.20000,36.00000')
    expect(after['pl-b>pl-c'].from).toBe('135.20000,36.00000')
    expect(lines.read(TRIP)!.etag).not.toBe(etagOf(JSON.stringify(before)))
  })

  it('drops a leg when OSRM is not ok, and tries that leg again later', async () => {
    const fail = `${ROUTER}/135.00000,35.00000;135.20000,35.10000?overview=full&geometries=geojson`
    let live = false
    const { lines, hits, saved } = harness(20_000, (url) => (!live && url === fail ? new Response('no', { status: 502 }) : route()))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await lines.build(TRIP)
      const misses = hits.filter((h) => h.url === fail)
      expect(spy.mock.calls).toEqual(misses.map(() => ['lines', TRIP, 'Inn A (pl-a) to Lookout (pl-b)', 'OSRM said 502']))
    } finally {
      spy.mockRestore()
    }
    expect(saved()['pl-a>pl-b']).toBeUndefined()
    expect(saved()['pl-b>pl-c']).toMatchObject({ minutes: 10 })
    // A miss is not stored, so the same key is asked for again in that build.
    expect(hits.filter((h) => h.url === fail).length).toBeGreaterThan(1)
    live = true
    const calls = hits.length
    await lines.build(TRIP)
    expect(hits.slice(calls).map((h) => h.url)).toEqual([fail])
    expect(saved()['pl-a>pl-b']).toMatchObject({ minutes: 10, from: '135.00000,35.00000' })
  })

  it('drops a leg when the route list is empty, and tries that leg again later', async () => {
    const empty = `${ROUTER}/135.20000,35.10000;135.40000,35.40000?overview=full&geometries=geojson`
    let live = false
    const { lines, hits, saved } = harness(20_000, (url) => (
      !live && url === empty ? new Response(JSON.stringify({ routes: [] })) : route()
    ))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await lines.build(TRIP)
      const misses = hits.filter((h) => h.url === empty)
      expect(spy.mock.calls).toEqual(misses.map(() => ['lines', TRIP, 'Lookout (pl-b) to Ridge (pl-c)', 'OSRM returned no route']))
    } finally {
      spy.mockRestore()
    }
    expect(saved()['pl-b>pl-c']).toBeUndefined()
    expect(Object.keys(saved())).toContain('pl-a>pl-b')
    live = true
    const calls = hits.length
    await lines.build(TRIP)
    expect(hits.slice(calls).map((h) => h.url)).toEqual([empty])
    expect(saved()['pl-b>pl-c']).toMatchObject({ km: 12.3 })
  })

  it('clears the build after a fetch failure so the next one can run', async () => {
    let down = true
    const { lines, hits, saved } = harness(20_000, () => {
      if (down) {
        down = false
        throw new Error('upstream down')
      }
      return route()
    })
    await expect(lines.build(TRIP)).rejects.toThrow('upstream down')
    expect(hits).toHaveLength(1)
    await lines.build(TRIP)
    expect(hits.length).toBeGreaterThan(1)
    expect(Object.keys(saved()).length).toBeGreaterThan(0)
  })

  it('aborts a hung fetch and clears the build so later legs can be saved', async () => {
    const { lines, hits, saved } = harness(30, async (_url, init, n) => {
      if (n === 2) await untilAbort(init?.signal)
      return route()
    })
    await expect(lines.build(TRIP)).rejects.toMatchObject({ name: 'TimeoutError' })
    expect(hits).toHaveLength(2)
    expect(hits[1].init?.signal?.aborted).toBe(true)
    expect(Object.keys(saved())).toEqual(['pl-a>pl-b'])

    await lines.build(TRIP)
    expect(hits.length).toBeGreaterThan(2)
    expect(saved()['pl-a>pl-b']).toMatchObject({ minutes: 10 })
    expect(saved()['pl-b>pl-c']).toMatchObject({ minutes: 10 })
    expect(saved()['pl-c>pl-a']).toMatchObject({ minutes: 10 })
  })

  it('names the trip when a background build fails', async () => {
    const { lines } = harness(20_000, () => { throw new Error('upstream down') })
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      lines.schedule(TRIP)
      await vi.waitFor(() => expect(spy).toHaveBeenCalledWith('lines', TRIP, 'build failed:', 'upstream down'))
    } finally {
      spy.mockRestore()
    }
  })
})
