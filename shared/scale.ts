// The expanded day: list rows spaced by the clock. A long plan is a tall row, and the time between
// plans shows as a gap, labelled once it's worth knowing about. Long gaps fold to a fixed height so
// a day with an empty afternoon still fits on a phone.
import { itemEnd, itemStart } from './time'
import type { Item, Trip } from './trip'

/** About 37 px an hour: a 4 h hike is clearly the big thing of the day, and a day still scrolls. */
export const PX_PER_MINUTE = 0.62
/** A row never gets shorter than the list's own row, so short plans stay easy to tap. */
export const MIN_ROW = 56
/** Gaps from this long get a "free" label; shorter ones are just space. */
export const LABEL_GAP = 30
/** Gaps longer than this fold to FOLDED px, drawn dashed. */
export const FOLD_GAP = 60
export const FOLDED = 34
const LABEL_PX = 26

export interface RowScale {
  /** The row's height, from how long the plan lasts. */
  height: number
  /** Minutes free before this plan, after the plan above it ends. 0 when none or unknown. */
  freeBefore: number
  /** How tall the gap above the row is drawn. */
  gapPx: number
  /** The gap is too long to draw to scale, so it's folded. */
  folded: boolean
}

/** Scales a day's plans, in the order they're shown. Untimed plans keep the list's height. */
export function scaleDay(trip: Trip, items: Item[]): Map<string, RowScale> {
  const out = new Map<string, RowScale>()
  let lastEnd: number | null = null
  for (const item of items) {
    const start = itemStart(trip, item)
    const end = itemEnd(trip, item)
    if (start === null || end === null) {
      out.set(item.id, { height: MIN_ROW, freeBefore: 0, gapPx: 0, folded: false })
      continue
    }
    const minutes = Math.max(0, (end - start) / 60_000)
    const free = lastEnd === null ? 0 : Math.max(0, Math.round((start - lastEnd) / 60_000))
    const folded = free > FOLD_GAP
    const gapPx = folded ? FOLDED : free >= LABEL_GAP ? Math.max(LABEL_PX, free * PX_PER_MINUTE) : Math.round(free * PX_PER_MINUTE)
    out.set(item.id, { height: Math.max(MIN_ROW, Math.round(minutes * PX_PER_MINUTE)), freeBefore: free, gapPx, folded })
    lastEnd = Math.max(lastEnd ?? end, end)
  }
  return out
}

/** "45m", "1h", "2h 30m". */
export function span(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`
}
