// The packing list: checklist rows in the Packing category, so both phones share the ticks. Each
// row says whose bag it goes in (blank is shared), how many, what part of the suitcase it belongs
// to and whether it still has to be bought.
import type { Row } from './doc'
import type { ChecklistItem, Trip } from './trip'
import { kindOf, type WearKind } from './wear'

export const PACKING = 'Packing'
/** The tab for things the travellers bring one of between them. */
export const SHARED = 'Shared'

/** The parts of a suitcase, in the order people pack. A list can add its own after these. */
export const PACK_GROUPS = ['Everyday', 'Warm days', 'Cold and mountain', 'Water', 'Travel and dinners', 'Sleep and underwear', 'Accessories', 'Shoes', 'Gear', 'Toiletries'] as const

const KIND_GROUP: Record<WearKind, (typeof PACK_GROUPS)[number]> = {
  top: 'Everyday', bottom: 'Everyday', jacket: 'Cold and mountain', layer: 'Cold and mountain', swim: 'Water', smart: 'Travel and dinners', shoe: 'Shoes', hat: 'Accessories', under: 'Sleep and underwear',
}

export const packItems = (trip: Trip) => trip.checklist.filter((c) => c.category === PACKING)

/** How many things that is: five tees count as five. */
export const countOf = (items: ChecklistItem[]) => items.reduce((n, c) => n + c.count, 0)

/** Whose list a row is on: a traveller's, or Shared for anyone else's. */
export const ownerOf = (trip: Trip, c: ChecklistItem) => (trip.travellers.includes(c.forWho) ? c.forWho : SHARED)

/** Where a new thing goes: clothes by what kind they are, anything shared with the gear. */
export const groupFor = (task: string, who: string): string => (who === SHARED ? 'Gear' : KIND_GROUP[kindOf(task)])

export interface PackGroup {
  label: string
  items: ChecklistItem[]
  /** Things in it, counting five tees as five. */
  total: number
}

/** One list in suitcase order, skipping empty groups. */
export function packGroups(trip: Trip, items: ChecklistItem[]): PackGroup[] {
  const by = new Map<string, ChecklistItem[]>()
  for (const c of items) {
    const label = c.group.trim() || groupFor(c.task, ownerOf(trip, c))
    by.set(label, [...(by.get(label) ?? []), c])
  }
  const order: readonly string[] = PACK_GROUPS
  const at = (label: string) => (order.includes(label) ? order.indexOf(label) : order.length)
  return [...by].sort(([a], [b]) => at(a) - at(b)).map(([label, list]) => ({ label, items: list, total: countOf(list) }))
}

/** A new row for the list. */
export const packRow = (task: string, who: string, notes = ''): Row => ({
  Category: PACKING, Task: task, For: who === SHARED ? '' : who, Count: '1', Group: groupFor(task, who), Notes: notes, Done: 'FALSE',
})
