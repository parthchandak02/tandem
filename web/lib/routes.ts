// Where each address leads. Four places (Plan, Bookings, Lists, Money), and the map is a view of
// the Plan. Older addresses still work, since reminders and saved links use them.

/** The screens that stay mounted. Map and Plan are two views of the same tab. */
export type Tab = 'Map' | 'Plan' | 'Bookings' | 'Lists' | 'Money'
export const TABS: Tab[] = ['Map', 'Plan', 'Bookings', 'Lists', 'Money']
export type ListPart = 'Checklist' | 'Packing' | 'Clothes' | 'Checks' | 'Deleted'

export interface Route {
  tab: Tab
  list: ListPart
  /** Bookings shows what's booked instead of what's left. */
  booked: boolean
  /** A stay or booking to open. */
  id: string
}

const LISTS: Record<string, ListPart> = { Checklist: 'Checklist', Ideas: 'Checklist', Packing: 'Packing', Clothes: 'Clothes', Checks: 'Checks', Deleted: 'Deleted' }

export function parseRoute(hash: string, fallback: Tab): Route {
  const [first = '', part = '', id = ''] = hash.replace(/^#/, '').split('/')
  const to = (tab: Tab, more: Partial<Route> = {}): Route => ({ tab, list: 'Checklist', booked: false, id: '', ...more })
  switch (first) {
    case 'Map': case 'Today': return to('Map')
    case 'Plan': return to('Plan')
    case 'Money': return to('Money')
    case 'Wallet': return to('Bookings', { booked: true })
    case 'Bookings': return to('Bookings', { booked: part === 'Booked', id })
    case 'Wear': return to('Lists', { list: part === 'Packing' ? 'Packing' : 'Clothes' })
    case 'Lists':
      if (part === 'Docs') return to('Bookings', { booked: true })
      if (!part || part in LISTS) return to('Lists', { list: LISTS[part] ?? 'Checklist' })
      return to('Bookings', { id: id || part })
    default: return to(fallback)
  }
}
