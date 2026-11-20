import { describe, expect, it } from 'vitest'
import { icsText, tripIcs } from '../shared/ics'
import { setCell, trip } from './helpers'

const AT = Date.UTC(2026, 10, 20, 12)
const unfold = (s: string) => s.replace(/\r\n /g, '')
const events = (s: string) => unfold(s).split('BEGIN:VEVENT').slice(1)
const event = (s: string, uid: string) => events(s).find((e) => e.includes(`UID:${uid}.`)) ?? ''

describe('calendar export', () => {
  it('puts NZ times on the right UTC day across the date line', () => {
    const t = trip((raw) => {
      raw.Trip!.find((r) => r[0] === 'Time zone')![1] = 'Pacific/Auckland'
      setCell(raw, 'Itinerary', 'it-0004', 'Status', 'Booked')
      setCell(raw, 'Itinerary', 'it-0004', 'Date', '2027-01-23')
    })
    const hike = event(tripIcs(t, AT), 'it-0004')
    // 8:00 on 23 Jan in Auckland (UTC+13 in summer) is 19:00 on 22 Jan in UTC; 11:00 is 22:00.
    expect(hike).toContain('DTSTART:20270122T190000Z')
    expect(hike).toContain('DTEND:20270122T220000Z')
  })

  it('times a flight in its departure zone', () => {
    const ics = tripIcs(trip(), AT)
    // ZZ101 leaves Seattle 22:30 local (UTC-7 in April).
    expect(event(ics, 'fl-0001')).toContain('DTSTART:20270411T053000Z')
    expect(event(ics, 'fl-0001')).toContain('SUMMARY:ZZ101 SEA to KIX')
  })

  it('keeps the same UIDs on every export', () => {
    const t = trip((raw) => setCell(raw, 'Bookings', 'bk-0002', 'Booked', 'TRUE'))
    const uids = (s: string) => unfold(s).match(/^UID:.*$/gm)
    expect(uids(tripIcs(t, AT))).toEqual(uids(tripIcs(t, AT + 86_400_000)))
    expect(uids(tripIcs(t, AT))).toContain('UID:it-0005.sample@tandem')
  })

  it('escapes commas, semicolons and newlines', () => {
    expect(icsText('Tea, then; more\nlater')).toBe('Tea\\, then\\; more\\nlater')
    const t = trip((raw) => {
      setCell(raw, 'Bookings', 'bk-0002', 'Booked', 'TRUE')
      setCell(raw, 'Itinerary', 'it-0005', 'Plan', 'Tea, sweets\nand a walk')
    })
    expect(event(tripIcs(t, AT), 'it-0005')).toContain('SUMMARY:Tea\\, sweets\\nand a walk')
  })

  it('leaves out unbooked plans and adds check-in and check-out days for picked stays', () => {
    const ics = tripIcs(trip(), AT)
    expect(event(ics, 'it-0005')).toBe('')
    expect(event(ics, 'it-0004')).toBe('')
    expect(event(ics, 'st-0001-in')).toContain('DTSTART;VALUE=DATE:20270411')
    expect(event(ics, 'st-0001-out')).toContain('DTSTART;VALUE=DATE:20270413')
    expect(event(ics, 'st-0002-in')).toBe('')
  })

  it('carries no confirmation, cost, notes or links', () => {
    const t = trip((raw) => {
      setCell(raw, 'Bookings', 'bk-0002', 'Booked', 'TRUE')
      setCell(raw, 'Bookings', 'bk-0002', 'Confirmation', 'SECRET123')
      setCell(raw, 'Itinerary', 'it-0005', 'Notes', 'private note')
      setCell(raw, 'Itinerary', 'it-0005', 'Link', 'https://example.com/x')
      setCell(raw, 'Itinerary', 'it-0005', 'Cost total', '98765')
    })
    const ics = tripIcs(t, AT)
    for (const bad of ['SECRET123', 'private note', 'example.com', '98765', 'DESCRIPTION', 'URL']) expect(ics).not.toContain(bad)
  })
})
