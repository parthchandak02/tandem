import { describe, expect, test } from 'vitest'
import { MASK, redactDoc } from '../shared/redact'
import { parseTrip } from '../shared/trip'
import { doc } from './helpers'
import { sampleRaw } from '../sample/sample-trip'
import { COLUMNS, type DataTab } from '../shared/format'

const raw = () => {
  const r = sampleRaw()
  const set = (tab: DataTab, id: string, col: string, v: string) => { r[tab]!.find((x) => x[0] === id)![COLUMNS[tab].indexOf(col)] = v }
  set('Bookings', 'bk-0001', 'Confirmation', '77ZXK4')
  set('Bookings', 'bk-0001', 'Link', 'https://www.avis.com/en/reservation?awd_number=Z123456&pickup_day=3')
  set('Flights', 'fl-0001', 'Seat', '42K')
  set('Itinerary', 'it-0001', 'Notes', 'Booking ref 77ZXK4. Seats: Sam 19G, Parth 18G. Bags 2x23 kg. Call +64 3 123 4567 or a@b.co. NZ$345 each.')
  set('Stays', 'st-0001', 'Address', '1 Secret Lane, Kyoto')
  set('Stays', 'st-0001', 'Place ID', 'pl-gion')
  return r
}

describe('view-only redaction', () => {
  const before = doc(raw())
  const after = redactDoc(before, ['AVIS-DISCOUNT-9'])
  const t = parseTrip(after)
  const all = JSON.stringify(after)

  test('a confirmation that mentions a date or a count leaves every date alone', () => {
    const r = raw()
    r.Bookings!.find((x) => x[0] === 'bk-0001')![COLUMNS.Bookings.indexOf('Confirmation')] = 'Order 3817715 (2x Adult, 31 Jan 2027 10:00 AM)'
    const before = doc(r)
    const kept = parseTrip(redactDoc(before))
    const orig = parseTrip(before)
    expect(kept.days.map((d) => d.date)).toEqual(orig.days.map((d) => d.date))
    expect(JSON.stringify(redactDoc(before))).not.toContain('3817715')
  })

  test('booking codes are masked everywhere, including inside notes', () => {
    expect(all).not.toContain('77ZXK4')
    expect(t.bookings.find((b) => b.id === 'bk-0001')!.confirmation).toBe(MASK)
    expect(t.items.find((i) => i.id === 'it-0001')!.notes).toContain(`Booking ref ${MASK}`)
  })

  test('seats, phone numbers, emails and prices in notes are hidden', () => {
    const notes = t.items.find((i) => i.id === 'it-0001')!.notes
    expect(notes).not.toMatch(/19G|18G|123 4567|a@b\.co|345/)
    expect(t.flights.find((f) => f.id === 'fl-0001')!.seat).toBe('••')
  })

  test('links lose their query strings, and booking links, where bookings are managed, go entirely', () => {
    expect(all).not.toContain('Z123456')
    expect(t.bookings.every((b) => b.link === '')).toBe(true)
  })

  test('money, documents and addresses are gone, but the other rows still show', () => {
    expect(t.expenses).toEqual([])
    expect(t.items.every((i) => i.costTotal === null && i.costPerPerson === null)).toBe(true)
    expect(t.stays.every((s) => s.address === '' && s.total === null)).toBe(true)
    expect(parseTrip(before).documents.length).toBeGreaterThan(0)
    expect(t.documents).toEqual([])
    expect(all).not.toContain('Secret Lane')
  })

  test('where the travellers sleep moves to a point about 2 km away; other pins stay exact', () => {
    const b = parseTrip(before)
    const stayPlace = b.stays.find((s) => s.placeId)!.placeId
    const exact = b.places.find((p) => p.id === stayPlace)!
    const shown = t.places.find((p) => p.id === stayPlace)!
    expect(shown.lat).not.toBe(exact.lat)
    expect(Math.abs(shown.lat - exact.lat)).toBeLessThan(0.02)
    const other = b.places.find((p) => p.id !== stayPlace && !b.stays.some((s) => s.placeId === p.id))!
    expect(t.places.find((p) => p.id === other.id)!.lat).toBe(other.lat)
  })

  test('extra secrets such as discount codes are masked; dates and times stay intact', () => {
    const withCode = redactDoc(doc((() => { const r = raw(); r.Itinerary!.find((x) => x[0] === 'it-0002')![COLUMNS.Itinerary.indexOf('Notes')] = 'Use AVIS-DISCOUNT-9'; return r })()), ['AVIS-DISCOUNT-9'])
    expect(JSON.stringify(withCode)).not.toContain('AVIS-DISCOUNT-9')
    expect(t.flights.find((f) => f.id === 'fl-0001')!.depart).toBe(parseTrip(before).flights.find((f) => f.id === 'fl-0001')!.depart)
    expect(t.days.map((d) => d.date)).toEqual(parseTrip(before).days.map((d) => d.date))
  })

  test('a date written in notes is not wiped as if it were a phone number', () => {
    const r = sampleRaw()
    r.Itinerary!.find((x) => x[0] === 'it-0001')![COLUMNS.Itinerary.indexOf('Notes')] = 'Meet on 2027-04-10 at 09:30, backup 04-10-2027, or 10/04/2027. Call +64 3 123 4567 or (555) 123-4567.'
    const notes = parseTrip(redactDoc(doc(r))).items.find((i) => i.id === 'it-0001')!.notes
    expect(notes).toContain('2027-04-10')
    expect(notes).toContain('09:30')
    expect(notes).toContain('04-10-2027')
    expect(notes).toContain('10/04/2027')
    expect(notes).not.toMatch(/123 4567|123-4567/)
  })
})

