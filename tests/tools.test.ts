// What Claude reads through the MCP tools stays small enough for a client to accept.
import dns from 'node:dns/promises'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDoc } from '../shared/doc'
import type { Row } from '../shared/doc'
import type { TripWeather } from '../shared/weather'
import { parseTrip } from '../shared/trip'
import { sampleRaw } from '../sample/sample-trip'
import { Store } from '../server/store'
import { createTools } from '../server/tools'
import { MAX_CHARS } from '../server/tripView'
import type { WeatherService } from '../server/weather'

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
const call = async (name: string, args: Record<string, unknown>, c: Client = client) => {
  const r = (await c.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean }
  // The first block is the answer; a trip answer also ends with a freshness line (when read, version).
  return { text: r.content[0]?.text ?? '', stamp: r.content.slice(1).map((x) => x.text).join('\n'), isError: r.isError }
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

async function openSample(services: { weather?: WeatherService; dataDir?: string } = {}) {
  const store = new Store(':memory:')
  const doc = buildDoc('sample', '', sampleRaw(), AT)
  store.putTrip('sample', doc.settings, doc.tabs, AT)
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createTools(store, undefined, 'https://tandem.test', services).connect(a)
  const c = new Client({ name: 'test', version: '1' })
  await c.connect(b)
  return { store, run: (name: string, args: Record<string, unknown> = {}) => call(name, args, c) }
}

describe('freshness', () => {
  it('every trip answer says when it was read, the version and the last change', async () => {
    const read = await call('get_trip', { trip_id: 'big', day: 1 })
    expect(read.stamp).toMatch(/^\[Read \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC, trip version \d+/)
    expect((await call('list_trips', {})).stamp).toBe('')
  })
  it('the version moves after a write, and the overview lists what changed', async () => {
    const before = Number((await call('get_trip', { trip_id: 'big', day: 1 })).stamp.match(/version (\d+)/)![1])
    const t = JSON.parse((await call('get_trip', { trip_id: 'big', day: 1 })).text)
    const item = t.day.plans?.[0] ?? t.day.items?.[0]
    const res = await call('update_item', { trip_id: 'big', item_id: item.ID ?? item.id, plan: 'Renamed plan', traveller: 'Sam' })
    expect(res.isError).toBeFalsy()
    const after = await call('get_trip', { trip_id: 'big' })
    expect(Number(after.stamp.match(/version (\d+)/)![1])).toBeGreaterThan(before)
    expect(after.stamp).toMatch(/last change .* by Claude for Sam|last change .* by Sam/)
    expect(after.stamp).toContain('Changed in the last 2 days')
  })
})

describe('clean bookings', () => {
  it('log_booking fills the fields and turns the Gmail link into one Open email document', async () => {
    const { store, run } = await openSample()
    const link = 'https://mail.google.com/mail/#all/18c0ffee1234'
    const out = await run('log_booking', { trip_id: 'sample', booking_id: 'bk-0001', traveller: 'Sam', confirmation: 'RYO-77', booked_via: 'Chase Travel', includes: '1 checked bag each', email_link: link })
    expect(out.isError).toBeFalsy()
    const doc = store.getDoc('sample', new Date().toISOString())!
    const row = doc.tabs.Bookings.find((r) => r.ID === 'bk-0001')!
    expect(row['Booked via']).toBe('Chase Travel')
    expect(row.Includes).toBe('1 checked bag each')
    expect(doc.tabs.Documents.filter((d) => d.Link === link)).toHaveLength(1)
    await run('update_booking', { trip_id: 'sample', booking_id: 'bk-0001', email_link: link })
    expect(store.getDoc('sample', new Date().toISOString())!.tabs.Documents.filter((d) => d.Link === link)).toHaveLength(1)
  })
})

describe('add_photos', () => {
  let dir: string
  afterEach(() => {
    vi.restoreAllMocks()
    if (dir) fs.rmSync(dir, { recursive: true, force: true })
  })

  it('rejects missing config, missing trip, non-stay/booking IDs, empty sources, and failed downloads', async () => {
    const noDir = await openSample()
    expect((await noDir.run('add_photos', { trip_id: 'sample', id: 'st-0001', urls: ['https://photos.example.test/a.jpg'], credit: 'Site' })).isError).toBe(true)

    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tandem-tool-photos-'))
    const { run } = await openSample({ dataDir: dir })
    expect((await run('add_photos', { trip_id: 'missing', id: 'st-0001', urls: ['https://photos.example.test/a.jpg'], credit: 'Site' })).isError).toBe(true)
    expect((await run('add_photos', { trip_id: 'sample', id: 'it-0001', urls: ['https://photos.example.test/a.jpg'], credit: 'Site' })).isError).toBe(true)
    expect((await run('add_photos', { trip_id: 'sample', id: 'st-0001', credit: 'Site' })).isError).toBe(true)

    vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as never)
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('tiny', { status: 200, headers: { 'content-type': 'image/jpeg' } }))
    const failed = await run('add_photos', { trip_id: 'sample', id: 'st-0001', urls: ['https://photos.example.test/bad.jpg'], credit: 'Site' })
    expect(failed.isError).toBe(true)
    expect(failed.text).toContain('None of those could be saved')
  })

  it('saves photos from urls and from_link, deduplicates, and replaces when asked', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tandem-tool-photos-'))
    const { store, run } = await openSample({ dataDir: dir })
    const imgA = new Uint8Array(2500).fill(1)
    const imgB = new Uint8Array(2500).fill(2)
    vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as never)
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const u = String(input)
      if (u.endsWith('/listing')) return new Response('<meta property="og:image" content="https://photos.example.test/b.png">', { status: 200, headers: { 'content-type': 'text/html' } })
      if (u.endsWith('/b.png')) return new Response(imgB, { status: 200, headers: { 'content-type': 'image/png' } })
      return new Response(imgA, { status: 200, headers: { 'content-type': 'image/jpeg' } })
    })

    const first = JSON.parse((await run('add_photos', { trip_id: 'sample', id: 'st-0001', urls: ['https://photos.example.test/a.jpg'], credit: 'Ryokan', traveller: 'Sam' })).text)
    expect(first).toMatchObject({ saved: 1, photos: 1, conflicts: 0 })
    const again = JSON.parse((await run('add_photos', { trip_id: 'sample', id: 'st-0001', urls: ['https://photos.example.test/a.jpg'], credit: 'Ryokan' })).text)
    expect(again.photos).toBe(1)

    await run('update_booking', { trip_id: 'sample', booking_id: 'bk-0002', link: 'https://photos.example.test/listing' })
    const fromLink = JSON.parse((await run('add_photos', { trip_id: 'sample', id: 'bk-0002', from_link: true, credit: 'Host' })).text)
    expect(fromLink).toMatchObject({ saved: 1, photos: 1 })
    const replaced = JSON.parse((await run('add_photos', { trip_id: 'sample', id: 'st-0001', urls: ['https://photos.example.test/b.png'], credit: 'New', replace: true })).text)
    expect(replaced.photos).toBe(1)
    const stay = store.getDoc('sample', AT)!.tabs.Stays.find((r) => r.ID === 'st-0001')!
    expect(stay.Photos).toMatch(/^\/photos\/options\/st-0001-[0-9a-f]{10}\.png$/)
    expect(stay['Photo credit']).toBe('New')
  })

  it('gives a place up to three photos, each with its own credit, and says when it is full', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tandem-tool-photos-'))
    const { store, run } = await openSample({ dataDir: dir })
    vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as never)
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => new Response(new Uint8Array(2500).fill(String(input).charCodeAt(String(input).length - 5)), { status: 200, headers: { 'content-type': 'image/jpeg' } }))
    const add = async (name: string, credit: string, replace?: boolean) => run('add_photos', { trip_id: 'sample', id: 'pl-gion', urls: [`https://photos.example.test/${name}.jpg`], credit, replace })
    const place = () => parseTrip(store.getDoc('sample', AT)!).places.find((p) => p.id === 'pl-gion')!

    await add('a', 'Ann, CC0')
    await add('b', 'Bo, CC BY 4.0')
    expect(JSON.parse((await add('c', 'Cy')).text)).toMatchObject({ saved: 1, photos: 3, conflicts: 0 })
    expect(place().photos!.map((p) => p.credit)).toEqual(['Ann, CC0', 'Bo, CC BY 4.0', 'Cy'])
    expect(place().photoCredit).toBe('Ann, CC0')
    expect((await add('d', 'Di')).text).toContain('already has 3 photos')
    await add('d', 'Di', true)
    expect(place().photos!.map((p) => p.credit)).toEqual(['Di'])
  })
})

