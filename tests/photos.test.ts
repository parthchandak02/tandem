import dns from 'node:dns/promises'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GooglePhotos, listingPhotos, privateAddress, publicUrl, savePhotos } from '../server/photos'
import { Store } from '../server/store'

const PUBLIC_HOST = 'photos.example.test'
const BIG_JPG = new Uint8Array(2500).fill(0xff)

let dir: string

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tandem-photos-'))
  vi.spyOn(dns, 'lookup').mockImplementation((async (host: string) => {
    if (host === PUBLIC_HOST || host === 'cdn.example.test') {
      return [{ address: '93.184.216.34', family: 4 }]
    }
    if (host === 'mixed.example.test') {
      return [
        { address: '93.184.216.34', family: 4 },
        { address: '127.0.0.1', family: 4 },
      ]
    }
    if (host === 'empty.example.test') return []
    throw new Error(`unexpected lookup: ${String(host)}`)
  }) as unknown as typeof dns.lookup)
})

afterEach(() => {
  vi.restoreAllMocks()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('privateAddress', () => {
  it('flags private, loopback, link-local, CGNAT, and multicast IPv4 addresses', () => {
    for (const ip of [
      '10.0.0.1',
      '127.0.0.1',
      '0.0.0.0',
      '169.254.169.254',
      '172.16.0.1',
      '172.31.255.254',
      '192.168.1.10',
      '100.64.0.1',
      '100.127.255.254',
      '224.0.0.1',
      '255.255.255.255',
    ]) {
      expect(privateAddress(ip), ip).toBe(true)
    }
  })

  it('allows public IPv4 addresses right outside private ranges', () => {
    for (const ip of ['8.8.8.8', '172.15.255.254', '172.32.0.1', '192.169.1.1', '100.63.255.254', '100.128.0.1']) {
      expect(privateAddress(ip), ip).toBe(false)
    }
  })

  it('flags private IPv6 and IPv4-mapped IPv6 addresses, while allowing public IPv6', () => {
    for (const ip of ['::1', '::', 'fc00::1', 'FD12:3456::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:10.0.0.5']) {
      expect(privateAddress(ip), ip).toBe(true)
    }
    expect(privateAddress('2606:4700:4700::1111')).toBe(false)
    expect(privateAddress('::ffff:8.8.8.8')).toBe(false)
  })
})

describe('publicUrl', () => {
  it('rejects malformed URLs, non-HTTPS protocols, credentials, and local hostnames', async () => {
    for (const raw of [
      'not a url',
      'http://photos.example.test/a.jpg',
      'file:///etc/passwd',
      'https://user:pass@photos.example.test/a.jpg',
      'https://user@photos.example.test/a.jpg',
      'https://localhost/a.jpg',
      'https://nas.local/a.jpg',
      'https://metadata.google.internal/computeMetadata/v1/',
    ]) {
      expect(await publicUrl(raw), raw).toBeNull()
    }
  })

  it('rejects private IP literals and hostnames resolving to any private IP', async () => {
    for (const raw of [
      'https://127.0.0.1/a.jpg',
      'https://169.254.169.254/latest',
      'https://[::1]/a.jpg',
      'https://[fe80::1]/a.jpg',
      'https://mixed.example.test/a.jpg',
      'https://empty.example.test/a.jpg',
    ]) {
      expect(await publicUrl(raw), raw).toBeNull()
    }
  })

  it('accepts public IP literals and hostnames resolving only to public IPs', async () => {
    expect((await publicUrl('https://8.8.8.8/a.jpg'))?.href).toBe('https://8.8.8.8/a.jpg')
    expect((await publicUrl('https://[2606:4700:4700::1111]/a.jpg'))?.href).toBe('https://[2606:4700:4700::1111]/a.jpg')
    expect((await publicUrl(`https://${PUBLIC_HOST}/stay.jpg`))?.href).toBe(`https://${PUBLIC_HOST}/stay.jpg`)
  })
})

describe('savePhotos', () => {
  it('downloads valid images, hashes filenames, and sanitizes the row ID', async () => {
    const fetcher: typeof fetch = async () =>
      new Response(BIG_JPG, { status: 200, headers: { 'content-type': 'image/jpeg; charset=binary' } })

    const out = await savePhotos(dir, '../st-0001!', [`https://${PUBLIC_HOST}/room.jpg`], fetcher)
    expect(out.skipped).toEqual([])
    expect(out.saved).toHaveLength(1)
    expect(out.saved[0]).toMatch(/^\/photos\/options\/st-0001-[0-9a-f]{10}\.jpg$/)

    const diskPath = path.join(dir, out.saved[0].slice(1))
    expect(fs.readFileSync(diskPath)).toEqual(Buffer.from(BIG_JPG))
  })

  it('follows safe HTTPS redirects and blocks redirects to private or non-HTTPS targets', async () => {
    const calls: string[] = []
    const fetcher: typeof fetch = async (input) => {
      const url = String(input)
      calls.push(url)
      if (url.endsWith('/start')) return new Response(null, { status: 302, headers: { location: '/next' } })
      if (url.endsWith('/next')) return new Response(BIG_JPG, { status: 200, headers: { 'content-type': 'image/webp' } })
      if (url.endsWith('/ssrf')) return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/secret.jpg' } })
      if (url.endsWith('/loop')) return new Response(null, { status: 302, headers: { location: `https://${PUBLIC_HOST}/loop` } })
      return new Response(null, { status: 404 })
    }

    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const out = await savePhotos(
        dir,
        'st-0002',
        [`https://${PUBLIC_HOST}/start`, `https://${PUBLIC_HOST}/ssrf`, `https://${PUBLIC_HOST}/loop`],
        fetcher,
      )
      expect(out.saved).toHaveLength(1)
      expect(out.saved[0]).toMatch(/\.webp$/)
      expect(out.skipped).toEqual([`https://${PUBLIC_HOST}/ssrf`, `https://${PUBLIC_HOST}/loop`])
      expect(calls).not.toContain('http://127.0.0.1/secret.jpg')
      expect(spy.mock.calls).toEqual([
        ['photos', 'save', 'st-0002', `https://${PUBLIC_HOST}/ssrf`, 'blocked or invalid URL'],
        ['photos', 'save', 'st-0002', `https://${PUBLIC_HOST}/loop`, 'too many redirects'],
      ])
    } finally {
      spy.mockRestore()
    }
  })

  it('skips non-images, tiny files, oversized files, errors, and caps at 8 URLs while logging each reason', async () => {
    const fetcher: typeof fetch = async (input) => {
      const url = String(input)
      if (url.endsWith('/html')) return new Response('<html>hi</html>', { status: 200, headers: { 'content-type': 'text/html' } })
      if (url.endsWith('/tiny')) return new Response(new Uint8Array(500), { status: 200, headers: { 'content-type': 'image/png' } })
      if (url.endsWith('/huge')) return new Response(new Uint8Array(8 * 1024 * 1024 + 1), { status: 200, headers: { 'content-type': 'image/png' } })
      if (url.endsWith('/throw')) throw new Error('network error')
      return new Response(BIG_JPG, { status: 200, headers: { 'content-type': 'image/png' } })
    }

    const urls = [
      `https://${PUBLIC_HOST}/html`,
      `https://${PUBLIC_HOST}/tiny`,
      `https://${PUBLIC_HOST}/huge`,
      `https://${PUBLIC_HOST}/throw`,
      `https://${PUBLIC_HOST}/5.png`,
      `https://${PUBLIC_HOST}/6.png`,
      `https://${PUBLIC_HOST}/7.png`,
      `https://${PUBLIC_HOST}/8.png`,
      `https://${PUBLIC_HOST}/9.png`,
    ]
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const out = await savePhotos(dir, 'st-0003', urls, fetcher)
      expect(out.saved).toHaveLength(4)
      expect(out.skipped).toHaveLength(4)
      expect(out.skipped).not.toContain(`https://${PUBLIC_HOST}/9.png`)
      expect(spy.mock.calls).toEqual([
        ['photos', 'save', 'st-0003', `https://${PUBLIC_HOST}/html`, 'unsupported content-type text/html'],
        ['photos', 'save', 'st-0003', `https://${PUBLIC_HOST}/tiny`, 'too small (500 bytes)'],
        ['photos', 'save', 'st-0003', `https://${PUBLIC_HOST}/huge`, `too large (${8 * 1024 * 1024 + 1} bytes)`],
        ['photos', 'save', 'st-0003', `https://${PUBLIC_HOST}/throw`, 'network error'],
      ])
    } finally {
      spy.mockRestore()
    }
  })

  it('logs HTTP errors and strips credentials, query and fragment from logged URLs when skipping photos', async () => {
    const fetcher: typeof fetch = async () => new Response('forbidden', { status: 403 })
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const credUrl = `https://user:secret@${PUBLIC_HOST}/private.jpg`
      const notFound = `https://${PUBLIC_HOST}/403.jpg`
      const tokenUrl = `https://${PUBLIC_HOST}/signed.jpg?token=secret&guest=Sam#secret`
      const out = await savePhotos(dir, 'st-0004', [credUrl, notFound, tokenUrl, 'not a url secret'], fetcher)
      expect(out.saved).toEqual([])
      expect(out.skipped).toEqual([credUrl, notFound, tokenUrl, 'not a url secret'])
      expect(spy.mock.calls).toEqual([
        ['photos', 'save', 'st-0004', `https://${PUBLIC_HOST}/private.jpg`, 'blocked or invalid URL'],
        ['photos', 'save', 'st-0004', notFound, 'HTTP 403'],
        ['photos', 'save', 'st-0004', `https://${PUBLIC_HOST}/signed.jpg`, 'HTTP 403'],
        ['photos', 'save', 'st-0004', '<invalid url>', 'blocked or invalid URL'],
      ])
      expect(JSON.stringify(spy.mock.calls)).not.toContain('secret')
    } finally {
      spy.mockRestore()
    }
  })
})

