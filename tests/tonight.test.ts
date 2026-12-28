// Tonight in Trip mode: the stay's files and its booking state, one tap from the map.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Tonight } from '../web/components/TripSheet'
import { addRow, docMark, setCell, trip } from './helpers'

const day2 = (t: ReturnType<typeof trip>) => t.days.find((d) => d.day === 2)!
const actions = { onDoc: () => {}, onBookFlow: () => {} }

describe('Tonight', () => {
  it('shows the stay booking docs as pills', () => {
    const t = trip()
    const html = renderToStaticMarkup(createElement(Tonight, { trip: t, day: day2(t), actions }))
    expect(html).toContain('Hotel Kyoto confirmation')
  })

  it('marks each file as Offline, Not saved or Needs signal', () => {
    const t = trip((raw) => {
      addRow(raw, 'Documents', { ID: 'dc-0100', Title: 'Hotel voucher', Kind: 'Confirmation', File: '/files/sample/voucher.pdf', 'Linked to': 'bk-0003' })
      addRow(raw, 'Documents', { ID: 'dc-0101', Title: 'Hotel map', Kind: 'Other', File: '/files/sample/map.pdf', 'Linked to': 'bk-0003' })
    })
    const html = renderToStaticMarkup(createElement(Tonight, { trip: t, day: day2(t), cachedFiles: new Set(['/files/sample/voucher.pdf']), actions }))
    expect(docMark(html, 'Hotel Kyoto confirmation')).toBe('Needs signal')
    expect(docMark(html, 'Hotel voucher')).toBe('Offline')
    expect(docMark(html, 'Hotel map')).toBe('Not saved')
  })

  it('shows Not booked yet with a Book button when the stay is unbooked', () => {
    const t = trip()
    const html = renderToStaticMarkup(createElement(Tonight, { trip: t, day: day2(t), actions }))
    expect(html).toContain('Not booked yet')
    expect(html).toMatch(/<button data-edit="true"[^>]*>(?:(?!<\/button>).)*Book<\/button>/)
  })

  it('shows Booked and no Book button once booked', () => {
    const t = trip((raw) => setCell(raw, 'Bookings', 'bk-0003', 'Booked', 'TRUE'))
    const html = renderToStaticMarkup(createElement(Tonight, { trip: t, day: day2(t), actions }))
    expect(html).toContain('Booked')
    expect(html).not.toContain('Not booked yet')
    expect(html).not.toMatch(/>Book<\/button>/)
  })

  it('leaves out the doc pills and Book when nothing opens them', () => {
    const t = trip()
    const html = renderToStaticMarkup(createElement(Tonight, { trip: t, day: day2(t) }))
    expect(html).not.toContain('Hotel Kyoto confirmation')
    expect(html).not.toMatch(/>Book<\/button>/)
  })

  it('keeps Directions as a maps-app link', () => {
    const t = trip()
    const html = renderToStaticMarkup(createElement(Tonight, { trip: t, day: day2(t), actions }))
    expect(html).toContain('>Directions<')
    expect(html).toMatch(/href="https:\/\/maps\.apple\.com\/[^"]+"/)
    expect(html).toContain('target="_blank"')
  })
})
