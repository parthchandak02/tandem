import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildDoc } from '../shared/doc'
import { autoMode, dayStops, directionsUrl, driveTime, flightArcs, pinForDirections, stayDirectionsUrl, stayOnSavedMap, tripLegs, tripPins } from '../shared/map'
import { parseMapLink } from '../shared/maplink'
import { flightSearch } from '../shared/links'
import { parseTrip } from '../shared/trip'
import { sampleRaw } from '../sample/sample-trip'
import { createApi } from '../server/app'
import { LineBuilder, simplify } from '../server/lines'
import { Store } from '../server/store'

const trip = () => parseTrip(buildDoc('sample', '', sampleRaw(), '2027-01-01T00:00:00Z'))

describe('modes', () => {
  it('plans until the trip starts, then becomes the trip', () => {
    expect(autoMode(trip(), Date.parse('2027-04-01T00:00:00Z'))).toBe('plan')
    expect(autoMode(trip(), Date.parse('2027-04-10T12:00:00Z'))).toBe('trip')
  })
})

describe('route', () => {
  it('runs through the day in order and skips repeated stops', () => {
    expect(dayStops(trip(), 2).map((p) => p.id)).toEqual(['pl-fushimi', 'pl-gion'])
  })
  it('drops places with no coordinates', () => {
    const raw = sampleRaw()
    const rows = raw.Places!
    const latAt = rows[0].indexOf('Lat')
    rows.find((r) => r[0] === 'pl-gion')![latAt] = ''
    const t = parseTrip(buildDoc('sample', '', raw, '2027-01-01T00:00:00Z'))
    expect(t.places.map((p) => p.id)).not.toContain('pl-gion')
    expect(dayStops(t, 2).map((p) => p.id)).toEqual(['pl-fushimi'])
  })
  it('keeps the first day each pin appears and its most urgent state', () => {
    const gion = tripPins(trip()).find((p) => p.place.id === 'pl-gion')!
    expect(gion.days).toEqual([1, 2])
    expect(gion.state).toBe('todo')
  })
  it('falls back to the pin for directions', () => {
    const t = trip()
    const item = { ...t.items.find((i) => i.placeId === 'pl-gion')!, mapsUrl: '' }
    expect(directionsUrl(t, item)).toContain('ll=35.0037,135.7788')
  })
  it('opens the maps app when there is signal', () => {
    expect(stayOnSavedMap(true)).toBe(false)
    expect(stayOnSavedMap(undefined)).toBe(false)
  })
  it('stays on the saved map when there is no signal', () => {
    expect(stayOnSavedMap(false)).toBe(true)
  })
  it('focuses the pin, or the day when the place has none', () => {
    const t = trip()
    expect(pinForDirections(t, 'pl-fushimi')).toBe('pl-fushimi')
    expect(pinForDirections(t, undefined)).toBeNull()
    expect(pinForDirections(t, 'missing')).toBeNull()
  })
  it('builds stay directions from its pin when known, else its address or town', () => {
    const t = trip()
    const stay = t.stays[0]
    expect(stayDirectionsUrl(t, stay)).toBe('https://maps.apple.com/?q=1%20Sample%20Street%2C%20Kyoto')
    expect(stayDirectionsUrl(t, { ...stay, placeId: 'pl-gion' })).toBe('https://maps.apple.com/?ll=35.0037,135.7788&q=Hotel%20Kyoto%20Sample')
  })
})

describe('simplify', () => {
  it('keeps both ends and drops points on a straight line', () => {
    const line: [number, number][] = [[0, 0], [1, 0.00001], [2, 0], [3, 1], [4, 0]]
    expect(simplify(line)).toEqual([[0, 0], [2, 0], [3, 1], [4, 0]])
  })
})

