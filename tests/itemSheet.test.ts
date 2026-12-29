// The item sheet: the booking's state with Book, the code to copy, and the linked files.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { activeItemIndex, Page } from '../web/components/ItemSheet'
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

  it('keeps Directions as a maps-app link', () => {
    const { t, item } = tea()
    const html = render(t, item)
    expect(html).toContain('>Directions<')
    expect(html).toMatch(/href="https:\/\/maps\.apple\.com\/[^"]+"/)
    expect(html).toContain('target="_blank"')
  })
})

describe('activeItemIndex', () => {
  it('follows the current item when edits reorder the day or move it to another list', () => {
    const { t } = tea()
    const [first, second] = t.items.filter((i) => i.day === 2 && i.status !== 'Optional')
    expect(activeItemIndex([first, second], second.id, 1)).toBe(1)
    expect(activeItemIndex([second, first], second.id, 1)).toBe(0)
    const otherDay = t.items.filter((i) => i.day === 3)
    expect(activeItemIndex([...otherDay, second], second.id, 0)).toBe(otherDay.length)
  })

  it('clamps to a nearby card if the current item leaves the list, and handles empty lists', () => {
    const { t } = tea()
    const items = t.items.slice(0, 2)
    expect(activeItemIndex(items, 'missing', 5)).toBe(1)
    expect(activeItemIndex(items, 'missing', -1)).toBe(0)
    expect(activeItemIndex([], 'it-0005', 0)).toBe(-1)
  })
})
