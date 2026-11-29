// A code typed in the Wallet books the booking as you, clears the claim, and Undo puts it back;
// a booked stay in Lists shows its attached files.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { sampleRaw } from '../sample/sample-trip'
import { overlay } from '../shared/changes'
import type { CellEdit } from '../shared/decide'
import { parseTrip } from '../shared/trip'
import { confirmEdits } from '../shared/wallet'
import { StayCard, type ListActions } from '../web/screens/Lists'
import { addRow, doc, setCell, trip } from './helpers'

const apply = (d: ReturnType<typeof doc>, edits: CellEdit[]) =>
  overlay(d, edits.map((e, i) => ({ op: 'set' as const, id: `c-${i}`, tripId: d.tripId, tab: e.tab, rowId: e.rowId, column: e.column, newValue: e.value, oldValue: d.tabs[e.tab].find((r) => r.ID === e.rowId)?.[e.column] ?? '', at: '2027-03-01T10:00:00Z' })))

describe('confirming from the Wallet', () => {
  it('books it as you and clears who started it', () => {
    expect(confirmEdits({ bookingId: 'bk-0001', flightId: '' }, 'ABC123', 'Alex')).toEqual([
      { tab: 'Bookings', rowId: 'bk-0001', column: 'Confirmation', value: 'ABC123' },
      { tab: 'Bookings', rowId: 'bk-0001', column: 'Booked', value: 'TRUE' },
      { tab: 'Bookings', rowId: 'bk-0001', column: 'Booked by', value: 'Alex' },
      { tab: 'Bookings', rowId: 'bk-0001', column: 'Started by', value: '' },
      { tab: 'Bookings', rowId: 'bk-0001', column: 'Started at', value: '' },
    ])
  })

  it('keeps only the code on a flight with no booking row', () => {
    expect(confirmEdits({ bookingId: '', flightId: 'fl-0001' }, 'XY9', 'Alex')).toEqual([{ tab: 'Flights', rowId: 'fl-0001', column: 'Confirmation', value: 'XY9' }])
    expect(confirmEdits({ bookingId: '', flightId: '' }, 'XY9', 'Alex')).toEqual([])
  })

  it('Undo restores the booking as it was, claim and all', () => {
    const raw = sampleRaw()
    setCell(raw, 'Bookings', 'bk-0001', 'Started by', 'Sam')
    setCell(raw, 'Bookings', 'bk-0001', 'Started at', '2027-03-01T09:00:00Z')
    const d = doc(raw)
    const edits = confirmEdits({ bookingId: 'bk-0001', flightId: '' }, 'ABC123', 'Alex')
    // The same capture App's change() makes before writing, so its Undo can put each cell back.
    const before = edits.map((e) => ({ ...e, value: d.tabs[e.tab].find((r) => r.ID === e.rowId)?.[e.column] ?? '' }))
    const done = apply(d, edits)
    expect(parseTrip(done).bookings.find((b) => b.id === 'bk-0001')).toMatchObject({ booked: true, bookedBy: 'Alex', confirmation: 'ABC123', startedBy: '', startedAt: '' })
    const undone = parseTrip(apply(done, before)).bookings.find((b) => b.id === 'bk-0001')
    expect(undone).toMatchObject({ booked: false, bookedBy: '', confirmation: '', startedBy: 'Sam', startedAt: '2027-03-01T09:00:00Z' })
  })
})

describe('a stay card in Lists', () => {
  const noop = () => {}
  const actions = new Proxy({}, { get: () => noop }) as ListActions
  const render = (edit?: Parameters<typeof trip>[0]) => {
    const t = trip(edit)
    const stay = t.stays.find((s) => s.id === 'st-0001')!
    return renderToStaticMarkup(createElement(StayCard, { trip: t, stay, who: 'Alex', lines: {}, canChoose: false, actions, isPlan: true }))
  }

  it('shows the stay booking\'s files as pills', () => {
    const html = render((raw) => {
      setCell(raw, 'Bookings', 'bk-0003', 'Booked', 'TRUE')
      addRow(raw, 'Documents', { ID: 'dc-0099', Title: 'Lodge confirmation', Kind: 'Confirmation', Link: 'https://example.com/lodge', 'Linked to': 'bk-0003' })
    })
    expect(html).toContain('Lodge confirmation')
  })

  it('shows no pills when nothing is attached', () => {
    expect(render()).not.toContain('Lodge confirmation')
  })
})
