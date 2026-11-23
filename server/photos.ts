// Photos for options: stays, activities and other bookings. Saved on the Mac's disk next to the day
// photos so they load fast and work offline, and served behind the site password like the rest.
// Google Places photos fill gaps live when a key is set; Google doesn't allow keeping them.
import crypto from 'node:crypto'
import dns from 'node:dns/promises'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import type { Store } from './store'

const MAX_BYTES = 8 * 1024 * 1024
const MAX_PHOTOS = 8
const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' }
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'

/** Only public web addresses: the server never fetches anything on its own network. */
export async function publicUrl(raw: string): Promise<URL | null> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null
  const addresses = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true }).catch(() => [])
  if (!addresses.length || addresses.some((a) => privateAddress(a.address))) return null
  return url
}

export function privateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number)
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
  }
  const v6 = ip.toLowerCase()
  if (v6.startsWith('::ffff:')) return privateAddress(v6.slice(7))
  return v6 === '::1' || v6 === '::' || v6.startsWith('fc') || v6.startsWith('fd') || v6.startsWith('fe80')
}

type FetchResult = { res: Response; reason?: never } | { res?: never; reason: string }

function safeLogUrl(raw: string): string {
  try {
    const u = new URL(raw)
    // Log only origin and path: credentials, query and fragment can hold tokens or guest details.
    u.username = ''
    u.password = ''
    u.search = ''
    u.hash = ''
    return u.toString()
  } catch {
    return '<invalid url>'
  }
}

async function fetchPublic(raw: string, accept: string, fetcher: typeof fetch): Promise<FetchResult> {
  // Redirects are followed by hand, so every hop is checked, not only the first.
  let current = raw
  for (let hop = 0; hop < 4; hop++) {
    const url = await publicUrl(current)
    if (!url) return { reason: 'blocked or invalid URL' }
    const res = await fetcher(url, { redirect: 'manual', headers: { 'User-Agent': UA, Accept: accept }, signal: AbortSignal.timeout(15_000) })
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      current = new URL(res.headers.get('location')!, url).toString()
      continue
    }
    return res.ok ? { res } : { reason: `HTTP ${res.status}` }
  }
  return { reason: 'too many redirects' }
}

/** Downloads images and returns the paths they're served at. Anything that isn't an image is skipped. */
export async function savePhotos(dataDir: string, rowId: string, urls: string[], fetcher: typeof fetch = fetch): Promise<{ saved: string[]; skipped: string[] }> {
  const dir = path.join(dataDir, 'photos', 'options')
  fs.mkdirSync(dir, { recursive: true })
  const saved: string[] = []
  const skipped: string[] = []
  const safeId = rowId.replace(/[^a-z0-9-]/gi, '')
  for (const raw of urls.slice(0, MAX_PHOTOS)) {
    const loggedUrl = safeLogUrl(raw)
    try {
      const out = await fetchPublic(raw, 'image/avif,image/webp,image/jpeg,image/png', fetcher)
      if (!out.res) {
        console.error('photos', 'save', rowId, loggedUrl, out.reason)
        skipped.push(raw)
        continue
      }
      const contentType = (out.res.headers.get('content-type') ?? '').split(';')[0].trim()
      const ext = TYPES[contentType]
      if (!ext) {
        console.error('photos', 'save', rowId, loggedUrl, contentType ? `unsupported content-type ${contentType}` : 'missing content-type')
        skipped.push(raw)
        continue
      }
      const body = Buffer.from(await out.res.arrayBuffer())
      if (body.length < 2_000 || body.length > MAX_BYTES) {
        console.error('photos', 'save', rowId, loggedUrl, `${body.length < 2_000 ? 'too small' : 'too large'} (${body.length} bytes)`)
        skipped.push(raw)
        continue
      }
      // A new picture gets a new name, because phones keep old photos cached.
      const name = `${safeId}-${crypto.createHash('sha256').update(body).digest('hex').slice(0, 10)}.${ext}`
      fs.writeFileSync(path.join(dir, name), body)
      saved.push(`/photos/options/${name}`)
    } catch (e) {
      console.error('photos', 'save', rowId, loggedUrl, e instanceof Error ? e.message : String(e))
      skipped.push(raw)
    }
  }
  return { saved, skipped }
}

