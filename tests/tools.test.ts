// What Claude reads through the MCP tools stays small enough for a client to accept.
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { beforeEach, describe, expect, it } from 'vitest'
import { buildDoc } from '../shared/doc'
import type { Row } from '../shared/doc'
import { sampleRaw } from '../sample/sample-trip'
import { Store } from '../server/store'
import { createTools } from '../server/tools'
import { MAX_CHARS } from '../server/tripView'

const AT = '2027-01-01T00:00:00Z'
const long = (words: number) => Array.from({ length: words }, (_, i) => `word${i}`).join(' ')

/** The sample trip grown well past the NZ trip: 160 plans, 50 stays, 60 bookings, all with long text. */
function bigTrip(store: Store) {
  const doc = buildDoc('big', '', sampleRaw(), AT)
  const grow = (tab: 'Itinerary' | 'Stays' | 'Bookings', prefix: string, n: number, extra: Row) => {
    const base = doc.tabs[tab]
    for (let i = 0; base.length < n; i++) base.push({ ...base[i % base.length], ...extra, ID: `${prefix}-x${i}` })
    for (const r of base) Object.assign(r, extra)
  }
  grow('Itinerary', 'it', 160, { Notes: long(120), Link: 'https://example.com/a/very/long/booking/page?with=query&and=more', 'Plan B': long(20) })
  grow('Stays', 'st', 50, { Why: long(20), Reviews: long(25), Pros: 'One | Two | Three', Cons: 'Four | Five | Six', Tip: long(30), Photos: 'a.jpg b.jpg c.jpg d.jpg', Link: 'https://example.com/hotel?checkin=2027-01-23&checkout=2027-01-24&group_adults=2' })
  grow('Bookings', 'bk', 60, { Terms: long(60), Why: long(20), Reviews: long(25) })
  store.putTrip('big', doc.settings, doc.tabs, AT)
}

let client: Client
const call = async (name: string, args: Record<string, unknown>) => {
  const r = (await client.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean }
  return { text: r.content.map((c) => c.text).join(''), isError: r.isError }
}

beforeEach(async () => {
  const store = new Store(':memory:')
  bigTrip(store)
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createTools(store).connect(a)
  client = new Client({ name: 'test', version: '1' })
  await client.connect(b)
})

describe('get_trip', () => {
  it('gives a large trip as a short overview with every ID', async () => {
    const { text } = await call('get_trip', { trip_id: 'big' })
    expect(text.length).toBeLessThan(40_000)
    expect(text).toContain('it-x0 |')
    expect(text).toContain('st-x0 |')
    expect(text).toContain('bk-x0 |')
    expect(text).toContain('+notes')
    // Notes, research and terms wait for a request.
    expect(text).not.toContain('word100')
  })

  it('reads one day, some rows or a section in full', async () => {
    const day = JSON.parse((await call('get_trip', { trip_id: 'big', day: 1 })).text)
    expect(day.day.items.length).toBeGreaterThan(0)
    expect(day.day.items[0].notes).toContain('word100')
    const rows = JSON.parse((await call('get_trip', { trip_id: 'big', ids: ['st-x0', 'nope'] })).text)
    expect(rows.rows[0].research.reviews).toContain('word20')
    expect(rows.rows[0].research.photos).toBe(4)
    expect(rows.missing).toEqual(['nope'])
    const stays = JSON.parse((await call('get_trip', { trip_id: 'big', sections: ['stays'] })).text)
    expect(stays.stays).toHaveLength(50)
  })

  it('leaves rows out of a request that would still be too large, and says which', async () => {
    const { text } = await call('get_trip', { trip_id: 'big', sections: ['items', 'stays', 'bookings'] })
    expect(text.length).toBeLessThanOrEqual(MAX_CHARS)
    const out = JSON.parse(text)
    expect(out.cut).toMatch(/items: \d+ of 160/)
    expect(out.cut).toContain('Ask for fewer')
  })
})

describe('other reads stay under the budget', () => {
  it.each([
    ['check_trip', {}],
    ['next_bookings', { limit: 30 }],
    ['get_alerts', {}],
    ['get_weather', {}],
  ])('%s', async (name, args) => {
    const { text } = await call(name, { trip_id: 'big', ...args })
    expect(text.length).toBeLessThanOrEqual(MAX_CHARS)
  })
})

describe('capped', () => {
  it('cuts long text at a line and says how to ask for less', async () => {
    const { capped } = await import('../server/tripView')
    const out = capped(Array.from({ length: 5000 }, (_, i) => `line ${i}`).join('\n'), 'Ask for less.', 1000)
    expect(out.length).toBeLessThanOrEqual(1000)
    expect(out).toMatch(/line \d+\n\n\[Cut at \d+ of \d+ characters\. Ask for less\.\]$/)
  })
})
