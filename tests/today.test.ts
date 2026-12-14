// Day-of Now and Next tickets show a booking code you can copy.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { zonedInstant } from '../shared/time'
import { Today } from '../web/screens/Today'
import { setCell, trip } from './helpers'

const actions = { onTick: () => {}, onPlanIn: () => {}, onEdit: () => {}, onSwap: () => {}, onBooked: () => {}, onChecklist: () => {} }
const at = (minutes: number) => zonedInstant('2027-04-12', minutes, 'Asia/Tokyo')
const booked = (code: string) => trip((raw) => {
  setCell(raw, 'Bookings', 'bk-0002', 'Booked', 'TRUE')
  setCell(raw, 'Bookings', 'bk-0002', 'Confirmation', code)
})
const render = (t: ReturnType<typeof trip>, minutes: number) =>
  renderToStaticMarkup(createElement(Today, { trip: t, now: at(minutes), actions }))

const tickets = (html: string) => html.split('class="ticket ').slice(1)

describe('Today tickets', () => {
  it('shows the confirmation in monospace on the Now ticket', () => {
    const html = render(booked('TEA123'), 14 * 60)
    const now = tickets(html).find((t) => t.startsWith('rounded-card bg-hot'))
    expect(now).toBeTruthy()
    expect(now).toContain('Tea ceremony in Gion')
    expect(now).toContain('font-mono')
    expect(now).toContain('>TEA123<')
    expect(now).toContain('aria-label="Copy confirmation TEA123"')
    expect(now).toContain('>Copy<')
  })

  it('shows the confirmation on the Next ticket when that plan is next', () => {
    const html = render(booked('TEA123'), 9 * 60)
    const parts = tickets(html)
    const now = parts.find((t) => t.startsWith('rounded-card bg-hot'))
    const next = parts.find((t) => t.startsWith('rounded-card bg-card'))
    expect(now).toContain('Fushimi Inari')
    expect(now).not.toContain('TEA123')
    expect(next).toContain('Tea ceremony in Gion')
    expect(next).toContain('font-mono')
    expect(next).toContain('>TEA123<')
    expect(next).toContain('aria-label="Copy confirmation TEA123"')
  })

  it('leaves the code off when the booking has none', () => {
    const html = render(trip(), 14 * 60)
    expect(html).not.toContain('Copy confirmation')
    expect(html).not.toContain('font-mono')
    expect(tickets(html).find((t) => t.startsWith('rounded-card bg-hot'))).toContain('Tea ceremony in Gion')
  })

  it('leaves the code off when the booking is not booked yet', () => {
    const t = trip((raw) => setCell(raw, 'Bookings', 'bk-0002', 'Confirmation', 'TEA123'))
    const html = render(t, 14 * 60)
    expect(html).not.toContain('TEA123')
    expect(html).not.toContain('Copy confirmation')
  })
})