describe('set_fields validation and normalization', () => {
  it('blocks protected columns, validates types, normalizes booleans/days, and keeps failed batches atomic', async () => {
    const { store, run } = await openSample()
    const cases: [string, Record<string, string>, string][] = [
      ['it-0002', { ID: 'it-9999' }, 'cannot be set'],
      ['it-0002', { Deleted: 'TRUE' }, 'use remove or restore'],
      ['dy-0001', { Day: 'Day 9' }, 'fixed by the trip dates'],
      ['it-0002', { Date: '04/12/2027' }, 'YYYY-MM-DD'],
      ['it-0002', { Start: '9:00' }, 'HH:MM'],
      ['it-0002', { 'Cost total': 'abc' }, 'must be a number'],
      ['it-0002', { Done: 'yes' }, 'TRUE or FALSE'],
      ['fl-0001', { Depart: '2027-04-10' }, 'YYYY-MM-DD HH:MM'],
      ['it-0002', { Day: '99' }, 'not in this trip'],
      ['it-9999', { Notes: 'hi' }, 'not found'],
    ]
    for (const [id, fields, msg] of cases) {
      const res = await run('set_fields', { trip_id: 'sample', edits: [{ id, fields }] })
      expect(res.isError, msg).toBe(true)
      expect(res.text).toContain(msg)
    }

    const mixed = await run('set_fields', { trip_id: 'sample', edits: [{ id: 'it-0002', fields: { Notes: 'should not save' } }, { id: 'it-0003', fields: { Start: 'bad' } }] })
    expect(mixed.isError).toBe(true)
    expect(store.getDoc('sample', AT)!.tabs.Itinerary.find((r) => r.ID === 'it-0002')!.Notes ?? '').toBe('')

    const ok = await run('set_fields', {
      trip_id: 'sample',
      edits: [{ id: 'it-0002', fields: { Day: 'Day 2', Done: 'true', Notes: '' } }],
    })
    expect(ok.isError).toBeFalsy()
    expect(store.getDoc('sample', AT)!.tabs.Itinerary.find((r) => r.ID === 'it-0002')).toMatchObject({ Day: 'Day 2', Date: '2027-04-12', Done: 'TRUE', Notes: '' })
  })
})

