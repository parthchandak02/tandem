// Changing a trip's dates rewrites days, plans and stays. A wrong cut or a shifted flight
// would be hard to undo, so these lock the rules the change_trip_dates tool relies on.
import { describe, expect, it } from 'vitest'
import type { SetChange } from '../shared/changes'
import type { DataTab } from '../shared/format'
import { describeDates, planDates, type DatePlan } from '../shared/dates'
import { sampleRaw } from '../sample/sample-trip'
import { addRow, doc, setCell } from './helpers'

const built = (edit?: (raw: ReturnType<typeof sampleRaw>) => void) => {
  const raw = sampleRaw()
  edit?.(raw)
  return doc(raw)
}

const sets = (plan: DatePlan, tab: DataTab, rowId: string, column: string) =>
  plan.changes.find((c): c is Omit<SetChange, 'id' | 'tripId' | 'at'> => c.op === 'set' && c.tab === tab && c.rowId === rowId && c.column === column)

const adds = (plan: DatePlan) => plan.changes.filter((c) => c.op === 'add')

describe('moving the whole trip', () => {
  const plan = () => planDates(built(), '2027-04-17', '2027-04-21', 'move')

  it('slides days, plans and stays by the same number of days', () => {
    const p = plan()
    expect(p.ok).toBe(true)
    expect(p.summary).toEqual({ added: 0, removed: 0, restored: 0, renumbered: 0, moved: 9 })
    expect(sets(p, 'Days', 'dy-0000', 'Date')).toMatchObject({ oldValue: '2027-04-10', newValue: '2027-04-17' })
    expect(sets(p, 'Days', 'dy-0004', 'Date')).toMatchObject({ oldValue: '2027-04-14', newValue: '2027-04-21' })
    expect(sets(p, 'Itinerary', 'it-0001', 'Date')).toMatchObject({ oldValue: '2027-04-10', newValue: '2027-04-17' })
    expect(sets(p, 'Itinerary', 'it-0009', 'Date')).toMatchObject({ oldValue: '2027-04-14', newValue: '2027-04-21' })
    expect(sets(p, 'Stays', 'st-0001', 'Check-in')).toMatchObject({ oldValue: '2027-04-11', newValue: '2027-04-18' })
    expect(sets(p, 'Stays', 'st-0001', 'Check-out')).toMatchObject({ oldValue: '2027-04-13', newValue: '2027-04-20' })
    expect(sets(p, 'Stays', 'st-0003', 'Check-in')).toMatchObject({ oldValue: '2027-04-13', newValue: '2027-04-20' })
    expect(sets(p, 'Stays', 'st-0003', 'Check-out')).toMatchObject({ oldValue: '2027-04-14', newValue: '2027-04-21' })
    // Length is unchanged, so day numbers stay put.
    expect(p.changes.some((c) => c.op === 'set' && c.column === 'Day')).toBe(false)
    expect(p.settings).toEqual({ 'start date': '2027-04-17', 'end date': '2027-04-21' })
  })

  it('leaves tickets, book-by dates and spending where they are, and says so', () => {
    const p = plan()
    const untouched: DataTab[] = ['Flights', 'Bookings', 'Expenses', 'Checklist', 'Wishlist', 'Places', 'Documents']
    expect(p.changes.some((c) => untouched.includes(c.tab))).toBe(false)
    expect(p.notes).toEqual([
      'Flights were not moved, because they are real tickets: ZZ101, ZZ102. Change or remove them with update_flight or remove.',
      'Book-by dates were not moved; check the ones that depend on the trip dates.',
    ])
    expect(describeDates('2027-04-10', '2027-04-14', '2027-04-17', '2027-04-21', 'move')).toBe(
      'Moves the trip from 2027-04-10 to 2027-04-14 to 2027-04-17 to 2027-04-21, with every plan and stay.',
    )
  })

  it('still shifts a set-aside plan, but does not count it as moved', () => {
    const p = planDates(built((raw) => setCell(raw, 'Itinerary', 'it-0006', 'Deleted', 'TRUE')), '2027-04-17', '2027-04-21', 'move')
    expect(p.summary.moved).toBe(8)
    expect(sets(p, 'Itinerary', 'it-0006', 'Date')?.newValue).toBe('2027-04-19')
  })
})