/** Photo addresses a listing page offers for sharing: its preview image and any listed in its data. */
export async function listingPhotos(link: string, fetcher: typeof fetch = fetch): Promise<string[]> {
  const loggedLink = safeLogUrl(link)
  let html: string
  try {
    const out = await fetchPublic(link, 'text/html', fetcher)
    if (!out.res) {
      console.error('photos', 'listing', loggedLink, out.reason)
      return []
    }
    const contentType = out.res.headers.get('content-type') ?? ''
    if (!contentType.includes('html')) {
      console.error('photos', 'listing', loggedLink, contentType ? `unexpected content-type ${contentType}` : 'missing content-type')
      return []
    }
    html = (await out.res.text()).slice(0, 2_000_000)
  } catch (e) {
    console.error('photos', 'listing', loggedLink, e instanceof Error ? e.message : String(e))
    return []
  }
  const found = new Set<string>()
  const add = (u: string) => {
    try {
      found.add(new URL(u.replace(/&amp;/g, '&'), link).toString())
    } catch { /* not an address */ }
  }
  for (const m of html.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["'][^>]*>/gi)) {
    const c = m[0].match(/content=["']([^"']+)["']/i)
    if (c) add(c[1])
  }
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (v: unknown): void => {
        if (Array.isArray(v)) return v.forEach(walk)
        if (v && typeof v === 'object') {
          for (const [k, x] of Object.entries(v)) {
            if (k === 'image') (Array.isArray(x) ? x : [x]).forEach((i) => typeof i === 'string' ? add(i) : i && typeof i === 'object' && 'url' in i && typeof i.url === 'string' && add(i.url))
            else walk(x)
          }
        }
      }
      walk(JSON.parse(m[1]))
    } catch { /* broken data on the page */ }
  }
  return [...found].filter((u) => u.startsWith('https://')).slice(0, MAX_PHOTOS)
}

/** Live photos from Google Places, for options with none saved. Only the place ID is kept, as Google asks. */
export class GooglePhotos {
  constructor(private store: Store, private key: string | undefined, private fetcher: typeof fetch = fetch) {}

  get enabled() {
    return !!this.key
  }

  async find(query: string, near?: { lat: number; lng: number }): Promise<{ name: string; credit: string }[]> {
    if (!this.key) return []
    const cacheKey = `google-place:${query.toLowerCase()}`
    let placeId = this.store.getKv<string>(cacheKey)
    if (!placeId) {
      const res = await this.fetcher('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': this.key, 'X-Goog-FieldMask': 'places.id' },
        body: JSON.stringify({ textQuery: query, maxResultCount: 1, ...(near ? { locationBias: { circle: { center: { latitude: near.lat, longitude: near.lng }, radius: 20_000 } } } : {}) }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!res.ok) {
        console.error('google-photos', 'search', query, `HTTP ${res.status}`)
        return []
      }
      placeId = ((await res.json()) as { places?: { id: string }[] }).places?.[0]?.id ?? ''
      if (!placeId) return []
      this.store.putKv(cacheKey, placeId)
    }
    const res = await this.fetcher(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
      headers: { 'X-Goog-Api-Key': this.key, 'X-Goog-FieldMask': 'photos' },
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) {
      console.error('google-photos', 'photos', placeId, `HTTP ${res.status}`)
      return []
    }
    const body = (await res.json()) as { photos?: { name: string; authorAttributions?: { displayName?: string }[] }[] }
    return (body.photos ?? []).slice(0, 6).map((p) => ({ name: p.name, credit: p.authorAttributions?.[0]?.displayName ?? 'Google' }))
  }

  /** Streams one photo through the server, so the key never reaches the phone. */
  async media(name: string, width = 900): Promise<Response | null> {
    if (!this.key || !/^places\/[\w-]+\/photos\/[\w-]+$/.test(name)) return null
    const res = await this.fetcher(`https://places.googleapis.com/v1/${name}/media?maxWidthPx=${Math.min(Math.max(width, 200), 1600)}&key=${this.key}`, { signal: AbortSignal.timeout(15_000) })
    if (!res.ok) {
      console.error('google-photos', 'media', name, `HTTP ${res.status}`)
      return null
    }
    return res
  }
}
