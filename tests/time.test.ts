import { describe, expect, it } from 'vitest'
import { agoLabel, clock, clockRange, countdown, dayItems, daysUntil, itemEnd, itemStart, todayView, whenLabel, zonedInstant, zoneName } from '../shared/time'
import { trip, setCell } from './helpers'

const at = (s: string) => Date.parse(s)

describe('time zones', () => {
  it('converts wall clock to an instant, across DST', () => {
    expect(new Date(zonedInstant('2027-01-22', 23 * 60 + 35, 'Asia/Kolkata')).toISOString()).toBe('2027-01-22T18:05:00.000Z')
    expect(new Date(zonedInstant('2027-01-24', 9 * 60, 'Pacific/Auckland')).toISOString()).toBe('2027-01-23T20:00:00.000Z') // NZDT
    expect(new Date(zonedInstant('2027-07-01', 9 * 60, 'Pacific/Auckland')).toISOString()).toBe('2027-06-30T21:00:00.000Z') // NZST
  })
})

describe('item end', () => {
  const end = (start: string, finish: string, kind = 'Activity') => {
    const t = trip((r) => {
      setCell(r, 'Itinerary', 'it-0005', 'Start', start)
      setCell(r, 'Itinerary', 'it-0005', 'End', finish)
      setCell(r, 'Itinerary', 'it-0005', 'Kind', kind)
    })
    const item = t.items.find((i) => i.id === 'it-0005')!
    return (itemEnd(t, item)! - itemStart(t, item)!) / 60_000
  }
  it('uses End when it makes sense', () => expect(end('13:00', '15:00')).toBe(120))
  it('allows a short overnight item', () => expect(end('23:00', '00:30')).toBe(90))
  it('keeps a long same-day plan instead of the default length', () => {
    // End is later the same day, so this is the real drive, not Start moved past End.
    expect(end('07:00', '20:00', 'Drive')).toBe(13 * 60)
    expect(end('06:00', '18:01', 'Drive')).toBe(12 * 60 + 1)
  })
  it('falls back to the default length when Start was moved past End', () => {
    expect(end('16:00', '15:00')).toBe(120)
    expect(end('15:00', '15:00')).toBe(120)
  })
})