describe('listingPhotos', () => {
  it('extracts and resolves HTTPS meta and JSON-LD images while dropping insecure URLs', async () => {
    const html = `<!doctype html><html><head>
      <meta property="og:image" content="/hero.jpg?w=800&amp;q=90">
      <meta property="og:image:secure_url" content="https://cdn.example.test/secure.webp">
      <meta name="twitter:image" content="http://insecure.example.test/nope.jpg">
      <script type="application/ld+json">{ invalid json }</script>
      <script type="application/ld+json">{
        "@type": "Hotel",
        "image": [
          "https://cdn.example.test/ld1.jpg",
          { "@type": "ImageObject", "url": "/ld2.png" },
          "https://cdn.example.test/secure.webp"
        ]
      }</script>
    </head></html>`
    const fetcher: typeof fetch = async () =>
      new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })

    const found = await listingPhotos(`https://${PUBLIC_HOST}/stays/kyoto`, fetcher)
    expect(found).toEqual([
      `https://${PUBLIC_HOST}/hero.jpg?w=800&q=90`,
      'https://cdn.example.test/secure.webp',
      'https://cdn.example.test/ld1.jpg',
      `https://${PUBLIC_HOST}/ld2.png`,
    ])
  })

  it('returns empty and logs the reason for private links, non-HTML responses, HTTP errors, and network failures', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } }))
      .mockResolvedValueOnce(new Response('denied', { status: 403 }))
      .mockRejectedValueOnce(new Error('timeout'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(await listingPhotos('http://127.0.0.1/listing', fetcher)).toEqual([])
      expect(fetcher).not.toHaveBeenCalled()
      expect(await listingPhotos(`https://${PUBLIC_HOST}/api`, fetcher)).toEqual([])
      expect(await listingPhotos(`https://${PUBLIC_HOST}/blocked`, fetcher)).toEqual([])
      expect(await listingPhotos(`https://${PUBLIC_HOST}/timeout`, fetcher)).toEqual([])
      expect(spy.mock.calls).toEqual([
        ['photos', 'listing', 'http://127.0.0.1/listing', 'blocked or invalid URL'],
        ['photos', 'listing', `https://${PUBLIC_HOST}/api`, 'unexpected content-type application/json'],
        ['photos', 'listing', `https://${PUBLIC_HOST}/blocked`, 'HTTP 403'],
        ['photos', 'listing', `https://${PUBLIC_HOST}/timeout`, 'timeout'],
      ])
    } finally {
      spy.mockRestore()
    }
  })
})

