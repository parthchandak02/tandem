import { describe, expect, it } from 'vitest'
import { validate } from '../shared/validate'
import { addRow, setCell, trip } from './helpers'
import type { RawValues } from '../shared/doc'

const TODAY = '2027-01-05'
const run = (edit?: (r: RawValues) => void, today = TODAY) => validate(trip(edit), today)
const rules = (edit?: (r: RawValues) => void, today = TODAY) => run(edit, today).map((p) => p.rule)

const it0 = (over: Record<string, string>) => ({ Day: 'Day 2', Date: '2027-04-12', Kind: 'Activity', Status: 'No booking', ...over })

describe('health checks', () => {
  it('the clean sample passes apart from the Overview it deliberately disagrees with', () => {
    expect(rules((r) => (r.Overview = []))).toEqual([])
  })

  it('overlap: NZ Day 2, walkway 13:00 to 16:00 over the lunch and whale boat', () => {
    const p = run((r) => {
      addRow(r, 'Itinerary', it0({ ID: 'it-9001', Start: '12:00', End: '15:30', Plan: 'Long walkway' }))
    })
    expect(p.find((x) => x.rule === 'overlap')?.level).toBe('error')
    expect(p.find((x) => x.rule === 'overlap')?.ids).toContain('it-9001')
  })

  it('overlap uses the default duration by Kind when End is empty', () => {
    expect(rules((r) => {
      setCell(r, 'Itinerary', 'it-0005', 'End', '')
      addRow(r, 'Itinerary', it0({ ID: 'it-9002', Start: '14:30', Plan: 'Second thing' }))
    })).toContain('overlap')
    expect(rules((r) => {
      setCell(r, 'Itinerary', 'it-0005', 'End', '')
      addRow(r, 'Itinerary', it0({ ID: 'it-9002', Start: '15:30', Plan: 'Second thing' }))
    })).not.toContain('overlap')
  })

  it('Optional and Alternative items do not count as overlaps', () => {
    expect(rules((r) => {
      addRow(r, 'Itinerary', it0({ ID: 'it-9003', Start: '13:30', Plan: 'Maybe', Status: 'Optional' }))
      addRow(r, 'Itinerary', it0({ ID: 'it-9004', Start: '13:30', Plan: 'Instead', Kind: 'Alternative' }))
    })).not.toContain('overlap')
  })

  it('order: NZ Day 2, 13:30 lunch listed before the 13:00 walkway', () => {
    const p = run((r) => addRow(r, 'Itinerary', it0({ ID: 'it-9005', Start: '07:00', End: '07:30', Plan: 'Early' })))
    expect(p.find((x) => x.rule === 'order')?.level).toBe('warning')
  })

  it('Optional, Alternative and Skip items do not count as out of order', () => {
    expect(rules((r) => {
      addRow(r, 'Itinerary', it0({ ID: 'it-9005a', Start: '07:00', Plan: 'Maybe early', Status: 'Optional' }))
      addRow(r, 'Itinerary', it0({ ID: 'it-9005b', Start: '07:00', Plan: 'Backup early', Kind: 'Alternative' }))
      addRow(r, 'Itinerary', it0({ ID: 'it-9005c', Start: '07:00', Plan: 'Skipped early', Status: 'Skip' }))
    })).not.toContain('order')
    // A dragged day still leaves backups out of the order check.
    expect(rules((r) => {
      setCell(r, 'Itinerary', 'it-0004', 'Order', '1')
      setCell(r, 'Itinerary', 'it-0005', 'Order', '2')
      addRow(r, 'Itinerary', it0({ ID: 'it-9005d', Start: '09:00', Plan: 'Rain backup', Kind: 'Alternative' }))
    })).not.toContain('order')
  })

  it('no-start: NZ Day 3, dolphin swim with no time', () => {
    expect(rules((r) => {
      setCell(r, 'Itinerary', 'it-0005', 'Start', '')
      setCell(r, 'Itinerary', 'it-0005', 'End', '')
    })).toContain('no-start')
  })

  it("date-mismatch: NZ Day 3's first row was Sunday evening's seal walk", () => {
    expect(rules((r) => setCell(r, 'Itinerary', 'it-0005', 'Date', '2027-04-11'))).toContain('date-mismatch')
  })

  it('cost-mismatch: NZ Day 9, Fergburger row at 805 per person is really the Nevis Thrillogy', () => {
    const p = run((r) => addRow(r, 'Itinerary', it0({ ID: 'it-9006', Start: '20:00', End: '21:00', Plan: 'Burger lunch', Kind: 'Meal', 'Cost per person': '805' })))
    expect(p.find((x) => x.rule === 'cost-mismatch')?.level).toBe('warning')
  })

  it('same-place: NZ Point Kean visited twice', () => {
    expect(rules((r) => {
      addRow(r, 'Itinerary', it0({ ID: 'it-9007', Start: '16:00', End: '16:30', Plan: 'Walk to Point Kean', Where: 'Peninsula' }))
      addRow(r, 'Itinerary', it0({ ID: 'it-9008', Start: '19:15', End: '19:45', Plan: 'Point Kean seals', Where: 'Peninsula' }))
    })).toContain('same-place')
  })

  it('same-place does not fire for two different stops in one area', () => {
    expect(rules((r) => {
      addRow(r, 'Itinerary', it0({ ID: 'it-9009', Start: '16:00', End: '16:30', Plan: 'Crayfish lunch', Where: 'Peninsula' }))
      addRow(r, 'Itinerary', it0({ ID: 'it-9010', Start: '19:15', End: '19:45', Plan: 'Seal colony', Where: 'Peninsula' }))
    })).not.toContain('same-place')
  })

  it('no-booking-row keeps Itinerary and Bookings in step', () => {
    expect(rules((r) => {
      setCell(r, 'Itinerary', 'it-0005', 'Booking ID', '')
      setCell(r, 'Bookings', 'bk-0002', 'Item IDs', '')
    })).toContain('no-booking-row')
  })

  it('deadline: NZ visas due with nothing booked', () => {
    expect(run(undefined, '2027-01-28').find((p) => p.rule === 'deadline')?.level).toBe('error')
    expect(rules(undefined, '2027-02-05')).toContain('deadline')
    expect(rules((r) => setCell(r, 'Bookings', 'bk-0001', 'Booked', 'TRUE'), '2027-01-28')).not.toContain('deadline')
  })

  it('no-stay catches a gap, but not a declared night in transit', () => {
    expect(rules((r) => setCell(r, 'Stays', 'st-0003', 'Pick', 'Backup'))).toContain('no-stay')
    expect(rules((r) => setCell(r, 'Days', 'dy-0000', 'Night at', ''))).toContain('no-stay')
  })

  it('double-pick keeps the budget right', () => {
    expect(rules((r) => setCell(r, 'Stays', 'st-0002', 'Pick', 'Pick'))).toContain('double-pick')
  })

  it('required: empty Status, and a stray row with no ID', () => {
    expect(rules((r) => setCell(r, 'Itinerary', 'it-0002', 'Status', ''))).toContain('required')
    expect(rules((r) => addRow(r, 'Bookings', { Priority: 'Watch', What: 'NZTD' }))).toContain('required')
  })

  it('adventure-streak: 3 big adventure days in a row', () => {
    expect(rules((r) => {
      for (const [id, end] of [['it-0002', '19:30'], ['it-0004', '13:00'], ['it-0007', '14:00']] as const) {
        setCell(r, 'Itinerary', id, 'Mix', 'Adventure')
        setCell(r, 'Itinerary', id, 'End', end)
      }
    })).toContain('adventure-streak')
  })

  it('long-travel: more than 5 hours on the road, but flights do not count', () => {
    expect(rules((r) => {
      setCell(r, 'Itinerary', 'it-0002', 'Start', '08:00')
      setCell(r, 'Itinerary', 'it-0002', 'End', '14:00')
    })).toContain('long-travel')
    expect(rules()).not.toContain('long-travel')
  })

  it('meals-open: only in the week before leaving', () => {
    expect(rules()).not.toContain('meals-open')
    expect(rules(undefined, '2027-04-05')).toContain('meals-open')
  })

  it('a trip with no start date yet is still checked', () => {
    const noStart = (r: RawValues) => {
      r.Trip = r.Trip!.map((row) => (row[0] === 'Start date' ? [row[0], ''] : row))
    }
    expect(() => run(noStart)).not.toThrow()
    expect(rules(noStart)).not.toContain('meals-open')
    // The other checks still report, so a new trip can be fixed up before it has dates.
    expect(rules(noStart)).toContain('budget-drift')
  })

  it('drive-hard: long drive with a Hard activity', () => {
    expect(rules((r) => {
      setCell(r, 'Itinerary', 'it-0007', 'End', '14:00')
      setCell(r, 'Itinerary', 'it-0008', 'Energy', 'Hard')
    })).toContain('drive-hard')
  })

  it('flight-mismatch: empty Flights tab, wrong date, leg with no item', () => {
    expect(rules((r) => (r.Flights = [r.Flights![0]]))).toContain('flight-mismatch')
    expect(rules((r) => setCell(r, 'Flights', 'fl-0001', 'Depart', '2027-04-09 22:30'))).toContain('flight-mismatch')
    expect(rules((r) => setCell(r, 'Flights', 'fl-0001', 'Flight number', 'ZZ999'))).toContain('flight-mismatch')
  })

  it('budget-drift: Overview differs by more than 1%', () => {
    expect(rules()).toContain('budget-drift')
    expect(rules((r) => (r.Overview = [['Total', '¥392,000']]))).not.toContain('budget-drift')
    expect(rules((r) => (r.Overview = [['Total', '¥394,000']]))).not.toContain('budget-drift')
  })

  it('sorts errors before warnings', () => {
    const p = run((r) => setCell(r, 'Itinerary', 'it-0002', 'Status', ''))
    expect(p[0].level).toBe('error')
    expect(p[p.length - 1].level).toBe('warning')
  })
})