describe('Today', () => {
  it('shows now and next during an item', () => {
    const v = todayView(trip(), zonedInstant('2027-04-12', 9 * 60, 'Asia/Tokyo'))
    expect(v.phase).toBe('during')
    expect(v.day?.day).toBe(2)
    expect(v.now?.id).toBe('it-0004')
    expect(v.next?.id).toBe('it-0005')
    // The riverside stroll is optional, so it waits in the optional list, not in Later today.
    expect(v.rest.map((i) => i.id)).toEqual([])
  })

  it('late evening stays on the same day, not the next item day', () => {
    const v = todayView(trip(), zonedInstant('2027-04-11', 23 * 60, 'Asia/Tokyo'))
    expect(v.day?.day).toBe(1)
    expect(v.next?.id).toBe('it-0004')
  })

  it('stays on Day 0 while still at home, even if the trip zone is already on Day 1', () => {
    // Seattle morning of 10 Apr, Tokyo is already the evening of 10 Apr; at 21:00 Seattle, Tokyo is 11 Apr.
    const v = todayView(trip(), at('2027-04-11T04:00:00Z'))
    expect(v.day?.day).toBe(0)
    expect(v.next?.id).toBe('it-0001')
  })

  it('stays on Day 0 while a Day 0 flight is in progress, even when the trip zone is on Day 1', () => {
    // Flight it-0001 departs 22:30 Seattle (05:30Z); at 05:45Z it is in the air while Tokyo is 14:45 on 11 Apr (Day 1).
    const v = todayView(trip(), at('2027-04-11T05:45:00Z'))
    expect(v.phase).toBe('during')
    expect(v.now?.id).toBe('it-0001')
    expect(v.day?.day).toBe(0)
    expect(v.next?.id).toBe('it-0002')
  })

  it('stays in during while an item on the last day runs past midnight in the trip time zone', () => {
    const t = trip((r) => setCell(r, 'Itinerary', 'it-0009', 'Start', '23:00'))
    const v = todayView(t, zonedInstant('2027-04-15', 30, 'Asia/Tokyo'))
    expect(v.phase).toBe('during')
    expect(v.day?.day).toBe(4)
    expect(v.now?.id).toBe('it-0009')
  })

  it('picks the earliest upcoming item by start time even when a day was manually reordered', () => {
    const t = trip((r) => {
      setCell(r, 'Itinerary', 'it-0005', 'Order', '0')
      setCell(r, 'Itinerary', 'it-0004', 'Order', '1')
    })
    expect(dayItems(t, 2).map((i) => i.id)).toEqual(['it-0005', 'it-0004'])
    const v = todayView(t, zonedInstant('2027-04-12', 7 * 60, 'Asia/Tokyo'))
    expect(v.next?.id).toBe('it-0004')
  })

  it('before and after the trip', () => {
    expect(todayView(trip(), at('2027-01-01T00:00:00Z')).phase).toBe('before')
    expect(todayView(trip(), at('2027-04-20T00:00:00Z')).phase).toBe('after')
  })

  it('a ticked item drops out of now', () => {
    const t = trip((r) => setCell(r, 'Itinerary', 'it-0004', 'Done', 'TRUE'))
    const v = todayView(t, zonedInstant('2027-04-12', 9 * 60, 'Asia/Tokyo'))
    expect(v.now).toBeNull()
    expect(v.next?.id).toBe('it-0005')
  })

  it('orders a slot-only item among timed ones and hides skipped items', () => {
    const t = trip((r) => {
      setCell(r, 'Itinerary', 'it-0005', 'Status', 'Skip')
      setCell(r, 'Itinerary', 'it-0006', 'Status', 'No booking')
    })
    expect(dayItems(t, 2).map((i) => i.id)).toEqual(['it-0004', 'it-0006'])
  })

  it('formats a countdown', () => {
    expect(countdown(25 * 60_000)).toBe('in 25 min')
    expect(countdown(90 * 60_000)).toBe('in 1 h 30 min')
    expect(countdown(4 * 3_600_000)).toBe('in 4 h')
    expect(countdown(3 * 86_400_000)).toBe('in 3 days')
  })

  it('counts whole days until a book-by or trip start', () => {
    expect(daysUntil('2027-03-05', '2027-03-01')).toBe(4)
    expect(daysUntil('2027-03-01', '2027-03-01')).toBe(0)
    expect(daysUntil('2027-02-28', '2027-03-01')).toBe(-1)
  })

  it('says how long since this phone last synced', () => {
    const at = Date.parse('2027-03-01T12:00:00Z')
    expect(agoLabel(null, at)).toBe('Not synced yet')
    expect(agoLabel('2027-03-01T11:59:30Z', at)).toBe('Synced just now')
    expect(agoLabel('2027-03-01T11:45:00Z', at)).toBe('Synced 15 min ago')
    expect(agoLabel('2027-03-01T09:00:00Z', at)).toBe('Synced 3 h ago')
    expect(agoLabel('2027-02-27T12:00:00Z', at)).toBe('Synced 2 days ago')
  })
})

describe('12-hour times', () => {
  it('dayLabel returns blank for an impossible date instead of throwing', async () => {
    const { dayLabel } = await import('../shared/time')
    // Checklist due and flight depart can skip toIsoDate; a bad value must not crash the screen.
    expect(dayLabel('2027-13-01')).toBe('')
    expect(dayLabel('2027-02-00')).toBe('')
    expect(dayLabel('2027-01-22')).toBe('Fri 22 Jan')
  })

  it('writes clock times the way people say them', () => {
    expect(clock('09:30')).toBe('9:30 AM')
    expect(clock('00:05')).toBe('12:05 AM')
    expect(clock('12:00')).toBe('12:00 PM')
    expect(clock('23:35')).toBe('11:35 PM')
  })
  it('shares AM or PM in a range when it can', () => {
    expect(clockRange('09:30', '10:30')).toBe('9:30 to 10:30 AM')
    expect(clockRange('11:30', '13:00')).toBe('11:30 AM to 1:00 PM')
    expect(clockRange('13:00', '')).toBe('1:00 PM')
  })
  it('names the time zone only when it differs from the trip', () => {
    const base = trip().items.find((i) => i.start)!
    expect(whenLabel({ ...base, start: '23:35', end: '', timeZone: 'Asia/Kolkata' }, 'Pacific/Auckland')).toBe('11:35 PM, India time')
    expect(whenLabel({ ...base, start: '23:35', end: '', timeZone: 'Pacific/Auckland' }, 'Pacific/Auckland')).toBe('11:35 PM')
    expect(zoneName('America/Argentina/Buenos_Aires')).toBe('Buenos Aires time')
  })
})