describe('GooglePhotos', () => {
  it('is disabled without a key and rejects invalid photo resource names in media()', async () => {
    const store = new Store(':memory:')
    const fetcher = vi.fn<typeof fetch>()
    const off = new GooglePhotos(store, undefined, fetcher)
    expect(off.enabled).toBe(false)
    expect(await off.find('Gion')).toEqual([])
    expect(await off.media('places/p1/photos/ph1')).toBeNull()

    const on = new GooglePhotos(store, 'secret-key', fetcher)
    expect(on.enabled).toBe(true)
    expect(await on.media('places/p1/photos/ph1?evil=1')).toBeNull()
    expect(await on.media('../secret')).toBeNull()
    expect(fetcher).not.toHaveBeenCalled()
    store.close()
  })

  it('caches the Google Place ID in Store KV and proxies valid media with clamped width', async () => {
    const store = new Store(':memory:')
    const requests: { url: string; init?: RequestInit }[] = []
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input)
      requests.push({ url, init })
      if (url.endsWith('/places:searchText')) {
        return new Response(JSON.stringify({ places: [{ id: 'place-kyoto-1' }] }), { status: 200 })
      }
      if (url.endsWith('/places/place-kyoto-1')) {
        return new Response(
          JSON.stringify({
            photos: [
              { name: 'places/place-kyoto-1/photos/ph-1', authorAttributions: [{ displayName: 'Aki' }] },
              { name: 'places/place-kyoto-1/photos/ph-2' },
            ],
          }),
          { status: 200 },
        )
      }
      if (url.includes('/media?')) {
        return new Response(BIG_JPG, { status: 200, headers: { 'content-type': 'image/jpeg' } })
      }
      return new Response(null, { status: 404 })
    }

    const google = new GooglePhotos(store, 'test-api-key', fetcher)
    const first = await google.find('Hotel Gion', { lat: 35.0, lng: 135.7 })
    expect(first).toEqual([
      { name: 'places/place-kyoto-1/photos/ph-1', credit: 'Aki' },
      { name: 'places/place-kyoto-1/photos/ph-2', credit: 'Google' },
    ])
    expect(store.getKv('google-place:hotel gion')).toBe('place-kyoto-1')
    expect(requests[0].url).toBe('https://places.googleapis.com/v1/places:searchText')
    expect(JSON.parse(String(requests[0].init?.body))).toMatchObject({
      textQuery: 'Hotel Gion',
      locationBias: { circle: { center: { latitude: 35.0, longitude: 135.7 }, radius: 20_000 } },
    })

    // Second lookup for the same query reuses the cached placeId and skips searchText.
    const second = await google.find('hotel gion')
    expect(second).toHaveLength(2)
    expect(requests.filter((r) => r.url.endsWith('/places:searchText'))).toHaveLength(1)

    const media = await google.media('places/place-kyoto-1/photos/ph-1', 5000)
    expect(media?.status).toBe(200)
    expect(requests.at(-1)?.url).toBe(
      'https://places.googleapis.com/v1/places/place-kyoto-1/photos/ph-1/media?maxWidthPx=1600&key=test-api-key',
    )

    const smallMedia = await google.media('places/place-kyoto-1/photos/ph-1', 50)
    expect(smallMedia?.status).toBe(200)
    expect(requests.at(-1)?.url).toBe(
      'https://places.googleapis.com/v1/places/place-kyoto-1/photos/ph-1/media?maxWidthPx=200&key=test-api-key',
    )
    store.close()
  })

  it('returns empty or null when Google Places returns no results or errors', async () => {
    const store = new Store(':memory:')
    const fetcher: typeof fetch = async (input) => {
      const url = String(input)
      if (url.endsWith('/places:searchText')) return new Response(JSON.stringify({ places: [] }), { status: 200 })
      return new Response(null, { status: 502 })
    }
    const google = new GooglePhotos(store, 'test-api-key', fetcher)
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(await google.find('Nowhere')).toEqual([])
      expect(spy).not.toHaveBeenCalled()
      expect(await google.media('places/p1/photos/ph1')).toBeNull()
      expect(spy).toHaveBeenCalledWith('google-photos', 'media', 'places/p1/photos/ph1', 'HTTP 502')
    } finally {
      spy.mockRestore()
    }
    store.close()
  })

  it('names the Google Places call that failed', async () => {
    const store = new Store(':memory:')
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const searchFail = new GooglePhotos(store, 'test-api-key', async () => new Response(null, { status: 503 }))
      expect(await searchFail.find('Hotel Gion')).toEqual([])
      expect(spy).toHaveBeenCalledWith('google-photos', 'search', 'Hotel Gion', 'HTTP 503')

      spy.mockClear()
      store.putKv('google-place:hotel gion', 'place-kyoto-1')
      const photosFail = new GooglePhotos(store, 'test-api-key', async () => new Response(null, { status: 502 }))
      expect(await photosFail.find('Hotel Gion')).toEqual([])
      expect(spy).toHaveBeenCalledWith('google-photos', 'photos', 'place-kyoto-1', 'HTTP 502')
    } finally {
      spy.mockRestore()
    }
    store.close()
  })
})
