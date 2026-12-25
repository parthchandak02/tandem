// The map day's Now and Next hero shows a booking code you can copy.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { zonedInstant } from '../shared/time'
import { TripHeader } from '../web/components/TripSheet'
import { addRow, docMark, setCell, trip } from './helpers'

const actions = { onOpen: () => {}, onTick: () => {}, onPlanIn: () => {}, onWallet: () => {}, onSpend: () => {}, onRate: () => {}, onWear: () => {}, onDoc: () => {} }
const at = (minutes: number) => zonedInstant('2027-04-12', minutes, 'Asia/Tokyo')
const booked = (code: string) => trip((raw) => {
  setCell(raw, 'Bookings', 'bk-0002', 'Booked', 'TRUE')
  setCell(raw, 'Bookings', 'bk-0002', 'Confirmation', code)
})
const withDoc = (linkedTo = 'bk-0002', edit?: Parameters<typeof trip>[0]) => trip((raw) => {
  addRow(raw, 'Documents', { ID: 'dc-0099', Title: 'Tea ticket', Kind: 'Ticket', Link: 'https://example.com/tea', 'Linked to': linkedTo })
  edit?.(raw)
})
const render = (t: ReturnType<typeof trip>, minutes: number, overrides?: Partial<typeof actions>, cachedFiles?: ReadonlySet<string> | null) => {
  const day = t.days.find((d) => d.day === 2)!
  return renderToStaticMarkup(createElement(TripHeader, { trip: t, day, now: at(minutes), cachedFiles, actions: { ...actions, ...overrides }, onDay: () => {} }))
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

describe('Trip header documents', () => {
  it('shows linked booking documents on the Now hero', () => {
    const html = render(withDoc('bk-0002'), 14 * 60)
    expect(html).toContain('>Now<')
    expect(html).toContain('Tea ceremony in Gion')
    expect(html).toMatch(/<button[^>]*>(?:(?!<\/button>).)*>Tea ticket<\/span>(?:(?!<\/button>).)*<\/button>/)
  })

  it('shows linked documents on the Next hero', () => {
    const html = render(withDoc('it-0005'), 12 * 60)
    expect(html).toContain('>Next, in 1 h<')
    expect(html).toContain('Tea ceremony in Gion')
    expect(html).toMatch(/<button[^>]*>(?:(?!<\/button>).)*>Tea ticket<\/span>(?:(?!<\/button>).)*<\/button>/)
  })

  it('finds booking documents via itemIds even without a Booking ID on the item', () => {
    const t = withDoc('bk-0002', (raw) => setCell(raw, 'Itinerary', 'it-0005', 'Booking ID', ''))
    const html = render(t, 14 * 60)
    expect(html).toContain('Tea ticket')
  })

  it('leaves documents off when a different plan is on now', () => {
    const html = render(withDoc('bk-0002'), 9 * 60)
    expect(html).toContain('Fushimi Inari')
    expect(html).not.toContain('Tea ticket')
  })

  it('leaves out document links when no viewer is provided', () => {
    const html = render(withDoc('bk-0002'), 14 * 60, { onDoc: undefined })
    expect(html).toContain('Tea ceremony in Gion')
    expect(html).not.toContain('Tea ticket')
  })

  it('marks each file as Offline, Not saved or Needs signal on Now and Next', () => {
    const t = withDoc('bk-0002', (raw) => {
      addRow(raw, 'Documents', { ID: 'dc-0100', Title: 'Tea pass', Kind: 'Ticket', File: '/files/sample/pass.pdf', 'Linked to': 'bk-0002' })
      addRow(raw, 'Documents', { ID: 'dc-0101', Title: 'Tea map', Kind: 'Ticket', File: '/files/sample/map.pdf', 'Linked to': 'bk-0002' })
    })
    for (const minutes of [14 * 60, 12 * 60]) {
      const html = render(t, minutes, {}, new Set(['/files/sample/pass.pdf']))
      expect(docMark(html, 'Tea ticket')).toBe('Needs signal')
      expect(docMark(html, 'Tea pass')).toBe('Offline')
      expect(docMark(html, 'Tea map')).toBe('Not saved')
    }
    // Until the phone has been checked, an upload claims nothing.
    expect(docMark(render(t, 14 * 60), 'Tea pass')).toBe('')
  })
})
