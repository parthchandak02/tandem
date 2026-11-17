import { describe, expect, it } from 'vitest'
import type { Alert } from '../shared/alerts'
import { blankPerson } from '../shared/people'
import type { Problem } from '../shared/validate'
import {
  dayDetail,
  firstOf,
  fitJson,
  fullRow,
  rowsById,
  sectionRows,
  tripOverview,
} from '../server/tripView'
import { setCell, trip } from './helpers'

const extras = () => ({
  people: trip().travellers.map((n) => blankPerson(n)),
  problems: [] as Problem[],
  alerts: [] as Alert[],
})

describe('fullRow', () => {
  it('drops empty fields and audit stamps, and counts photos', () => {
    expect(fullRow({
      id: 'it-1',
      plan: 'Tea',
      notes: '',
      link: null,
      updatedAt: '2027-01-01T00:00:00Z',
      updatedBy: 'Alex',
      tags: [],
      research: { photos: ['a.jpg', 'b.jpg'], tip: 'Socks', empty: '' },
    })).toEqual({
      id: 'it-1',
      plan: 'Tea',
      research: { photos: 2, tip: 'Socks' },
    })
  })
})

describe('fitJson', () => {
  it('leaves a small payload alone', () => {
    const value = { items: [{ id: 1 }, { id: 2 }] }
    expect(fitJson(value, 10_000)).toEqual(value)
  })

  it('trims the longest list until the JSON fits and says what was cut', () => {
    const value = {
      short: [{ n: 1 }],
      long: Array.from({ length: 40 }, (_, i) => ({ i, pad: 'x'.repeat(80) })),
    }
    const out = fitJson(value, 1500)
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(1500)
    expect((out.long as unknown[]).length).toBeLessThan(40)
    expect(out.cut).toMatch(/long: \d+ of 40/)
    expect(out.short).toEqual([{ n: 1 }])
  })
})

describe('firstOf', () => {
  it('keeps the head and counts what was left out', () => {
    expect(firstOf([1, 2, 3, 4], 2)).toEqual({ shown: [1, 2], more: 2 })
    expect(firstOf([1], 5)).toEqual({ shown: [1], more: 0 })
  })
})

describe('tripOverview', () => {
  it('names the trip, every plan id, and booked state for linked bookings', () => {
    const text = tripOverview(trip(), extras())
    expect(text).toContain('# Sample: Kyoto and Hakone (sample)')
    expect(text).toContain('it-0005')
    expect(text).toContain('bk-0001 Not booked')
    expect(text).toContain('st-0001')
    expect(text).toContain('fl-0001')
    expect(text).toContain('More: get_trip with day')
  })

  it('marks a booking as Booked once the sheet says so', () => {
    const t = trip((raw) => setCell(raw, 'Bookings', 'bk-0001', 'Booked', 'TRUE'))
    expect(tripOverview(t, extras())).toContain('bk-0001 Booked')
  })
})

describe('dayDetail', () => {
  it('returns the day\'s plans, the night\'s stays, and the bookings they use', () => {
    const detail = dayDetail(trip(), 2)
    expect(detail.day).toMatchObject({ id: 'dy-0002', day: 2 })
    expect(detail.items.map((i) => (i as { id: string }).id)).toContain('it-0005')
    expect(detail.stays.map((s) => (s as { id: string }).id)).toContain('st-0001')
    expect(detail.bookings.map((b) => (b as { id: string }).id)).toEqual(
      expect.arrayContaining(['bk-0002', 'bk-0003']),
    )
    expect((detail.day as { photo?: string }).photo).toBeUndefined()
    expect((detail.day as { route?: string[] }).route).toContain('Gion')
  })
})

describe('rowsById', () => {
  it('returns full rows and lists ids that are missing', () => {
    const { rows, missing } = rowsById(trip(), ['it-0005', 'bk-0002', 'missing-id'])
    expect(rows.map((r) => r.id)).toEqual(['it-0005', 'bk-0002'])
    expect(rows[0]).toMatchObject({ plan: 'Tea ceremony in Gion' })
    expect(rows[0]).not.toHaveProperty('updatedAt')
    expect(missing).toEqual(['missing-id'])
  })
})

describe('sectionRows', () => {
  it('returns every row in the named sections, without day photos', () => {
    const out = sectionRows(trip(), ['flights', 'days'])
    expect((out.flights as { id: string }[]).map((f) => f.id)).toEqual(['fl-0001', 'fl-0002'])
    const day = (out.days as Record<string, unknown>[]).find((d) => d.id === 'dy-0001')!
    expect(day).toHaveProperty('route')
    expect(day).not.toHaveProperty('photo')
    expect(day).not.toHaveProperty('photoCredit')
  })
})
