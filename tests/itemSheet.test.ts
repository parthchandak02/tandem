// The item sheet: the booking's state with Book, the code to copy, and the linked files.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Page } from '../web/components/ItemSheet'
import { addRow, setCell, trip } from './helpers'

const noop = () => {}
const tea = (edit?: Parameters<typeof trip>[0]) => {
  const t = trip((raw) => {
    addRow(raw, 'Documents', { ID: 'dc-0099', Title: 'Tea ticket', Kind: 'Ticket', Link: 'https://example.com/tea', 'Linked to': 'bk-0002' })
    edit?.(raw)
  })
  return { t, item: t.items.find((i) => i.id === 'it-0005')! }
}
const render = (t: ReturnType<typeof trip>, item: ReturnType<typeof tea>['item'], open = true) =>
  renderToStaticMarkup(createElement(Page, { trip: t, item, onTick: noop, onEdit: noop, onSwap: noop, ...(open ? { onDoc: noop, onBookFlow: noop } : {}) }))

describe('ItemSheet page', () => {
  it('shows the linked docs as pills', () => {
    const { t, item } = tea()
    expect(render(t, item)).toContain('Tea ticket')
  })

  it('shows Not booked yet with a Book button when unbooked', () => {
    const { t, item } = tea()
    const html = render(t, item)
    expect(html).toContain('Not booked yet')
    expect(html).toMatch(/<button data-edit="true"[^>]*>(?:(?!<\/button>).)*Book<\/button>/)
  })

  it('makes the confirmation code a copy button, and drops Book once booked', () => {
    const { t, item } = tea((raw) => {
      setCell(raw, 'Bookings', 'bk-0002', 'Booked', 'TRUE')
      setCell(raw, 'Bookings', 'bk-0002', 'Confirmation', 'TEA123')
    })
    const html = render(t, item)
    expect(html).toContain('aria-label="Copy confirmation TEA123"')
    expect(html).toContain('Booked')
    expect(html).not.toContain('Not booked yet')
    expect(html).not.toMatch(/>Book<\/button>/)
    expect(html).not.toContain('Confirmation:')
  })

  it('leaves out doc pills and Book when nothing opens them', () => {
    const { t, item } = tea()
    const html = render(t, item, false)
    expect(html).not.toContain('Tea ticket')
    expect(html).not.toMatch(/>Book<\/button>/)
    expect(html).toContain('Not booked yet')
  })
})
