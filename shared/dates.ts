// Changing a trip's dates. Two ways, because people mean two different things:
// move: the whole trip slides to new dates and every plan and stay goes with it.
// keep: plans stay on their calendar dates; days are added or trimmed at either end.
// Either way days are renumbered from the new start, so Day 0 is always the first day.

import { newRowId, type AddChange, type SetChange } from './changes'
import { toBool, type Row, type TripDoc } from './doc'
import { DATA_TABS, type DataTab } from './format'

export type DateMode = 'move' | 'keep'

export interface DatePlan {
  ok: boolean
  /** Why it can't be done as asked, such as plans on a day that would be cut. */
  problems: string[]
  /** Things to check by hand afterwards, such as a stay now outside the trip. */
  notes: string[]
  summary: { added: number; removed: number; restored: number; renumbered: number; moved: number }
  changes: (Omit<SetChange, 'id' | 'tripId' | 'at'> | Omit<AddChange, 'id' | 'tripId' | 'at'>)[]
  settings: Record<string, string>
}

const DAY = 86_400_000
const parse = (d: string) => Date.parse(`${d}T00:00:00Z`)
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)
export const addDays = (d: string, n: number) => iso(parse(d) + n * DAY)
const between = (a: string, b: string) => Math.round((parse(b) - parse(a)) / DAY)
const isDate = (d: string | undefined): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d)

export function planDates(doc: TripDoc, start: string, end: string, mode: DateMode): DatePlan {
  const oldStart = doc.settings['start date'] ?? ''
  const oldEnd = doc.settings['end date'] ?? ''
  const problems: string[] = []
  const notes: string[] = []
  const summary = { added: 0, removed: 0, restored: 0, renumbered: 0, moved: 0 }
  const length = between(start, end) + 1
  if (!(length >= 1 && length <= 120)) problems.push('The end date must be on or after the start date, within 120 days.')
  if (!isDate(oldStart)) problems.push('The trip has no start date to change from.')
  if (problems.length) return { ok: false, problems, notes, summary, changes: [], settings: {} }

  // Work on a copy, then turn the differences into per-cell changes like any other edit.
  const before = Object.fromEntries(DATA_TABS.map((t) => [t, doc.tabs[t] ?? []])) as Record<DataTab, Row[]>
  const rows = Object.fromEntries(DATA_TABS.map((t) => [t, before[t].map((r) => ({ ...r }))])) as Record<DataTab, Row[]>
  const added: { tab: DataTab; row: Row }[] = []
  const live = (r: Row) => !toBool(r.Deleted)

  const offset = mode === 'move' ? between(oldStart, start) : 0
  if (offset) {
    const shift = (r: Row, col: string) => { if (isDate(r[col])) r[col] = addDays(r[col], offset) }
    for (const r of rows.Days) shift(r, 'Date')
    for (const r of rows.Itinerary) shift(r, 'Date')
    for (const r of rows.Stays) { shift(r, 'Check-in'); shift(r, 'Check-out') }
    summary.moved = rows.Itinerary.filter(live).length
    const flights = rows.Flights.filter(live)
    if (flights.length) notes.push(`Flights were not moved, because they are real tickets: ${flights.map((f) => f['Flight number']).join(', ')}. Change or remove them with update_flight or remove.`)
    if (rows.Bookings.some((b) => live(b) && b['Book by'])) notes.push('Book-by dates were not moved; check the ones that depend on the trip dates.')
  }

  // One live day row per date in the new range. Days outside it are set aside, never lost.
  const inRange = (d: string) => d >= start && d <= end
  const plansOn = (d: string) => rows.Itinerary.filter((i) => live(i) && i.Date === d)
  for (const day of rows.Days.filter(live)) {
    if (inRange(day.Date ?? '')) continue
    const plans = plansOn(day.Date ?? '')
    if (plans.length) problems.push(`${day.Date} would be cut but has ${plans.length} plan(s): ${plans.map((p) => `${p.Plan} (${p.ID})`).join(', ')}. Move them with update_item day, or remove them, first.`)
    else { day.Deleted = 'TRUE'; summary.removed++ }
  }
  for (let i = 0; i < length; i++) {
    const date = addDays(start, i)
    if (rows.Days.some((d) => live(d) && d.Date === date)) continue
    const old = rows.Days.find((d) => !live(d) && d.Date === date)
    if (old) { old.Deleted = ''; summary.restored++; continue }
    const row: Row = { ID: newRowId('Days'), Day: '', Date: date, Title: '' }
    rows.Days.push(row)
    added.push({ tab: 'Days', row })
    summary.added++
  }

  // Day numbers follow the dates.
  // Only a real change is written, in the style the row already uses ("4" or "Day 4").
  for (const r of [...rows.Days, ...rows.Itinerary]) {
    if (!isDate(r.Date)) continue
    const n = between(start, r.Date)
    const current = (r.Day ?? '').match(/-?\d+/)
    if (current && Number(current[0]) === n) continue
    r.Day = /^\s*-?\d+\s*$/.test(r.Day ?? '') ? String(n) : `Day ${n}`
    if (live(r) && r.ID.startsWith('it-')) summary.renumbered++
  }

  for (const s of rows.Stays.filter(live)) {
    if ((s['Check-out'] && s['Check-out'] < start) || (s['Check-in'] && s['Check-in'] > end)) notes.push(`${s.Place} (${s['Check-in']} to ${s['Check-out']}) is now outside the trip.`)
  }
  if (mode === 'keep') {
    const out = rows.Flights.filter((f) => live(f) && f.Depart && !inRange(f.Depart.slice(0, 10)) && !inRange(f.Arrive?.slice(0, 10) ?? ''))
    if (out.length) notes.push(`Flights now outside the trip: ${out.map((f) => f['Flight number']).join(', ')}.`)
  }

  const changes: DatePlan['changes'] = []
  for (const tab of DATA_TABS) {
    before[tab].forEach((orig, i) => {
      const now = rows[tab][i]
      for (const column of new Set([...Object.keys(orig), ...Object.keys(now)])) {
        if ((orig[column] ?? '') !== (now[column] ?? '')) changes.push({ op: 'set', tab, rowId: orig.ID, column, newValue: now[column] ?? '', oldValue: orig[column] ?? '' })
      }
    })
  }
  for (const a of added) changes.push({ op: 'add', tab: a.tab, rowId: a.row.ID, row: a.row })

  return {
    ok: problems.length === 0,
    problems,
    notes,
    summary,
    changes: problems.length ? [] : changes,
    settings: { 'start date': start, 'end date': end },
  }
}

/** For messages: what the change does in one line. */
export const describeDates = (oldStart: string, oldEnd: string, start: string, end: string, mode: DateMode) =>
  mode === 'move'
    ? `Moves the trip from ${oldStart} to ${oldEnd} to ${start} to ${end}, with every plan and stay.`
    : `Changes the trip from ${oldStart} to ${oldEnd} to ${start} to ${end}; plans keep their dates.`
