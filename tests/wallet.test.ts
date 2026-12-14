import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { dayLabel } from '../shared/time'
import { flightTime, passes, walletSubtitle } from '../shared/wallet'
import { Wallet } from '../web/screens/Wallet'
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

describe('passes at the counter', () => {
  it('builds a flight pass with airline, seat, and the booking\'s link', () => {
    const t = trip((raw) => {
      setCell(raw, 'Flights', 'fl-0001', 'Seat', '12A')
      setCell(raw, 'Bookings', 'bk-0001', 'Link', 'https://airline.example/checkin')
    })
    const flight = passes(t).find((p) => p.id === 'fl-0001')!
    expect(flight).toMatchObject({
      kind: 'Flight',
      title: 'ZZ101 SEA to KIX',
      detail: 'Zed Air, Seat 12A',
      when: '2027-04-10',
      whenLabel: flightTime('2027-04-10 22:30', 'SEA'),
      booked: false,
      bookingId: 'bk-0001',
      link: 'https://airline.example/checkin',
      flightId: 'fl-0001',
    })
  })

  it('treats a flight confirmation as booked even when the booking row is still open', () => {
    const t = trip((raw) => setCell(raw, 'Flights', 'fl-0001', 'Confirmation', 'ZZCONF1'))
    const flight = passes(t).find((p) => p.id === 'fl-0001')!
    expect(flight.booked).toBe(true)
    expect(flight.confirmation).toBe('ZZCONF1')
  })

  it('falls back to the booking confirmation when the flight row has none', () => {
    const t = trip((raw) => {
      setCell(raw, 'Bookings', 'bk-0001', 'Booked', 'TRUE')
      setCell(raw, 'Bookings', 'bk-0001', 'Confirmation', 'BKCONF')
    })
    const flight = passes(t).find((p) => p.id === 'fl-0001')!
    expect(flight.booked).toBe(true)
    expect(flight.confirmation).toBe('BKCONF')
  })

  it('prefers the flight confirmation over the booking\'s', () => {
    const t = trip((raw) => {
      setCell(raw, 'Flights', 'fl-0001', 'Confirmation', 'ON-TICKET')
      setCell(raw, 'Bookings', 'bk-0001', 'Confirmation', 'ON-BOOKING')
    })
    expect(passes(t).find((p) => p.id === 'fl-0001')!.confirmation).toBe('ON-TICKET')
  })

  it('shows only the picked stay, with nights and address', () => {
    const all = passes(trip())
    expect(all.some((p) => p.id === 'st-0002')).toBe(false)
    const stay = all.find((p) => p.id === 'st-0001')!
    expect(stay).toMatchObject({
      kind: 'Stay',
      title: 'Hotel Kyoto Sample',
      detail: '1 Sample Street, Kyoto',
      when: '2027-04-11',
      whenLabel: `${dayLabel('2027-04-11')}, 2 nights`,
      booked: false,
      bookingId: 'bk-0003',
      flightId: '',
    })
  })

  it('uses the stay base when there is no address, and singular night wording', () => {
    const t = trip((raw) => {
      setCell(raw, 'Stays', 'st-0003', 'Address', '')
      setCell(raw, 'Stays', 'st-0003', 'Link', 'https://ryokan.example')
    })
    const stay = passes(t).find((p) => p.id === 'st-0003')!
    expect(stay.detail).toBe('Hakone')
    expect(stay.whenLabel).toBe(`${dayLabel('2027-04-13')}, 1 night`)
    expect(stay.link).toBe('https://ryokan.example')
  })

  it('omits a night count when check-out is missing or before check-in', () => {
    const missing = trip((raw) => setCell(raw, 'Stays', 'st-0001', 'Check-out', ''))
    expect(passes(missing).find((p) => p.id === 'st-0001')!.whenLabel).toBe(dayLabel('2027-04-11'))
    const swapped = trip((raw) => {
      setCell(raw, 'Stays', 'st-0001', 'Check-in', '2027-04-13')
      setCell(raw, 'Stays', 'st-0001', 'Check-out', '2027-04-11')
    })
    expect(passes(swapped).find((p) => p.id === 'st-0001')!.whenLabel).toBe(dayLabel('2027-04-13'))
  })

  it('falls back to the booking link when the stay has none', () => {
    const t = trip((raw) => {
      setCell(raw, 'Stays', 'st-0001', 'Link', '')
      setCell(raw, 'Bookings', 'bk-0003', 'Link', 'https://hotel.example/manage')
    })
    expect(passes(t).find((p) => p.id === 'st-0001')!.link).toBe('https://hotel.example/manage')
  })

  it('lists a free-standing booking once, dated from its linked plans', () => {
    const tea = passes(trip()).find((p) => p.id === 'bk-0002')!
    expect(tea).toMatchObject({
      kind: 'Booking',
      title: 'Tea ceremony',
      detail: 'Mon 12 Apr',
      when: '2027-04-12',
      whenLabel: dayLabel('2027-04-12'),
      booked: false,
      bookingId: 'bk-0002',
      flightId: '',
    })
  })

  it('dates a booking from a plan\'s booking id when Item IDs is empty', () => {
    const t = trip((raw) => {
      setCell(raw, 'Bookings', 'bk-0002', 'Item IDs', '')
      setCell(raw, 'Itinerary', 'it-0005', 'Booking ID', 'bk-0002')
    })
    expect(passes(t).find((p) => p.id === 'bk-0002')!.when).toBe('2027-04-12')
  })

  it('keeps the For text as the label when no plan date is known', () => {
    const t = trip((raw) => addRow(raw, 'Bookings', {
      ID: 'bk-solo', Priority: 'Watch', What: 'Travel insurance', For: 'Before we fly', Booked: 'FALSE',
    }))
    const pass = passes(t).find((p) => p.id === 'bk-solo')!
    expect(pass.when).toBe('')
    expect(pass.whenLabel).toBe('Before we fly')
  })

  it('puts booked passes first, then orders the rest by date', () => {
    const t = trip((raw) => {
      setCell(raw, 'Bookings', 'bk-0004', 'Booked', 'TRUE')
      setCell(raw, 'Bookings', 'bk-0004', 'Confirmation', 'RYO1')
    })
    const all = passes(t)
    const firstOpen = all.findIndex((p) => !p.booked)
    expect(all.slice(0, firstOpen).every((p) => p.booked)).toBe(true)
    expect(all.slice(firstOpen).every((p) => !p.booked)).toBe(true)
    expect(all.find((p) => p.id === 'st-0003')).toMatchObject({ booked: true, confirmation: 'RYO1' })
    const openWhen = all.slice(firstOpen).map((p) => p.when || '9999')
    expect(openWhen).toEqual([...openWhen].sort())
  })

  it('does not list a stay\'s booking again as its own pass', () => {
    const ids = passes(trip()).map((p) => p.id)
    expect(ids).toContain('st-0001')
    expect(ids).not.toContain('bk-0003')
    expect(ids).not.toContain('bk-0001')
  })

  it('shows icon-only offline indicators and matching header summary in Wallet', () => {
    const t = trip((raw) => {
      addRow(raw, 'Documents', { ID: 'dc-pass', Title: 'Boarding pass', Kind: 'Ticket', File: '/files/sample/pass.pdf', 'Linked to': 'bk-0001' })
      addRow(raw, 'Documents', { ID: 'dc-ins', Title: 'Travel insurance', Kind: 'Insurance', File: '/files/sample/ins.pdf', 'Linked to': '' })
    })
    const noop = () => {}
    const html = renderToStaticMarkup(
      createElement(Wallet, {
        trip: t,
        cachedFiles: new Set(['/files/sample/pass.pdf']),
        onConfirm: noop,
        onDoc: noop,
        onAddDoc: noop,
        onBooked: noop,
      }),
    )
    expect(html).toContain('0 of 6 booked, 1 file not saved, 1 link needs signal')
    expect(html).not.toContain('all saved for no signal')
    expect(html).toContain('Boarding pass')
    expect(html).toContain('title="Offline"')
    expect(html).toContain('Travel insurance')
    expect(html).toContain('title="Not saved"')
    expect(html).toContain('Hotel Kyoto confirmation')
    expect(html).toContain('title="Needs signal"')
  })

  it('agrees Wallet header text with document offline status', () => {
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
