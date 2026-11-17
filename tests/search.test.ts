import { describe, expect, test } from 'vitest'
import { search } from '../shared/search'
import { setCell, trip } from './helpers'

const titles = (q: string, t = trip()) => search(t, q).map((h) => h.title)
const groups = (q: string, t = trip()) => [...new Set(search(t, q).map((h) => h.group))]

describe('search', () => {
  test('empty query finds nothing', () => {
    expect(search(trip(), '   ')).toEqual([])
  })

  test('every word must match, in any order and any field', () => {
    expect(titles('summit fushimi')).toContain('Fushimi Inari to the summit')
    expect(titles('fushimi skydiving')).toEqual([])
  })

  test('accents and case do not matter', () => {
    const t = trip((raw) => setCell(raw, 'Itinerary', 'it-0006', 'Plan', 'Kaikōura whale watch'))
    expect(titles('KAIKOURA', t)).toContain('Kaikōura whale watch')
  })

  test('a small typo still matches, but short words must be exact', () => {
    expect(titles('fushmi')).toContain('Fushimi Inari to the summit')
    expect(titles('shinkansn')).toContain('Shinkansen to Odawara, bus to Hakone')
    expect(titles('tex')).not.toContain('Tea ceremony in Gion')
  })

  test('a word still being typed matches the start of a word', () => {
    expect(titles('shinka')).toContain('Shinkansen to Odawara, bus to Hakone')
  })

  test('title matches come before matches only in notes', () => {
    const t = trip((raw) => setCell(raw, 'Itinerary', 'it-0006', 'Notes', 'Bring the tea flask'))
    const plan = search(t, 'tea').filter((h) => h.group === 'Plan').map((h) => h.title)
    expect(plan[0]).toBe('Tea ceremony in Gion')
    expect(plan).toContain('Riverside stroll')
  })

  test('a match in notes says where it was found', () => {
    const hit = search(trip(), 'socks').find((h) => h.title === 'Tea ceremony in Gion')
    expect(hit?.snippet).toBe('Wear socks.')
  })

  test('finds stays by amenities, pros, cons and reviews', () => {
    const t = trip((raw) => {
      setCell(raw, 'Stays', 'st-0003', 'Amenities', 'Hot tub, Breakfast')
      setCell(raw, 'Stays', 'st-0002', 'Cons', 'Thin walls | No lift')
      setCell(raw, 'Stays', 'st-0001', 'Reviews', 'Guests love the quiet garden.')
    })
    expect(titles('hot tub', t)).toContain('Hakone Ryokan Sample')
    expect(titles('thin walls', t)).toContain('Backup Inn')
    expect(titles('garden', t)).toContain('Hotel Kyoto Sample')
  })

  test('finds flights by seat and booking reference, and plans by their booking code', () => {
    const t = trip((raw) => {
      setCell(raw, 'Flights', 'fl-0001', 'Seat', '42K')
      setCell(raw, 'Bookings', 'bk-0001', 'Confirmation', '55QHT2')
      setCell(raw, 'Flights', 'fl-0002', 'Booking ID', 'bk-0001')
    })
    expect(titles('42k', t)).toEqual(['ZZ101 SEA to KIX'])
    expect(groups('55qht2', t)).toEqual(expect.arrayContaining(['Bookings', 'Flights']))
  })

  test('covers days, spending, documents and deleted things', () => {
    expect(groups('hakone')).toEqual(expect.arrayContaining(['Days', 'Plan', 'Stays', 'Places']))
    expect(search(trip(), 'nishiki snacks')[0].group).toBe('Spending')
    expect(search(trip(), 'nishiki snacks')[0].target).toEqual({ to: 'row', hash: 'Money', rowId: 'ex-0001' })
    expect(search(trip(), 'confirmation kyoto').some((h) => h.group === 'Documents' && h.target.to === 'doc')).toBe(true)
    const gone = trip((raw) => setCell(raw, 'Wishlist', 'wi-0002', 'Deleted', 'TRUE'))
    const del = search(gone, 'skydiving')
    expect(del.map((h) => h.group)).toEqual(['Deleted'])
    expect(del[0].target).toMatchObject({ to: 'row', hash: 'Lists/Deleted' })
  })

  test('results jump to the row they came from', () => {
    const stay = search(trip(), 'backup inn')[0]
    expect(stay.target).toEqual({ to: 'row', hash: 'Lists/Stays', rowId: 'st-0002' })
    const day = search(trip(), 'temples tofu')[0]
    expect(day.target).toEqual({ to: 'day', day: 2 })
  })

  test('a booking opens on its stay card when it is a stay, else in its list group', () => {
    const stayBooking = search(trip(), 'hotel kyoto sample').find((h) => h.group === 'Bookings')!
    expect(stayBooking.target).toEqual({ to: 'row', hash: 'Lists/Stays', rowId: 'st-0001' })
    const activity = search(trip(), 'tea ceremony').find((h) => h.group === 'Bookings')!
    expect(activity.target).toEqual({ to: 'row', hash: 'Lists/Activities', rowId: 'bk-0002' })
  })

  test('near spellings drop out once something matches exactly', () => {
    const t = trip((raw) => setCell(raw, 'Itinerary', 'it-0006', 'Plan', 'Hostel check-in'))
    expect(titles('hotel', t)).not.toContain('Hostel check-in')
    expect(titles('hostl', t)).toContain('Hostel check-in')
  })

  test('words found together as typed beat the same words apart', () => {
    const t = trip((raw) => {
      setCell(raw, 'Stays', 'st-0003', 'Amenities', 'Hot tub')
      setCell(raw, 'Itinerary', 'it-0006', 'Notes', 'Hot springs, then a tub of ice cream')
    })
    const hits = search(t, 'hot tub')
    expect(hits[0].title).toBe('Hakone Ryokan Sample')
  })

  test('short words match the start of a word only', () => {
    const t = trip((raw) => setCell(raw, 'Itinerary', 'it-0006', 'Notes', 'Take photos'))
    expect(titles('hot', t)).not.toContain('Riverside stroll')
    expect(titles('photo', t)).toContain('Riverside stroll')
  })

  test('a stay matched only by a con says so', () => {
    const t = trip((raw) => setCell(raw, 'Stays', 'st-0002', 'Cons', 'No hot tub'))
    const hit = search(t, 'hot tub').find((h) => h.title === 'Backup Inn')
    expect(hit?.tone).toBe('con')
  })

  test('the group with the best match comes first', () => {
    expect(search(trip(), 'skydiving')[0].group).toBe('Ideas')
    expect(search(trip(), 'passports')[0].group).toBe('Checklist')
  })
})
