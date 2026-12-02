import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { allAlerts } from '../shared/alerts'
import { bookByValue, bookedCells, bookingContext, bookingQueue, claimedBy, claudePrompt, CLAIM_MS, deadlineTag, hasOfflineDoc, missingOfflineDocs } from '../shared/booking'
import { overlay } from '../shared/changes'
import { blankPerson } from '../shared/people'
import { parseTrip } from '../shared/trip'
import { BookedDocPrompt, BookFlow, DueLine, MarkBookedForm, submitMarkBooked } from '../web/components/BookFlow'
import { addRow, doc, setCell, trip } from './helpers'

describe('the booking queue', () => {
  it('puts the earliest deadline first, then priority, then the bigger spend', () => {
    expect(bookingQueue(trip()).map((b) => b.id)).toEqual(['bk-0001', 'bk-0004', 'bk-0003', 'bk-0002', 'bk-0005'])
  })

  it('leaves out what is booked', () => {
    expect(bookingQueue(trip((raw) => setCell(raw, 'Bookings', 'bk-0001', 'Booked', 'TRUE')))[0].id).toBe('bk-0004')
  })

  it('lets a claim lapse after three hours', () => {
    const now = Date.parse('2027-03-01T10:00:00Z')
    const b = { ...trip().bookings[0], startedBy: 'Sam', startedAt: new Date(now - 60_000).toISOString() }
    expect(claimedBy(b, now)).toBe('Sam')
    expect(claimedBy(b, now + CLAIM_MS)).toBeNull()
  })

  it('ignores a claim once the booking is already marked booked', () => {
    const now = Date.parse('2027-03-01T10:00:00Z')
    const b = { ...trip().bookings[0], booked: true, startedBy: 'Sam', startedAt: new Date(now - 60_000).toISOString() }
    expect(claimedBy(b, now)).toBeNull()
  })
})

describe('what it takes to book one', () => {
  it('gathers plans, documents and codes, and warns while a visa is pending', () => {
    const t = trip((raw) => {
      addRow(raw, 'Checklist', { ID: 'ck-0009', Category: 'Documents', Task: 'Japan visa for Sam', Done: 'FALSE' })
      addRow(raw, 'Documents', { ID: 'dc-stay', Title: 'Hotel voucher PDF', Kind: 'Confirmation', File: '/files/sample/hotel.pdf', 'Linked to': 'st-0001' })
    })
    const sam = { ...blankPerson('Sam'), codes: [{ id: 'c1', label: 'Hotel Kyoto rewards', code: 'HK9', notes: '' }] }
    const ctx = bookingContext(t, t.bookings.find((b) => b.id === 'bk-0003')!, [sam], '2027-03-02')
    expect(ctx.documents.map((d) => d.id)).toEqual(['dc-0001', 'dc-stay'])
    expect(ctx.codes.map((c) => c.code.code)).toEqual(['HK9'])
    expect(ctx.cautions).toEqual(['Not done yet: Japan visa for Sam. Choose a refundable rate until it is.', 'Past its book-by date by 1 day: check it\'s still available.'])
  })

  it('writes a prompt that names the trip and booking for Claude', () => {
    const t = trip()
    const p = claudePrompt(t, t.bookings[0], 'Sam')
    expect(p).toContain('trip sample, booking bk-0001')
    expect(p).toContain('Stop before paying')
  })
})