describe('line builder', () => {
  const setup = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tandem-lines-'))
    const store = new Store(':memory:')
    const doc = buildDoc('sample', '', sampleRaw(), '2027-01-01T00:00:00Z')
    store.putTrip('sample', doc.settings, doc.tabs, '2027-01-01T00:00:00Z')
    let calls = 0
    const fake = (async () => {
      calls++
      return new Response(JSON.stringify({ routes: [{ duration: 600, distance: 12_300, geometry: { coordinates: [[1, 2], [3, 4]] } }] }))
    }) as typeof fetch
    return { store, lines: new LineBuilder(store, dir, fake, 0, 0), count: () => calls }
  }

  it('fetches each leg once and refetches only a moved pin', async () => {
    const { store, lines, count } = setup()
    await lines.build('sample')
    const first = count()
    expect(first).toBeGreaterThan(0)
    await lines.build('sample')
    expect(count()).toBe(first)
    store.applyChanges('sample', 'Sam', [{ op: 'set', id: 'c', tripId: 'sample', tab: 'Places', rowId: 'pl-gion', column: 'Lat', newValue: '35.1', oldValue: '35.0037', at: '2027-01-02T00:00:00Z' }])
    await lines.build('sample')
    expect(count()).toBeGreaterThan(first)
  })

  it('serves saved lines with an etag', async () => {
    const { store, lines } = setup()
    await lines.build('sample')
    const api = createApi(store, lines)
    const res = await api.request('/trips/sample/lines')
    const body = (await res.json()) as Record<string, { minutes: number; km: number }>
    const leg = Object.values(body)[0]
    expect(leg.minutes).toBe(10)
    expect(leg.km).toBe(12.3)
    const again = await api.request('/trips/sample/lines', { headers: { 'If-None-Match': res.headers.get('etag')! } })
    expect(again.status).toBe(304)
  })

  it('keeps a trip with no legs quiet', () => {
    expect(tripLegs(trip()).every((l) => l.from.id !== l.to.id)).toBe(true)
  })
})

describe('flights', () => {
  it('turns each known route into a curve between its airports', () => {
    const arcs = flightArcs(trip())
    expect(arcs).toHaveLength(2)
    const arc = arcs[0]
    expect(arc.coords[0][0]).toBeCloseTo(-122.309, 2)
    expect(arc.coords.at(-1)![0]).toBeCloseTo(135.244 - 360, 2)
    expect(arc.day).toBe(0)
  })
  it('lifts off the straight line', () => {
    const arc = flightArcs(trip())[0]
    const line = (arc.coords[0][1] + arc.coords.at(-1)![1]) / 2
    expect(Math.abs(arc.middle[1] - line)).toBeGreaterThan(3)
  })
  it('skips an airport it does not know', () => {
    const t = trip()
    expect(flightArcs({ ...t, flights: t.flights.map((f) => ({ ...f, from: 'XXX' })) })).toEqual([])
  })
})

describe('map links', () => {
  it('reads a place link, preferring the place over the view', () => {
    const link = 'https://www.google.com/maps/place/Fergburger/@-45.03,168.6,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d-45.0316!4d168.6596'
    expect(parseMapLink(link)).toEqual({ lat: -45.0316, lng: 168.6596, name: 'Fergburger' })
  })
  it('reads a search and an Apple Maps link', () => {
    expect(parseMapLink('https://maps.google.com/?q=-44.69,169.13')).toMatchObject({ lat: -44.69, lng: 169.13 })
    expect(parseMapLink('https://maps.apple.com/?ll=-43.5,172.5&q=Hotel')).toMatchObject({ lat: -43.5, lng: 172.5 })
  })
  it('turns down other sites and links with no spot', () => {
    expect(parseMapLink('https://example.com/?q=-44.69,169.13')).toBeNull()
    expect(parseMapLink('https://www.google.com/maps/search/coffee')).toBeNull()
    expect(parseMapLink('not a link')).toBeNull()
  })
  it('still reads the spot when the link has a stray or non-UTF-8 percent sign', () => {
    // decodeURIComponent throws on these, which left the paste box silent with no pin and no error.
    expect(parseMapLink('https://www.google.com/maps/place/Caf%E9+Bonjour/@-43.53,172.63,17z')).toEqual({ lat: -43.53, lng: 172.63, name: 'Caf%E9 Bonjour' })
    expect(parseMapLink('https://maps.google.com/?q=-44.69,169.13&hl=100%')).toMatchObject({ lat: -44.69, lng: 169.13 })
    expect(parseMapLink('https://www.google.com/maps/search/50%off')).toBeNull()
  })
})

describe('drive times', () => {
  it('reads like a person would say it', () => {
    expect(driveTime(157)).toBe('2 h 37 min')
    expect(driveTime(120)).toBe('2 h')
    expect(driveTime(45)).toBe('45 min')
  })
})

describe('flight searches', () => {
  it('builds one search for a whole ticket in the formats that work', () => {
    const t = trip()
    const s = flightSearch(t, t.flights.filter((f) => f.id === 'fl-0001'))!
    expect(s.google).toBe('https://www.google.com/travel/flights?q=Flights%20to%20KIX%20from%20SEA%20on%202027-04-10%20oneway&hl=en&curr=' + t.homeCurrency)
    expect(s.kayak).toBe(`https://www.kayak.com/flights/SEA-KIX/2027-04-10/${t.travellers.length}adults?fs=airlines=ZZ`)
    expect(s.skyscanner).toContain('/transport/flights/sea/kix/270410/')
  })
  it('has nothing to build without a date', () => {
    const t = trip()
    expect(flightSearch(t, [{ ...t.flights[0], depart: '' }])).toBeNull()
  })
})
