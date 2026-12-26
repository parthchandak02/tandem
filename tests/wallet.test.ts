import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { dayLabel } from '../shared/time'
import { bookingRows, flightTime, walletSubtitle } from '../shared/wallet'
import { Bookings } from '../web/screens/Bookings'
import { addRow, setCell, trip } from './helpers'

describe('flightTime', () => {
  it('labels the clock in the airport\'s local time', () => {
    expect(flightTime('2027-04-10 22:30', 'sea')).toBe(`${dayLabel('2027-04-10')}, 10:30 PM SEA time`)
    expect(flightTime('2027-04-10T22:30', 'SEA')).toBe(`${dayLabel('2027-04-10')}, 10:30 PM SEA time`)
  })

  it('keeps a date-only depart, and leaves a non-date string alone', () => {
    expect(flightTime('2027-04-10', 'SEA')).toBe(dayLabel('2027-04-10'))
    expect(flightTime('TBA evening', 'SEA')).toBe('TBA evening')
  })

  it('omits the airport code when none is given', () => {
    expect(flightTime('2027-04-10 09:05')).toBe(`${dayLabel('2027-04-10')}, 9:05 AM`)
  })
})

const find = (t: ReturnType<typeof trip>, id: string) => bookingRows(t).find((r) => r.ids.includes(id))!

describe('booking rows', () => {
  it('counts a ticket with several legs once, with its legs inside', () => {
    const t = trip()
    const row = find(t, 'bk-0001')
    expect(row.group).toBe('Flights')
    expect(row.when).toBe('2027-04-10')
    expect(row.ids).toContain('fl-0001')
    expect(bookingRows(t).filter((r) => r.ids.includes('fl-0001'))).toHaveLength(1)
  })

  it('treats a ticket with a code on every leg as booked', () => {
    const t = trip((raw) => {
      for (const f of trip().flights.filter((x) => x.bookingId === 'bk-0001')) setCell(raw, 'Flights', f.id, 'Confirmation', 'ZZCONF1')
    })
    expect(find(t, 'fl-0001').booked).toBe(true)
  })

  it('gives a flight with no booking its own row', () => {
    const t = trip((raw) => setCell(raw, 'Flights', 'fl-0001', 'Booking ID', ''))
    expect(find(t, 'fl-0001')).toMatchObject({ id: 'fl-0001', group: 'Flights', booked: false })
  })

  it('shows a town once, and never its booking again', () => {
    const t = trip()
    const row = find(t, 'st-0001')
    expect(row).toMatchObject({ group: 'Stays', when: '2027-04-11', booked: false })
    expect(row.stay?.id).toBe('st-0001')
    expect(find(t, 'st-0002')).toEqual(row)
    expect(bookingRows(t).map((r) => r.id)).not.toContain('bk-0003')
  })

  it('gives a second pick in the same town its own row', () => {
    const t = trip((raw) => addRow(raw, 'Stays', { ID: 'st-again', Base: 'Kyoto', Place: 'Last night inn', Pick: 'Pick', 'Check-in': '2027-04-19', 'Check-out': '2027-04-20' }))
    expect(find(t, 'st-again').id).toBe('st-again')
    expect(find(t, 'st-0001').id).not.toBe('st-again')
  })

  it('dates a booking from its plans, whichever side holds the link', () => {
    expect(find(trip(), 'bk-0002').when).toBe('2027-04-12')
    const t = trip((raw) => {
      setCell(raw, 'Bookings', 'bk-0002', 'Item IDs', '')
      setCell(raw, 'Itinerary', 'it-0005', 'Booking ID', 'bk-0002')
    })
    expect(find(t, 'bk-0002').when).toBe('2027-04-12')
  })

  it('lists each thing once, by group and then by date', () => {
    const rows = bookingRows(trip())
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length)
    for (const group of new Set(rows.map((r) => r.group))) {
      const when = rows.filter((r) => r.group === group).map((r) => r.when || '9999')
      expect(when).toEqual([...when].sort())
    }
  })
})

describe('the booked half', () => {
  const noop = () => {}
  const actions = { onLike: noop, onChoose: noop, onShow: noop, onBooked: noop, onConfirm: noop, onBookFlow: noop, onDoc: noop, onAddDoc: noop }
  const render = (t: ReturnType<typeof trip>, booked: boolean) => renderToStaticMarkup(createElement(Bookings, { trip: t, who: 'Alex', now: Date.parse('2027-03-01'), booked, openId: '', actions, cachedFiles: new Set(['/files/sample/pass.pdf']) }))

  it('shows the same count in both halves', () => {
    const t = trip((raw) => setCell(raw, 'Bookings', 'bk-0004', 'Booked', 'TRUE'))
    const rows = bookingRows(t)
    const count = `${rows.filter((r) => r.booked).length} of ${rows.length} booked`
    expect(render(t, false)).toContain(count)
    expect(render(t, true)).toContain(count)
  })

  it('shows the code on the row, ready for the counter', () => {
    const t = trip((raw) => {
      setCell(raw, 'Bookings', 'bk-0004', 'Booked', 'TRUE')
      setCell(raw, 'Bookings', 'bk-0004', 'Confirmation', 'RYO1')
    })
    expect(render(t, true)).toContain('RYO1')
    expect(render(t, false)).not.toContain('RYO1')
  })

  it('says which documents work with no signal', () => {
    const t = trip((raw) => {
      addRow(raw, 'Documents', { ID: 'dc-pass', Title: 'Boarding pass', Kind: 'Ticket', File: '/files/sample/pass.pdf', 'Linked to': 'bk-0001' })
      addRow(raw, 'Documents', { ID: 'dc-ins', Title: 'Travel insurance', Kind: 'Insurance', File: '/files/sample/ins.pdf', 'Linked to': '' })
    })
    const html = render(t, true)
    expect(html).toContain('booked, 1 file not saved, 1 link needs signal')
    for (const text of ['Boarding pass', 'Travel insurance', 'Offline', 'Not saved', 'Needs signal']) expect(html).toContain(text)
  })
})

describe('the line over what is booked', () => {
  it('agrees with document offline status', () => {
    const cached = new Set(['/files/a.pdf', '/files/b.pdf'])
    expect(walletSubtitle(2, 4, [{ file: '/files/a.pdf', link: '' }], cached)).toBe('2 of 4 booked, all saved for no signal')
    expect(walletSubtitle(2, 4, [], cached)).toBe('2 of 4 booked, all saved for no signal')
    expect(walletSubtitle(2, 4, [{ file: '/files/a.pdf', link: '' }], null)).toBe('2 of 4 booked')
    expect(walletSubtitle(2, 4, [{ file: '/files/missing.pdf', link: '' }], cached)).toBe('2 of 4 booked, 1 file not saved')
    expect(walletSubtitle(2, 4, [{ file: '/files/m1.pdf', link: '' }, { file: '/files/m2.pdf', link: '' }], cached)).toBe('2 of 4 booked, 2 files not saved')
    expect(walletSubtitle(2, 4, [{ file: '', link: 'https://example.com' }], cached)).toBe('2 of 4 booked, 1 link needs signal')
    expect(walletSubtitle(2, 4, [{ file: '', link: 'https://a.example' }, { file: '', link: 'https://b.example' }], cached)).toBe('2 of 4 booked, 2 links need signal')
    expect(walletSubtitle(2, 4, [{ file: '/files/missing.pdf', link: '' }], cached, true)).toBe('2 of 4 booked')
  })
})
