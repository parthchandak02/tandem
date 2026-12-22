// The map day's Now and Next hero shows a booking code you can copy.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { zonedInstant } from '../shared/time'
import { TripHeader } from '../web/components/TripSheet'
import { setCell, trip } from './helpers'

const actions = { onOpen: () => {}, onTick: () => {}, onPlanIn: () => {}, onWallet: () => {}, onSpend: () => {}, onRate: () => {}, onWear: () => {} }
const at = (minutes: number) => zonedInstant('2027-04-12', minutes, 'Asia/Tokyo')
const booked = (code: string) => trip((raw) => {
  setCell(raw, 'Bookings', 'bk-0002', 'Booked', 'TRUE')
  setCell(raw, 'Bookings', 'bk-0002', 'Confirmation', code)
})
const render = (t: ReturnType<typeof trip>, minutes: number) => {
  const day = t.days.find((d) => d.day === 2)!
  return renderToStaticMarkup(createElement(TripHeader, { trip: t, day, now: at(minutes), actions, onDay: () => {} }))
}

describe('Trip header confirmation', () => {
  it('shows the confirmation in monospace on the Now hero', () => {
    const html = render(booked('TEA123'), 14 * 60)
    expect(html).toContain('>Now<')
    expect(html).toContain('Tea ceremony in Gion')
    expect(html).toContain('font-mono')
    expect(html).toContain('>TEA123<')
    expect(html).toContain('aria-label="Copy confirmation TEA123"')
    expect(html).toContain('>Copy<')
  })

  it('shows the confirmation on the Next hero when that plan is next', () => {
    const html = render(booked('TEA123'), 12 * 60)
    expect(html).toContain('>Next, in 1 h<')
    expect(html).toContain('Tea ceremony in Gion')
    expect(html).toContain('font-mono')
    expect(html).toContain('>TEA123<')
    expect(html).toContain('aria-label="Copy confirmation TEA123"')
  })

  it('leaves the code off the Now hero when a different plan is on now', () => {
    const html = render(booked('TEA123'), 9 * 60)
    expect(html).toContain('Fushimi Inari')
    expect(html).not.toContain('TEA123')
    expect(html).not.toContain('Copy confirmation')
  })

  it('leaves the code off when the booking has none', () => {
    const html = render(trip(), 14 * 60)
    expect(html).toContain('Tea ceremony in Gion')
    expect(html).not.toContain('Copy confirmation')
    expect(html).not.toContain('font-mono')
  })

  it('leaves the code off when the booking is not booked yet', () => {
    const t = trip((raw) => setCell(raw, 'Bookings', 'bk-0002', 'Confirmation', 'TEA123'))
    const html = render(t, 14 * 60)
    expect(html).toContain('Tea ceremony in Gion')
    expect(html).not.toContain('TEA123')
    expect(html).not.toContain('Copy confirmation')
  })

  it('keeps Directions as a maps-app link', () => {
    const html = render(trip(), 9 * 60)
    expect(html).toContain('>Directions<')
    expect(html).toMatch(/href="https:\/\/maps\.apple\.com\/[^"]+"/)
    expect(html).toContain('target="_blank"')
  })
})