describe('deadline tags', () => {
  const now = Date.parse('2027-03-01T18:00:00Z')
  const b = (bookBy: string, extra = {}) => ({ ...trip().bookings[0], bookBy, ...extra })
  it('says one word: Late, Today, Tomorrow, a weekday, or a date', async () => {
    const { deadlineTag } = await import('../shared/booking')
    expect(deadlineTag(b('2027-02-01'), '2027-03-01', now)).toEqual({ text: 'Late', tone: 'late' })
    expect(deadlineTag(b('2027-03-01'), '2027-03-01', now)?.text).toBe('Today')
    expect(deadlineTag(b('2027-03-02'), '2027-03-01', now)?.text).toBe('Tomorrow')
    expect(deadlineTag(b('2027-03-04'), '2027-03-01', now)?.text).toBe('Thu')
    expect(deadlineTag(b('2027-03-20'), '2027-03-01', now)?.text).toBe('20 Mar')
    expect(deadlineTag(b('2027-03-20', { booked: true }), '2027-03-01', now)?.text).toBe('Booked')
    expect(deadlineTag(b('2027-03-20', { startedBy: 'Sam', startedAt: new Date(now - 60_000).toISOString() }), '2027-03-01', now)?.text).toBe('Sam booking')
    expect(deadlineTag(b(''), '2027-03-01', now)).toBeNull()
  })

  it('survives a book-by typed day-first, which used to crash the tag', async () => {
    const { toIsoDate } = await import('../shared/doc')
    const { deadlineTag } = await import('../shared/booking')
    const bookBy = toIsoDate('25/12/2027')
    expect(bookBy).toBe('2027-12-25')
    expect(deadlineTag(b(bookBy), '2027-12-01', now)?.text).toBe('25 Dec')
  })

  it('treats an impossible book-by as missing, instead of crashing the tag', async () => {
    const { toIsoDate } = await import('../shared/doc')
    const { deadlineTag } = await import('../shared/booking')
    // Typed or pasted as ISO with month 13, or as a month name with day 32.
    expect(deadlineTag(b(toIsoDate('2027-13-01')), '2027-03-01', now)).toBeNull()
    expect(deadlineTag(b(toIsoDate('Jan 32, 2027')), '2027-03-01', now)).toBeNull()
  })
})

describe('booking groups', () => {
  it('sorts bookings by what they are, from their links first', async () => {
    const { bookingGroup, groupedBookings, groupOfChip } = await import('../shared/booking')
    const t = trip((raw) => {
      addRow(raw, 'Bookings', { ID: 'bk-0009', What: 'Travel insurance for both', Booked: 'FALSE' })
      addRow(raw, 'Bookings', { ID: 'bk-car', What: 'Rental car Christchurch to Queenstown', Booked: 'FALSE', 'Book by': '2027-03-10' })
      addRow(raw, 'Bookings', { ID: 'bk-meal', What: 'Dinner tasting menu', Booked: 'TRUE', 'Book by': '2027-03-01' })
      addRow(raw, 'Itinerary', {
        ID: 'it-meal', Day: 'Day 2', Date: '2027-04-12', Kind: 'Meal', Plan: 'Tasting menu', Status: 'Booked', 'Booking ID': 'bk-meal',
      })
    })
    const group = (id: string) => bookingGroup(t, t.bookings.find((b) => b.id === id)!)
    expect(group('bk-0001')).toBe('Flights') // linked to flights
    expect(group('bk-0003')).toBe('Stays') // linked to a stay
    expect(group('bk-0002')).toBe('Activities')
    expect(group('bk-0009')).toBe('Visas and insurance')
    expect(group('bk-car')).toBe('Car')
    expect(group('bk-meal')).toBe('Dining')
    expect(groupOfChip('Visas')).toBe('Visas and insurance')
    expect(groupOfChip('Car')).toBe('Car')
    const groups = groupedBookings(t)
    expect(groups.map((g) => g.group)).toEqual(['Visas and insurance', 'Flights', 'Stays', 'Car', 'Activities', 'Dining'])
    const dining = groups.find((g) => g.group === 'Dining')!
    expect(dining.booked).toBe(1)
    expect(dining.bookings.map((b) => b.id)).toEqual(['bk-meal'])
  })

  it('opens a stay booking on the stay card, and everything else in its list', async () => {
    const { bookingTarget } = await import('../shared/booking')
    const t = trip()
    expect(bookingTarget(t, t.bookings.find((b) => b.id === 'bk-0003')!)).toEqual({ hash: 'Lists/Stays', rowId: 'st-0001' })
    expect(bookingTarget(t, t.bookings.find((b) => b.id === 'bk-0001')!)).toEqual({ hash: 'Lists/Flights', rowId: 'bk-0001' })
    expect(bookingTarget(t, t.bookings.find((b) => b.id === 'bk-0002')!)).toEqual({ hash: 'Lists/Activities', rowId: 'bk-0002' })
  })
})