describe('keeping calendar dates', () => {
  it('adds the new days and renumbers so day 0 is the new start', () => {
    const p = planDates(built(), '2027-04-09', '2027-04-14', 'keep')
    expect(p.ok).toBe(true)
    expect(p.summary).toEqual({ added: 1, removed: 0, restored: 0, renumbered: 9, moved: 0 })
    expect(adds(p)).toEqual([
      expect.objectContaining({ op: 'add', tab: 'Days', row: expect.objectContaining({ Date: '2027-04-09', Day: 'Day 0', Title: '' }) }),
    ])
    expect(sets(p, 'Days', 'dy-0000', 'Day')).toMatchObject({ oldValue: 'Day 0', newValue: 'Day 1' })
    expect(sets(p, 'Days', 'dy-0004', 'Day')).toMatchObject({ oldValue: 'Day 4', newValue: 'Day 5' })
    expect(sets(p, 'Itinerary', 'it-0001', 'Day')).toMatchObject({ oldValue: 'Day 0', newValue: 'Day 1' })
    expect(sets(p, 'Itinerary', 'it-0005', 'Day')).toMatchObject({ oldValue: 'Day 2', newValue: 'Day 3' })
    // Plans stay on the dates they already have.
    expect(p.changes.some((c) => c.op === 'set' && c.column === 'Date')).toBe(false)
    expect(p.changes.some((c) => c.tab === 'Stays' || c.tab === 'Flights')).toBe(false)
    expect(describeDates('2027-04-10', '2027-04-14', '2027-04-09', '2027-04-14', 'keep')).toBe(
      'Changes the trip from 2027-04-10 to 2027-04-14 to 2027-04-09 to 2027-04-14; plans keep their dates.',
    )
  })

  it('keeps a bare day number as a bare number', () => {
    const p = planDates(built((raw) => {
      setCell(raw, 'Days', 'dy-0000', 'Day', ' 0 ')
      setCell(raw, 'Itinerary', 'it-0001', 'Day', '0')
    }), '2027-04-09', '2027-04-14', 'keep')
    expect(sets(p, 'Days', 'dy-0000', 'Day')?.newValue).toBe('1')
    expect(sets(p, 'Itinerary', 'it-0001', 'Day')?.newValue).toBe('1')
    expect(sets(p, 'Itinerary', 'it-0002', 'Day')?.newValue).toBe('Day 2')
  })

  it('refuses to cut a day that still has plans, and saves nothing', () => {
    const p = planDates(built(), '2027-04-13', '2027-04-14', 'keep')
    expect(p.ok).toBe(false)
    expect(p.changes).toEqual([])
    expect(p.settings).toEqual({ 'start date': '2027-04-13', 'end date': '2027-04-14' })
    expect(p.problems).toEqual([
      '2027-04-10 would be cut but has 1 plan(s): Fly ZZ101 Seattle to Osaka (it-0001). Move them with update_item day, or remove them, first.',
      '2027-04-11 would be cut but has 2 plan(s): Train to Kyoto (it-0002), Dinner at Nishiki Market (it-0003). Move them with update_item day, or remove them, first.',
      '2027-04-12 would be cut but has 3 plan(s): Fushimi Inari to the summit (it-0004), Tea ceremony in Gion (it-0005), Riverside stroll (it-0006). Move them with update_item day, or remove them, first.',
    ])
  })

  it('cuts an empty day, brings a deleted day back, and flags a ticket now outside', () => {
    const p = planDates(built((raw) => {
      setCell(raw, 'Itinerary', 'it-0009', 'Deleted', 'TRUE')
      addRow(raw, 'Days', { ID: 'dy-old', Day: 'Day 9', Date: '2027-04-09', Title: 'Early', Deleted: 'TRUE' })
    }), '2027-04-09', '2027-04-13', 'keep')
    expect(p.ok).toBe(true)
    expect(p.summary).toEqual({ added: 0, removed: 1, restored: 1, renumbered: 8, moved: 0 })
    expect(sets(p, 'Days', 'dy-0004', 'Deleted')).toMatchObject({ oldValue: '', newValue: 'TRUE' })
    expect(sets(p, 'Days', 'dy-0004', 'Day')?.newValue).toBe('Day 5')
    expect(sets(p, 'Days', 'dy-old', 'Deleted')).toMatchObject({ oldValue: 'TRUE', newValue: '' })
    expect(sets(p, 'Days', 'dy-old', 'Day')).toMatchObject({ oldValue: 'Day 9', newValue: 'Day 0' })
    // A set-aside plan does not block the cut, and its day number still follows the new start.
    expect(sets(p, 'Itinerary', 'it-0009', 'Day')?.newValue).toBe('Day 5')
    expect(sets(p, 'Itinerary', 'it-0009', 'Date')).toBeUndefined()
    expect(p.notes).toEqual(['Flights now outside the trip: ZZ102.'])
  })

  it('notes a stay that no longer falls inside the trip', () => {
    const p = planDates(built((raw) => {
      setCell(raw, 'Stays', 'st-0003', 'Check-in', '2027-05-01')
      setCell(raw, 'Stays', 'st-0003', 'Check-out', '2027-05-02')
    }), '2027-04-10', '2027-04-14', 'keep')
    expect(p.ok).toBe(true)
    expect(p.changes).toEqual([])
    expect(p.notes).toEqual(['Hakone Ryokan Sample (2027-05-01 to 2027-05-02) is now outside the trip.'])
  })
})

describe('dates that cannot be applied', () => {
  it('does nothing when the dates are already those', () => {
    for (const mode of ['move', 'keep'] as const) {
      const p = planDates(built(), '2027-04-10', '2027-04-14', mode)
      expect(p.ok).toBe(true)
      expect(p.changes).toEqual([])
      expect(p.notes).toEqual([])
      expect(p.summary).toEqual({ added: 0, removed: 0, restored: 0, renumbered: 0, moved: 0 })
    }
  })

  it('refuses an end before the start, a span past 120 days, and a trip with no start', () => {
    const badOrder = planDates(built(), '2027-04-14', '2027-04-10', 'keep')
    expect(badOrder.ok).toBe(false)
    expect(badOrder.changes).toEqual([])
    expect(badOrder.settings).toEqual({})
    expect(badOrder.problems).toEqual(['The end date must be on or after the start date, within 120 days.'])

    // 10 Apr through 7 Aug is 120 days. One more day is refused.
    expect(planDates(built(), '2027-04-10', '2027-08-07', 'keep').ok).toBe(true)
    const tooLong = planDates(built(), '2027-04-10', '2027-08-08', 'keep')
    expect(tooLong.ok).toBe(false)
    expect(tooLong.changes).toEqual([])
    expect(tooLong.problems).toEqual(['The end date must be on or after the start date, within 120 days.'])

    const d = built()
    d.settings = { ...d.settings, 'start date': '' }
    const noStart = planDates(d, '2027-04-17', '2027-04-21', 'move')
    expect(noStart.ok).toBe(false)
    expect(noStart.changes).toEqual([])
    expect(noStart.settings).toEqual({})
    expect(noStart.problems).toEqual(['The trip has no start date to change from.'])
  })
})