describe('booking workflow and remaining tools', () => {
  it('supports add_booking, take_over, stop_booking, alreadyBooked, and missing ID', async () => {
    const { store, run } = await openSample()
    const id = (await run('add_booking', {
      trip_id: 'sample', what: 'Kaiseki dinner', kind: 'Dining', book_by: '2027-03-10', priority: 'Now',
      cost_total: 24000, currency: 'JPY', item_ids: ['it-0005'], why: 'Special meal', pros: ['Seasonal menu'],
    })).text
    expect(store.getDoc('sample', AT)!.tabs.Bookings.find((r) => r.ID === id)).toMatchObject({ What: 'Kaiseki dinner', Booked: 'FALSE', 'Item IDs': 'it-0005', Pros: 'Seasonal menu' })

    await run('start_booking', { trip_id: 'sample', booking_id: id, traveller: 'Alex' })
    const taken = JSON.parse((await run('start_booking', { trip_id: 'sample', booking_id: id, traveller: 'Sam', take_over: true })).text)
    expect(taken.beingBookedBy).toBe('Sam')
    await run('stop_booking', { trip_id: 'sample', booking_id: id, traveller: 'Sam' })
    expect(store.getDoc('sample', AT)!.tabs.Bookings.find((r) => r.ID === id)!['Started by']).toBe('')

    await run('log_booking', { trip_id: 'sample', booking_id: id, traveller: 'Sam', confirmation: 'KAI1' })
    const already = JSON.parse((await run('start_booking', { trip_id: 'sample', booking_id: id, traveller: 'Alex' })).text)
    expect(already).toEqual({ alreadyBooked: true, bookedBy: 'Sam', confirmation: 'KAI1' })
    expect((await run('start_booking', { trip_id: 'sample', booking_id: 'bk-9999', traveller: 'Alex' })).isError).toBe(true)
  })

  it('covers list_trips, get_weather with data, update_stay, log_expense, add_checklist_item, ratings, remove_code, and error bounds', async () => {
    const savedWeather: TripWeather = {
      tripId: 'sample',
      fetchedAt: '2027-04-09T06:00:00Z',
      typicalYears: '2016 to 2025',
      days: { '2027-04-10': [{ date: '2027-04-10', name: 'Kyoto', kind: 'forecast', code: 0, high: 20, low: 11, rainChance: 10, rainMm: 0, wind: 8, gusts: 15, sunrise: '05:30', sunset: '18:25', uv: 5 }] },
    }
    const { store, run } = await openSample({ weather: { read: () => savedWeather } as unknown as WeatherService })

    const trips = JSON.parse((await run('list_trips')).text) as { id: string }[]
    expect(trips.map((t) => t.id)).toEqual(['sample'])

    const weatherOut = JSON.parse((await run('get_weather', { trip_id: 'sample' })).text)
    expect(weatherOut.days[0].readings[0].summary).toBe('20° / 11°, Clear')

    await run('update_stay', { trip_id: 'sample', stay_id: 'st-0001', amenities: ['Hot tub', 'Wifi'], refundable: true, cancel_by: '2027-04-01' })
    expect(store.getDoc('sample', AT)!.tabs.Stays.find((r) => r.ID === 'st-0001')).toMatchObject({ Amenities: 'Hot tub, Wifi', Refundable: 'TRUE', 'Cancel by': '2027-04-01' })

    const exId = (await run('log_expense', { trip_id: 'sample', date: '2027-04-12', description: 'Matcha', category: 'Food', amount: 1200, currency: 'JPY', paid_by: 'Alex', item_id: 'it-0005' })).text
    expect(store.getDoc('sample', AT)!.tabs.Expenses.find((r) => r.ID === exId)).toMatchObject({ Description: 'Matcha', Amount: '1200', 'Paid by': 'Alex' })

    const ckId = (await run('add_checklist_item', { trip_id: 'sample', task: 'Buy IC card', category: 'Transport', due: '2027-04-05' })).text
    expect(store.getDoc('sample', AT)!.tabs.Checklist.find((r) => r.ID === ckId)).toMatchObject({ Task: 'Buy IC card', Done: 'FALSE' })

    const packed = JSON.parse((await run('add_packing_items', { trip_id: 'sample', items: [{ item: 'Quick-dry tee', traveller: 'Sam', count: 5, group: 'Warm days', notes: 'Every day' }, { item: 'Dry bag', to_buy: true }] })).text)
    const packRows = () => store.getDoc('sample', AT)!.tabs.Checklist.filter((r) => packed.ids.includes(r.ID))
    expect(packRows()).toMatchObject([
      { Task: 'Quick-dry tee', Category: 'Packing', For: 'Sam', Count: '5', Group: 'Warm days', Notes: 'Every day', Done: 'FALSE' },
      { Task: 'Dry bag', For: '', Count: '1', Group: 'Gear', 'To buy': 'TRUE' },
    ])
    await run('update_checklist_item', { trip_id: 'sample', checklist_id: packed.ids[1], to_buy: false, count: 2, done: true })
    expect(packRows()[1]).toMatchObject({ 'To buy': 'FALSE', Count: '2', Done: 'TRUE', Task: 'Dry bag' })
    expect((await run('add_packing_items', { trip_id: 'sample', items: [{ item: 'Hat', traveller: 'Nobody' }] })).text).toContain('Nobody is not on this trip')

    await run('update_item', { trip_id: 'sample', item_id: 'it-0005', done: true, rating: 5, review: 'Memorable tea', traveller: 'Alex' })
    expect(store.getDoc('sample', AT)!.tabs.Itinerary.find((r) => r.ID === 'it-0005')).toMatchObject({ Done: 'TRUE', Rating: '5', Review: 'Memorable tea' })
    await run('update_item', { trip_id: 'sample', item_id: 'it-0005', rating: 0 })
    expect(store.getDoc('sample', AT)!.tabs.Itinerary.find((r) => r.ID === 'it-0005')!.Rating).toBe('')

    await run('update_traveller', { name: 'Alex', add_code: { label: 'AWD', code: 'D99' } })
    await run('update_traveller', { name: 'Alex', remove_code: 'D99' })
    expect(store.person('Alex').codes).toEqual([])

    const allWear = JSON.parse((await run('get_wear', { trip_id: 'sample' })).text)
    expect(allWear).toHaveLength(5)
    expect((await run('get_wear', { trip_id: 'sample', day: 99 })).isError).toBe(true)
    expect((await run('new_trip', { id: 'bad', name: 'Bad', travellers: ['A'], start_date: '2027-05-10', end_date: '2027-05-01', time_zone: 'UTC', home_currency: 'USD', local_currency: 'USD', fx_rate: 1 })).isError).toBe(true)
    expect((await run('update_trip', { trip_id: 'sample' })).isError).toBe(true)
  })
})
