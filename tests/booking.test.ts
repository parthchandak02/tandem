import { describe, expect, it } from 'vitest'
import { bookingContext, bookingQueue, claimedBy, claudePrompt, CLAIM_MS } from '../shared/booking'
import { blankPerson } from '../shared/people'
import { addRow, setCell, trip } from './helpers'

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
})

describe('what it takes to book one', () => {
  it('gathers plans, documents and codes, and warns while a visa is pending', () => {
    const t = trip((raw) => addRow(raw, 'Checklist', { ID: 'ck-0009', Category: 'Documents', Task: 'Japan visa for Sam', Done: 'FALSE' }))
    const sam = { ...blankPerson('Sam'), codes: [{ id: 'c1', label: 'Hotel Kyoto rewards', code: 'HK9', notes: '' }] }
    const ctx = bookingContext(t, t.bookings.find((b) => b.id === 'bk-0003')!, [sam], '2027-03-02')
    expect(ctx.documents.map((d) => d.id)).toEqual(['dc-0001'])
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
