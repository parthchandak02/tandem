// Categories for a new checklist task. A new trip starts with an empty list, so the
// Add sheet still has something to choose. Due can be a real date or a short note
// like "Early March", so the list has to show either form clearly.

import { toIsoDate } from './doc'
import { dayLabel } from './time'

/** Offered on every trip, then any category the trip already uses. */
export const CHECKLIST_CATEGORIES = ['Documents', 'Bookings', 'Packing', 'Money'] as const

/** How a checklist due shows: a calendar day as "Sun 24 Jan", or the short note as typed. */
export function dueLabel(due: string): string {
  const t = (due ?? '').trim()
  if (!t) return ''
  const iso = toIsoDate(t)
  return iso ? dayLabel(iso) : t
}

/** Standard categories first, then the trip's own, with blanks and repeats left out. */
export function checklistCategories(existing: readonly string[]): [string, ...string[]] {
  const out: string[] = [...CHECKLIST_CATEGORIES]
  const seen = new Set<string>(out)
  for (const raw of existing) {
    const name = raw.trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    out.push(name)
  }
  return out as [string, ...string[]]
}
