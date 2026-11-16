// Road shapes for the map. Each leg is fetched once and saved; only new or moved legs go back out.
// Uses the public OSRM server, so it stays one request at a time and keeps what it already has.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { optionLegs, tripLegs, type Leg, type Lines } from '../shared/map'
import { parseTrip, type Place } from '../shared/trip'
import type { Store } from './store'

type Saved = Lines & Record<string, Leg & { from?: string; to?: string }>

const ROUTER = 'https://router.project-osrm.org/route/v1/driving'
const WAIT_MS = 1100
/** A stalled OSRM call must not hold a trip's build open. */
const FETCH_MS = 20_000

/** Douglas-Peucker: keeps a road's shape and drops the points you could never see. */
export function simplify(points: [number, number][], tolerance = 0.00015): [number, number][] {
  if (points.length < 3) return points
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const stack: [number, number][] = [[0, points.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    const [ax, ay] = points[a]
    const [bx, by] = points[b]
    const len = Math.hypot(bx - ax, by - ay) || 1e-12
    let far = -1
    let most = tolerance
    for (let i = a + 1; i < b; i++) {
      const [x, y] = points[i]
      const d = Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / len
      if (d > most) {
        most = d
        far = i
      }
    }
    if (far >= 0) {
      keep[far] = 1
      stack.push([a, far], [far, b])
    }
  }
  return points.filter((_, i) => keep[i])
}

const spot = (p: Place) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`

export class LineBuilder {
  private waiting = new Map<string, ReturnType<typeof setTimeout>>()
  private running = new Set<string>()

  constructor(private store: Store, private dir: string, private fetcher: typeof fetch = fetch, private debounceMs = 4000, private waitMs = WAIT_MS, private fetchMs = FETCH_MS) {
    fs.mkdirSync(dir, { recursive: true })
  }

  private file = (tripId: string) => path.join(this.dir, `${path.basename(tripId)}.json`)

  read(tripId: string): { etag: string; body: string } | null {
    if (this.store.version(tripId) === null) return null
    const body = fs.existsSync(this.file(tripId)) ? fs.readFileSync(this.file(tripId), 'utf8') : '{}'
    return { etag: `"${crypto.createHash('sha256').update(body).digest('base64url').slice(0, 16)}"`, body }
  }

  /** Edits arrive in bursts, so wait for them to settle before looking for new legs. */
  schedule(tripId: string) {
    clearTimeout(this.waiting.get(tripId))
    this.waiting.set(tripId, setTimeout(() => {
      this.waiting.delete(tripId)
      void this.build(tripId).catch((e) => console.error('lines', tripId, 'build failed:', e instanceof Error ? e.message : String(e)))
    }, this.debounceMs))
  }

  async build(tripId: string): Promise<void> {
    if (this.running.has(tripId)) return this.schedule(tripId)
    const doc = this.store.getDoc(tripId, new Date().toISOString())
    if (!doc) return
    this.running.add(tripId)
    try {
      const before = JSON.parse(this.read(tripId)?.body ?? '{}') as Saved
      const next: Saved = {}
      const trip = parseTrip(doc)
      for (const { key, from, to } of [...tripLegs(trip), ...optionLegs(trip)]) {
        if (next[key]) continue
        const old = before[key]
        if (old && old.from === spot(from) && old.to === spot(to)) {
          next[key] = old
          continue
        }
        const leg = await this.fetchLeg(tripId, from, to)
        if (leg) next[key] = { ...leg, from: spot(from), to: spot(to) }
        // Saved as it goes, so a restart never repeats the legs already fetched.
        fs.writeFileSync(this.file(tripId), JSON.stringify({ ...before, ...next }))
        await new Promise((r) => setTimeout(r, this.waitMs))
      }
      fs.writeFileSync(this.file(tripId), JSON.stringify(next))
    } finally {
      this.running.delete(tripId)
    }
  }

  private async fetchLeg(tripId: string, a: Place, b: Place): Promise<Leg | null> {
    const res = await this.fetcher(`${ROUTER}/${spot(a)};${spot(b)}?overview=full&geometries=geojson`, {
      headers: { 'User-Agent': 'Tandem trip app (personal use)' },
      signal: AbortSignal.timeout(this.fetchMs),
    })
    const ends = `${a.name} (${a.id}) to ${b.name} (${b.id})`
    if (!res.ok) {
      console.error('lines', tripId, ends, `OSRM said ${res.status}`)
      return null
    }
    const body = (await res.json()) as { routes?: { duration: number; distance: number; geometry: { coordinates: [number, number][] } }[] }
    const route = body.routes?.[0]
    if (!route) {
      console.error('lines', tripId, ends, 'OSRM returned no route')
      return null
    }
    return {
      coords: simplify(route.geometry.coordinates).map(([x, y]) => [+x.toFixed(5), +y.toFixed(5)]),
      minutes: Math.round(route.duration / 60),
      km: Math.round(route.distance / 100) / 10,
    }
  }
}

