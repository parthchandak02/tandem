import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { dayLabel } from '../shared/time'
import { bookingRows, flightTime, rowTitle } from '../shared/wallet'
import { Directions } from '../web/components/ui'
import { Booked, Bookings } from '../web/screens/Bookings'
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
    const done = rows.filter((r) => r.booked).length
    for (const half of [false, true]) {
      const text = render(t, half).replace(/<[^>]+>/g, '')
      expect(text).toContain(`To book${rows.length - done}Booked${done}`)
    }
  })

  it('shows the code on the row, ready for the counter', () => {
    const t = trip((raw) => {
      setCell(raw, 'Bookings', 'bk-0004', 'Booked', 'TRUE')
      setCell(raw, 'Bookings', 'bk-0004', 'Confirmation', 'RYO1')
    })
    expect(render(t, true)).toContain('RYO1')
    expect(render(t, false)).not.toContain('RYO1')
  })

  it('names a one way ticket by where it goes, and keeps the name of a return', () => {
    const leg = (from: string, to: string, depart: string, arrive: string) => ({ from, to, depart, arrive, flightNumber: 'NZ1', confirmation: '' })
    const row = (flights: unknown[], what = 'Flights') => ({ booked: true, booking: { what }, flights }) as unknown as Parameters<typeof rowTitle>[0]
    const out = leg('SEA', 'AKL', '2027-02-06 20:30', '2027-02-08 06:30'), on = leg('AKL', 'CHC', '2027-02-08 09:00', '2027-02-08 10:30')
    expect(rowTitle(row([out, on]))).toBe('SEA to CHC')
    expect(rowTitle(row([out, leg('AKL', 'LAX', '2027-02-18 20:00', '2027-02-18 12:00')], 'Out and home'))).toBe('Out and home')
    expect(rowTitle(row([], 'Whale watch (optional alternative)'))).toBe('Whale watch')
  })

  it('says which documents are not saved', () => {
    const t = trip((raw) => {
      addRow(raw, 'Documents', { ID: 'dc-pass', Title: 'Boarding pass', Kind: 'Ticket', File: '/files/sample/pass.pdf', 'Linked to': 'bk-0001' })
      addRow(raw, 'Documents', { ID: 'dc-ins', Title: 'Travel insurance', Kind: 'Insurance', File: '/files/sample/ins.pdf', 'Linked to': '' })
    })
    const html = render(t, true)
    expect(html).toContain('All documents')
    expect(html).toContain('1 not saved')
  })

  describe('stay Directions', () => {
    afterEach(() => vi.unstubAllGlobals())

    const findElement = (node: ReactNode, match: (el: ReactElement<Record<string, unknown>>) => boolean): ReactElement<Record<string, unknown>> | null => {
      if (Array.isArray(node)) {
        for (const item of node) {
          const hit = findElement(item, match)
          if (hit) return hit
        }
        return null
      }
      if (!isValidElement<Record<string, unknown>>(node)) return null
      if (match(node)) return node
      return findElement(node.props.children as ReactNode, match)
    }

    const stayRow = (t: ReturnType<typeof trip>) => bookingRows(t).find((r) => r.stay?.id === 'st-0001')!

    it('opens the maps app when online', () => {
      const t = trip((raw) => {
        setCell(raw, 'Bookings', 'bk-0003', 'Booked', 'TRUE')
        setCell(raw, 'Stays', 'st-0001', 'Place ID', 'pl-gion')
      })
      const onShow = vi.fn()
      const row = stayRow(t)
      const html = renderToStaticMarkup(createElement(Booked, { trip: t, row, cachedFiles: null, now: Date.parse('2027-03-01'), actions: { ...actions, onShow } }))
      expect(html).toContain('>Directions<')
      expect(html).toContain('href="https://maps.apple.com/?ll=35.0037,135.7788&amp;q=Hotel%20Kyoto%20Sample"')
      expect(html).toContain('target="_blank"')

      vi.stubGlobal('navigator', { onLine: true })
      const dir = findElement(Booked({ trip: t, row, cachedFiles: null, now: Date.parse('2027-03-01'), actions: { ...actions, onShow } }), (el) => el.type === Directions)!
      const link = Directions(dir.props as Parameters<typeof Directions>[0])
      const preventDefault = vi.fn()
      ;(link.props as { onClick: (e: { preventDefault: () => void }) => void }).onClick({ preventDefault })
      expect(preventDefault).not.toHaveBeenCalled()
      expect(onShow).not.toHaveBeenCalled()
    })

    it('stays in Tandem and focuses the stay on the saved map when offline', () => {
      const t = trip((raw) => {
        setCell(raw, 'Bookings', 'bk-0003', 'Booked', 'TRUE')
        setCell(raw, 'Stays', 'st-0001', 'Place ID', 'pl-gion')
      })
      const onShow = vi.fn()
      vi.stubGlobal('navigator', { onLine: false })
      const dir = findElement(Booked({ trip: t, row: stayRow(t), cachedFiles: null, now: Date.parse('2027-03-01'), actions: { ...actions, onShow } }), (el) => el.type === Directions)!
      const link = Directions(dir.props as Parameters<typeof Directions>[0])
      const preventDefault = vi.fn()
      ;(link.props as { onClick: (e: { preventDefault: () => void }) => void }).onClick({ preventDefault })
      expect(preventDefault).toHaveBeenCalledOnce()
      expect(onShow).toHaveBeenCalledWith('pl-gion')

      const noPin = trip((raw) => setCell(raw, 'Bookings', 'bk-0003', 'Booked', 'TRUE'))
      const onShowNoPin = vi.fn()
      const dirNoPin = findElement(Booked({ trip: noPin, row: stayRow(noPin), cachedFiles: null, now: Date.parse('2027-03-01'), actions: { ...actions, onShow: onShowNoPin } }), (el) => el.type === Directions)!
      const linkNoPin = Directions(dirNoPin.props as Parameters<typeof Directions>[0])
      const preventDefaultNoPin = vi.fn()
      ;(linkNoPin.props as { onClick: (e: { preventDefault: () => void }) => void }).onClick({ preventDefault: preventDefaultNoPin })
      expect(preventDefaultNoPin).toHaveBeenCalledOnce()
      expect(onShowNoPin).toHaveBeenCalledWith(null)
    })
  })
})
