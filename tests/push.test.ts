import { beforeEach, describe, expect, it, vi } from 'vitest'
import { sampleRaw } from '../sample/sample-trip'
import { buildDoc } from '../shared/doc'
import { zonedInstant } from '../shared/time'
import { PushService, type PushMessage } from '../server/push'
import { Store } from '../server/store'
import { createApi } from '../server/app'

let store: Store
let sent: { endpoint: string; message: PushMessage }[]
let gone: Set<string>
let push: PushService
const sub = (who: string, endpoint: string, zone = 'America/Los_Angeles') =>
  store.putPushSub({ endpoint, who, zone, sub: { endpoint, keys: { p256dh: 'k', auth: 'a' } } })

beforeEach(() => {
  store = new Store(':memory:')
  const d = buildDoc('sample', '', sampleRaw(), '2027-01-01T00:00:00Z')
  store.putTrip('sample', d.settings, d.tabs, '2027-01-01T00:00:00Z')
  sent = []
  gone = new Set()
  push = new PushService(store, null, null, async (s, message) => {
    if (gone.has(s.endpoint)) throw Object.assign(new Error('gone'), { statusCode: 410 })
    sent.push({ endpoint: s.endpoint, message })
  })
})

const nineAm = zonedInstant('2027-03-01', 9 * 60 + 5, 'America/Los_Angeles')

describe('sending reminders', () => {
  it('sends each reminder once per phone', async () => {
    sub('Alex', 'https://web.push.apple.com/a')
    expect(await push.run(nineAm)).toBeGreaterThan(0)
    expect(sent.map((s) => s.message.title)).toContain('2 bookings due today')
    const count = sent.length
    await push.run(nineAm + 5 * 60_000)
    expect(sent.length).toBe(count)
  })

  it('respects what a person turned off', async () => {
    sub('Alex', 'https://web.push.apple.com/a')
    store.putPerson({ ...store.person('Alex'), alerts: { ...store.person('Alex').alerts, book: false } }, '2027-01-01T00:00:00Z')
    await push.run(nineAm)
    expect(sent.some((s) => s.message.tag.startsWith('book:'))).toBe(false)
  })

  it('skips a reminder that is hours stale', async () => {
    sub('Alex', 'https://web.push.apple.com/a')
    await push.run(nineAm + 7 * 3_600_000)
    expect(sent.some((s) => s.message.tag === 'book:2027-03-01:0')).toBe(false)
  })

  it('forgets a phone that turned notifications off', async () => {
    sub('Alex', 'https://web.push.apple.com/gone')
    gone.add('https://web.push.apple.com/gone')
    await push.run(nineAm)
    expect(store.pushSubs()).toHaveLength(0)
  })

  it('logs who and which reminder when delivery fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    push = new PushService(store, null, null, async () => {
      throw Object.assign(new Error('upstream'), { statusCode: 500 })
    })
    try {
      sub('Alex', 'https://web.push.apple.com/a')
      expect(await push.run(nineAm)).toBe(0)
      expect(spy.mock.calls).toContainEqual(['push', 'Alex', 'book:2027-03-01:0', 'delivery failed: HTTP 500'])
      expect(store.pushSubs()).toHaveLength(1)
    } finally {
      spy.mockRestore()
    }
  })

  it('logs the error message when delivery fails without a status', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    push = new PushService(store, null, null, async () => {
      throw new Error('network down')
    })
    try {
      sub('Alex', 'https://web.push.apple.com/a')
      expect(await push.run(nineAm)).toBe(0)
      expect(spy.mock.calls).toContainEqual(['push', 'Alex', 'book:2027-03-01:0', 'delivery failed: network down'])
    } finally {
      spy.mockRestore()
    }
  })

  it('tells the other traveller when someone books', async () => {
    sub('Alex', 'https://web.push.apple.com/a')
    sub('Sam', 'https://web.push.apple.com/s')
    await push.onChanges('sample', 'Claude for Sam', [{ op: 'set', id: 'x', tripId: 'sample', tab: 'Bookings', rowId: 'bk-0003', column: 'Booked', newValue: 'TRUE', oldValue: 'FALSE', at: '' }])
    expect(sent).toEqual([{ endpoint: 'https://web.push.apple.com/a', message: expect.objectContaining({ title: 'Sam booked Hotel Kyoto Sample' }) }])
  })
})

describe('the push and upload routes', () => {
  it('accepts a real push address and refuses anything else', async () => {
    const api = createApi(store, undefined, { push, vapidPublic: 'PUB' })
    const post = (body: unknown) => api.request('/push/subscribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    expect((await post({ who: 'Alex', zone: 'Asia/Tokyo', sub: { endpoint: 'https://web.push.apple.com/x', keys: { p256dh: 'k', auth: 'a' } } })).status).toBe(200)
    expect((await post({ who: 'Alex', zone: 'Asia/Tokyo', sub: { endpoint: 'https://evil.example/x', keys: { p256dh: 'k', auth: 'a' } } })).status).toBe(400)
    expect((await post({ who: 'Alex', zone: 'Not/AZone', sub: { endpoint: 'https://web.push.apple.com/y', keys: { p256dh: 'k', auth: 'a' } } })).status).toBe(400)
    expect(store.pushSubs().map((s) => s.zone)).toEqual(['Asia/Tokyo'])
    expect(await (await api.request('/push/key')).json()).toEqual({ key: 'PUB' })
  })

  it('stores a PDF upload and refuses other file types', async () => {
    const fs = await import('node:fs')
    const os = await import('node:os')
    const path = await import('node:path')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tandem-files-'))
    const api = createApi(store, undefined, { filesDir: dir })
    const upload = (file: File) => {
      const form = new FormData()
      form.append('file', file)
      return api.request('/trips/sample/files', { method: 'POST', body: form })
    }
    const ok = await upload(new File(['%PDF-1.4'], 'Hotel booking.pdf', { type: 'application/pdf' }))
    const body = (await ok.json()) as { file: string; fileName: string }
    expect(body.fileName).toBe('Hotel booking.pdf')
    expect(body.file).toMatch(/^\/files\/sample\/[0-9a-f]{16}\.pdf$/)
    expect(fs.readFileSync(path.join(dir, body.file.replace('/files/', ''))).toString()).toBe('%PDF-1.4')
    expect((await upload(new File(['x'], 'run.html', { type: 'text/html' }))).status).toBe(415)
    fs.rmSync(dir, { recursive: true })
  })
})