describe('Mark booked form cells and pre-fill', () => {
  it('records confirmation, paid total, currency and cancel-by date, and preserves 0', () => {
    expect(bookedCells('Sam', { confirmation: ' RYO-77 ', paid: ' 58000 ', currency: 'USD', cancel: ' 2027-04-01 ' })).toEqual({
      Booked: 'TRUE',
      'Booked by': 'Sam',
      'Started by': '',
      'Started at': '',
      Confirmation: 'RYO-77',
      'Cost total': '58000',
      Currency: 'USD',
      'Cancel by': '2027-04-01',
    })

    expect(bookedCells('Sam', { confirmation: '', paid: '0', currency: 'JPY', cancel: '' })).toEqual({
      Booked: 'TRUE',
      'Booked by': 'Sam',
      'Started by': '',
      'Started at': '',
      Confirmation: '',
      'Cost total': '0',
      Currency: 'JPY',
      'Cancel by': '',
    })
  })

  it('clears Confirmation, Cancel by and Cost total back to empty string without writing Currency', () => {
    const d = doc()
    const row = d.tabs.Bookings.find((r) => r.ID === 'bk-0001')!
    row.Booked = 'TRUE'
    row.Confirmation = 'RYO-77'
    row['Cost total'] = '58000'
    row.Currency = 'USD'
    row['Cancel by'] = '2027-04-01'

    const cells = bookedCells('Alex', { confirmation: '  ', paid: '', currency: 'USD', cancel: '' })
    expect(cells).toEqual({
      Booked: 'TRUE',
      'Booked by': 'Alex',
      'Started by': '',
      'Started at': '',
      Confirmation: '',
      'Cost total': '',
      'Cancel by': '',
    })
    expect('Currency' in cells).toBe(false)

    const edits = Object.entries(cells).map(([column, value], idx) => ({
      op: 'set' as const,
      id: `c-${idx}`,
      tripId: d.tripId,
      tab: 'Bookings' as const,
      rowId: 'bk-0001',
      column,
      newValue: value,
      oldValue: row[column] ?? '',
      at: '2027-03-01T10:00:00Z',
    }))
    const updated = parseTrip(overlay(d, edits)).bookings.find((b) => b.id === 'bk-0001')!
    expect(updated.booked).toBe(true)
    expect(updated.confirmation).toBe('')
    expect(updated.costTotal).toBeNull()
    expect(updated.cancelBy).toBe('')
  })

  it('pre-fills paid, confirmation, currency and cancel-by in SSR markup', () => {
    const t = trip()
    const base = t.bookings[0]
    const filledHtml = renderToStaticMarkup(
      createElement(MarkBookedForm, {
        trip: t,
        booking: { ...base, booked: true, confirmation: 'RYO-77', costTotal: 58000, currency: 'USD', cancelBy: '2027-04-01' },
        who: 'Alex',
        onBooked: () => {},
        onDone: () => {},
        onAddDoc: () => {},
      }),
    )
    expect(filledHtml).toMatch(/<input[^>]*name="confirmation"[^>]*value="RYO-77"/)
    expect(filledHtml).toMatch(/<input[^>]*name="paid"[^>]*value="58000"/)
    expect(filledHtml).toMatch(/<input[^>]*type="hidden"[^>]*name="currency"[^>]*value="USD"/)
    expect(filledHtml).toMatch(/<input[^>]*name="cancel"[^>]*value="2027-04-01"/)

    const zeroHtml = renderToStaticMarkup(
      createElement(MarkBookedForm, {
        trip: t,
        booking: { ...base, booked: true, costTotal: 0 },
        who: 'Alex',
        onBooked: () => {},
        onDone: () => {},
        onAddDoc: () => {},
      }),
    )
    expect(zeroHtml).toMatch(/<input[^>]*name="paid"[^>]*value="0"/)

    const emptyHtml = renderToStaticMarkup(
      createElement(MarkBookedForm, {
        trip: t,
        booking: { ...base, booked: true, confirmation: '', costTotal: null, cancelBy: '' },
        who: 'Alex',
        onBooked: () => {},
        onDone: () => {},
        onAddDoc: () => {},
      }),
    )
    expect(emptyHtml).toMatch(/<input[^>]*name="paid"[^>]*value=""/)
  })

  it('flags booked items missing an offline confirmation file and keeps the add-document action visible', () => {
    const t = trip((raw) => {
      // bk-0001: booked + uploaded file -> ok
      setCell(raw, 'Bookings', 'bk-0001', 'Booked', 'TRUE')
      addRow(raw, 'Documents', {
        ID: 'dc-file',
        Title: 'Flight ticket PDF',
        Kind: 'Confirmation',
        File: '/files/sample/flights.pdf',
        'File name': 'flights.pdf',
        'Linked to': 'bk-0001',
      })
      // bk-0003: booked + link only (dc-0001 in sample has Link only) -> gap
      setCell(raw, 'Bookings', 'bk-0003', 'Booked', 'TRUE')
      // bk-0004: booked + no docs -> gap
      setCell(raw, 'Bookings', 'bk-0004', 'Booked', 'TRUE')
    })

    expect(hasOfflineDoc(t, 'bk-0001')).toBe(true)
    expect(hasOfflineDoc(t, 'bk-0003')).toBe(false)
    expect(hasOfflineDoc(t, 'bk-0004')).toBe(false)
    expect(missingOfflineDocs(t).map((b) => b.id)).toEqual(['bk-0003', 'bk-0004'])

    // MarkBookedForm shows the gap when no file is uploaded, and hides it when an offline file exists.
    const withFileForm = renderToStaticMarkup(
      createElement(MarkBookedForm, {
        trip: t,
        booking: t.bookings.find((b) => b.id === 'bk-0001')!,
        who: 'Alex',
        onBooked: () => {},
        onDone: () => {},
        onAddDoc: () => {},
      }),
    )
    expect(withFileForm).not.toContain('No offline confirmation file yet')
    expect(withFileForm).toContain('Add the confirmation as a document')

    const linkOnlyForm = renderToStaticMarkup(
      createElement(MarkBookedForm, {
        trip: t,
        booking: t.bookings.find((b) => b.id === 'bk-0003')!,
        who: 'Alex',
        onBooked: () => {},
        onDone: () => {},
        onAddDoc: () => {},
      }),
    )
    expect(linkOnlyForm).toContain('No offline confirmation file yet')
    expect(linkOnlyForm).toContain('Add the confirmation as a document')

    // BookFlow opened on a booked item without an offline file shows the gap and the add-document action.
    const bookedCardHtml = renderToStaticMarkup(
      createElement(BookFlow, {
        trip: t,
        who: 'Alex',
        now: Date.parse('2027-03-01T18:00:00Z'),
        startId: 'bk-0003',
        actions: { onClaim: () => {}, onBooked: () => {}, onUnbook: () => {}, onBookBy: () => {}, onRemove: () => {}, onDoc: () => {}, onAddDoc: () => {} },
        onClose: () => {},
      }),
    )
    expect(bookedCardHtml).toContain('No offline confirmation file yet')
    expect(bookedCardHtml).toContain('Add the confirmation as a document')
  })

  it('prompts to add an offline document after submitting when none exists, and triggers onAddDoc before dismissing', () => {
    const t = trip((raw) => {
      addRow(raw, 'Documents', {
        ID: 'dc-file',
        Title: 'Flight ticket PDF',
        Kind: 'Confirmation',
        File: '/files/sample/flights.pdf',
        'File name': 'flights.pdf',
        'Linked to': 'bk-0001',
      })
    })
    const values = { confirmation: 'RYO-77', paid: '58000', currency: 'JPY', cancel: '2027-04-01' }

    // Booking with an offline file saves and dismisses immediately without prompting.
    const withFileBooked = vi.fn()
    const withFileDone = vi.fn()
    const withFilePrompt = vi.fn()
    submitMarkBooked(t, t.bookings.find((b) => b.id === 'bk-0001')!, 'Alex', values, {
      onBooked: withFileBooked,
      onDone: withFileDone,
      onPromptDoc: withFilePrompt,
    })
    expect(withFileBooked).toHaveBeenCalledTimes(1)
    expect(withFileDone).toHaveBeenCalledTimes(1)
    expect(withFilePrompt).not.toHaveBeenCalled()

    // Booking without an offline file saves and opens the prompt instead of dismissing.
    const noFileBooking = t.bookings.find((b) => b.id === 'bk-0004')!
    const noFileBooked = vi.fn()
    const noFileDone = vi.fn()
    const noFilePrompt = vi.fn()
    submitMarkBooked(t, noFileBooking, 'Alex', values, {
      onBooked: noFileBooked,
      onDone: noFileDone,
      onPromptDoc: noFilePrompt,
    })
    expect(noFileBooked).toHaveBeenCalledWith(noFileBooking, bookedCells('Alex', values))
    expect(noFilePrompt).toHaveBeenCalledTimes(1)
    expect(noFileDone).not.toHaveBeenCalled()

    // Prompt renders the shortcut and invokes onAddDoc(booking.id) or onDone().
    const onAddDoc = vi.fn()
    const onDone = vi.fn()
    const promptHtml = renderToStaticMarkup(
      createElement(BookedDocPrompt, { booking: noFileBooking, hasFile: false, onAddDoc, onDone }),
    )
    expect(promptHtml).toContain(`Booked ${noFileBooking.what}`)
    expect(promptHtml).toContain('No offline confirmation file yet')
    expect(promptHtml).toContain('Add confirmation document')
    expect(promptHtml).toContain('Not now')

    const textOf = (node: ReactNode): string => {
      if (typeof node === 'string' || typeof node === 'number') return String(node)
      if (Array.isArray(node)) return node.map(textOf).join('')
      if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children)
      return ''
    }
    const buttons = (node: ReactNode): ReactElement<{ onClick?: () => void; children?: ReactNode }>[] => {
      if (Array.isArray(node)) return node.flatMap(buttons)
      if (!isValidElement<{ onClick?: () => void; children?: ReactNode }>(node)) return []
      const own = node.type === 'button' ? [node] : []
      return [...own, ...buttons(node.props.children)]
    }

    const tree = BookedDocPrompt({ booking: noFileBooking, hasFile: false, onAddDoc, onDone })
    const renderedButtons = buttons(tree)
    const addBtn = renderedButtons.find((b) => textOf(b).includes('Add confirmation document'))!
    const dismissBtn = renderedButtons.find((b) => textOf(b).includes('Not now'))!

    addBtn.props.onClick?.()
    expect(onAddDoc).toHaveBeenCalledWith('bk-0004')
    expect(onDone).not.toHaveBeenCalled()

    dismissBtn.props.onClick?.()
    expect(onDone).toHaveBeenCalledTimes(1)

    // Once an offline file exists, the prompt offers Done instead of Add confirmation document.
    const savedHtml = renderToStaticMarkup(
      createElement(BookedDocPrompt, { booking: noFileBooking, hasFile: true, onAddDoc, onDone }),
    )
    expect(savedHtml).toContain('Offline confirmation file saved.')
    expect(savedHtml).toContain('Done')
    expect(savedHtml).not.toContain('Add confirmation document')
  })
})

