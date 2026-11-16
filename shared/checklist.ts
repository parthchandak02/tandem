// Categories for a new checklist task. A new trip starts with an empty list, so the
// Add sheet still has something to choose.

/** Offered on every trip, then any category the trip already uses. */
export const CHECKLIST_CATEGORIES = ['Documents', 'Bookings', 'Packing', 'Money'] as const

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