describe('view-only redaction keeps ordinary words', () => {
  test('a word sitting next to a code is not masked, and other currencies are hidden', () => {
    const r = sampleRaw()
    const id = (tab: DataTab, rid: string, col: string, v: string) => { r[tab]!.find((x) => x[0] === rid)![COLUMNS[tab].indexOf(col)] = v }
    id('Bookings', 'bk-0001', 'Confirmation', 'Booking 77ZXK4')
    id('Itinerary', 'it-0001', 'Notes', 'Booking ref 77ZXK4. HKD 5,970 for both, or 400 SGD.')
    const notes = parseTrip(redactDoc(doc(r))).items.find((i) => i.id === 'it-0001')!.notes
    expect(notes).toContain(`Booking ref ${MASK}`)
    expect(notes).not.toMatch(/5,970|400 SGD/)
  })

  test('free text columns on Days (Weather note, Lunch, Dinner) are scrubbed', () => {
    const r = sampleRaw()
    const dayRow = r.Days!.find((x) => x[0] === 'dy-0001')!
    dayRow[COLUMNS.Days.indexOf('Weather note')] = 'Call +64 3 123 4567, email guide@example.com, ticket $120.'
    dayRow[COLUMNS.Days.indexOf('Lunch')] = 'Booked under 77ZXK4, $45 pp, call 555-234-5678.'
    dayRow[COLUMNS.Days.indexOf('Dinner')] = 'Seat 14A note, contact host@example.org.'
    const day = parseTrip(redactDoc(doc(r))).days.find((d) => d.id === 'dy-0001')!
    expect(day.weather).not.toContain('123 4567')
    expect(day.weather).not.toContain('guide@example.com')
    expect(day.weather).not.toContain('$120')
    expect(day.lunch).not.toContain('$45')
    expect(day.lunch).not.toContain('555-234-5678')
    expect(day.dinner).not.toContain('14A')
    expect(day.dinner).not.toContain('host@example.org')
  })

  test('packing lists and outfits never reach a guest', () => {
    const out = redactDoc(doc(sampleRaw()))
    expect(out.tabs.Checklist.map((r) => r.Task)).toEqual(['Passports valid'])
    expect(out.tabs.Outfits).toEqual([])
  })
})