describe('setting a book-by date on a booking with none', () => {
  const zone = 'America/Los_Angeles'
  const now = Date.parse('2027-03-01T18:00:00Z')
  const withBookBy = (value: string) => trip((raw) => setCell(raw, 'Bookings', 'bk-0005', 'Book by', value))

  it('keeps only a real ISO day, and an empty value clears it', () => {
    expect(bookByValue(' 2027-03-05 ')).toBe('2027-03-05')
    expect(bookByValue('')).toBe('')
    expect(bookByValue('5 March')).toBe('')
    expect(bookByValue('2027-13-45')).toBe('')
  })

  it('with no date the booking sorts last, has no tag and never alerts', () => {
    const t = withBookBy(bookByValue(''))
    const rail = t.bookings.find((b) => b.id === 'bk-0005')!
    expect(bookingQueue(t).at(-1)?.id).toBe('bk-0005')
    expect(deadlineTag(rail, '2027-03-01', now)).toBeNull()
    expect(allAlerts(t, { now, zone }).some((a) => a.body.includes('Rail passes'))).toBe(false)
  })

  it('once a date is saved it sorts, tags and alerts like any other booking', () => {
    const t = withBookBy(bookByValue('2027-03-05'))
    const rail = t.bookings.find((b) => b.id === 'bk-0005')!
    expect(bookingQueue(t).map((b) => b.id).indexOf('bk-0005')).toBeLessThan(bookingQueue(t).map((b) => b.id).indexOf('bk-0002'))
    expect(deadlineTag(rail, '2027-03-01', now)).toEqual({ text: 'Fri', tone: 'soon' })
    const today = allAlerts(t, { now, zone }).find((a) => a.key === 'book:2027-03-05:0')
    expect(today?.body).toBe('Rail passes')
  })

  it('offers Set date on the due line only while the booking is not booked', () => {
    const rail = { ...withBookBy('').bookings.find((b) => b.id === 'bk-0005')! }
    const line = (b: typeof rail) => renderToStaticMarkup(createElement(DueLine, { booking: b, today: '2027-03-01', onBookBy: () => {} }))
    expect(line(rail)).toContain('No deadline')
    expect(line(rail)).toContain('Set date')
    expect(line(rail)).toContain('data-edit')
    expect(line({ ...rail, booked: true })).not.toContain('Set date')
  })
})

describe('removing an unneeded booking', () => {
  it('offers "Not needed, remove" only while the booking is not booked', () => {
    const t = trip()
    const html = (startId: string, tr = t) =>
      renderToStaticMarkup(
        createElement(BookFlow, {
          trip: tr,
          who: 'Alex',
          now: Date.parse('2027-03-01T18:00:00Z'),
          startId,
          actions: { onClaim: () => {}, onBooked: () => {}, onUnbook: () => {}, onBookBy: () => {}, onRemove: () => {}, onDoc: () => {}, onAddDoc: () => {} },
          onClose: () => {},
        }),
      )

    const unbooked = html('bk-0005')
    expect(unbooked).toContain('Not needed, remove')
    expect(unbooked).toMatch(/<button[^>]*data-edit[^>]*>Not needed, remove<\/button>/)

    const bookedTrip = trip((raw) => setCell(raw, 'Bookings', 'bk-0003', 'Booked', 'TRUE'))
    const booked = html('bk-0003', bookedTrip)
    expect(booked).not.toContain('Not needed, remove')
  })

  it('drops a deleted booking from the queue into deleted without touching linked plans or stays, and restores it', () => {
    const deleted = trip((raw) => setCell(raw, 'Bookings', 'bk-0002', 'Deleted', 'TRUE'))
    expect(deleted.bookings.some((b) => b.id === 'bk-0002')).toBe(false)
    expect(bookingQueue(deleted).some((b) => b.id === 'bk-0002')).toBe(false)
    expect(deleted.deleted).toContainEqual({ tab: 'Bookings', id: 'bk-0002', label: 'Tea ceremony', from: 'Bookings' })
    expect(deleted.items.some((i) => i.id === 'it-0005' && i.bookingId === 'bk-0002')).toBe(true)

    const stayDeleted = trip((raw) => setCell(raw, 'Bookings', 'bk-0003', 'Deleted', 'TRUE'))
    expect(stayDeleted.stays.some((s) => s.id === 'st-0001' && s.bookingId === 'bk-0003')).toBe(true)

    const restored = trip((raw) => {
      setCell(raw, 'Bookings', 'bk-0002', 'Deleted', 'TRUE')
      setCell(raw, 'Bookings', 'bk-0002', 'Deleted', '')
    })
    expect(restored.bookings.some((b) => b.id === 'bk-0002')).toBe(true)
    expect(bookingQueue(restored).some((b) => b.id === 'bk-0002')).toBe(true)
    expect(restored.deleted.some((d) => d.id === 'bk-0002')).toBe(false)
  })
})

