// Finds anything in a trip. Every word typed must appear somewhere in a row. Accents don't matter
// ("kaikoura" finds Kaikōura), a small typo still matches ("kaikora"), and rows whose title
// matches come before rows that only mention the words in their notes.
import { bookingTarget } from './booking'
import { dayLabel } from './time'
import type { Item, Trip, TripDocument } from './trip'

export type Target =
  | { to: 'item'; item: Item }
  | { to: 'list'; hash: string }
  /** A row on a screen: opens the screen and scrolls to the row. */
  | { to: 'row'; hash: string; rowId: string }
  | { to: 'day'; day: number }
  | { to: 'doc'; doc: TripDocument }
  | { to: 'place'; placeId: string }
  | { to: 'spot'; spot: Spot }

/** A place found by searching the map, not yet in the trip. */
export interface Spot {
  name: string
  lat: number
  lng: number
  detail: string
}

export interface Hit {
  key: string
  group: string
  title: string
  note: string
  /** The kind of plan or option, for its icon. */
  kind?: string
  /** Where the words were found, when it wasn't the title. */
  snippet?: string
  /** A snippet from a pro or a con, so a stay that has "No hot tub" doesn't read as having one. */
  tone?: 'pro' | 'con'
  score?: number
  target: Target
}

/** Groups in the order they show when their best results tie. */
export const GROUPS = ['Days', 'Plan', 'Stays', 'Bookings', 'Flights', 'Places', 'Checklist', 'Ideas', 'Spending', 'Documents', 'Deleted'] as const

export const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const tokens = (text: string) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/** Edit distance, stopping early once it is over the limit. */
function near(a: string, b: string, limit: number): boolean {
  if (Math.abs(a.length - b.length) > limit) return false
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    let best = i
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      best = Math.min(best, cur[j])
    }
    if (best > limit) return false
    prev = cur
  }
  return prev[b.length] <= limit
}

/** How far a typed word may be from a word in the trip: none for short words. */
const slack = (w: string) => (w.length >= 8 ? 2 : w.length >= 5 ? 1 : 0)

/** 0 when the word is in the text, 1 when only a near spelling is, null when neither. */
function wordCost(word: string, text: string, words: string[]): 0 | 1 | null {
  // Short words only match the start of a word, so "hot" doesn't find "photos". Longer ones can
  // match inside a word too, which finds the end of a booking code.
  if (words.some((t) => t.startsWith(word)) || (word.length >= MID_WORD && text.includes(word))) return 0
  const limit = slack(word)
  if (!limit) return null
  // A word still being typed matches the start of a longer one, so "kaikor" finds "kaikoura".
  return words.some((t) => near(word, t, limit) || (t.length > word.length && near(word, t.slice(0, word.length), limit))) ? 1 : null
}

const SNIPPET = 60
const MID_WORD = 4

/** Where a typed word starts in the text, by the same rule as matching. */
function wordAt(text: string, word: string): number {
  const start = text.search(new RegExp(`(^|[^\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u'))
  if (start >= 0) return start === 0 && text.startsWith(word) ? 0 : start + 1
  return word.length >= MID_WORD ? text.indexOf(word) : -1
}

const isWordChar = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c)

/** Spans of the text the typed words matched, for bold. Uses the same rule as matching. */
export function marks(text: string, query: string): [start: number, end: number][] {
  const folded = fold(text)
  // Folding can change the length (rare ligatures); then there's nothing safe to mark.
  if (folded.length !== text.length) return []
  const out: [number, number][] = []
  for (const w of fold(query).split(/\s+/).filter(Boolean)) {
    for (let at = folded.indexOf(w); at >= 0; at = folded.indexOf(w, at + 1)) {
      if (!isWordChar(folded[at - 1]) || w.length >= MID_WORD) out.push([at, at + w.length])
    }
  }
  return out
}

/** A short piece of the first field that holds a typed word, cut around it. */
function snippetOf(sources: { text: string; tone?: 'pro' | 'con' }[], words: string[]): { text: string; tone?: 'pro' | 'con' } | undefined {
  for (const { text, tone } of sources) {
    const flat = text.replace(/\s+/g, ' ').trim()
    const folded = fold(flat)
    const at = Math.min(...words.map((w) => wordAt(folded, w)).filter((i) => i >= 0))
    if (!Number.isFinite(at)) continue
    if (flat.length <= SNIPPET) return { text: flat, tone }
    const start = Math.max(0, at - 20)
    const cut = flat.slice(start, start + SNIPPET)
    return { text: `${start ? '...' : ''}${cut.trim()}${start + SNIPPET < flat.length ? '...' : ''}`, tone }
  }
  // Only a near spelling matched, so there is no exact place to point at.
  return undefined
}

interface Row {
  key: string
  group: (typeof GROUPS)[number]
  title: string
  note: string
  kind?: string
  /** Other text worth searching: notes, tips, codes. */
  more: (string | null | undefined)[]
  pros?: string[]
  cons?: string[]
  target: Target
  /** Lowers rows that matter less, like skipped plans and deleted things. */
  penalty?: number
}

function rows(trip: Trip): Row[] {
  const out: Row[] = []
  const booking = (id: string) => trip.bookings.find((b) => b.id === id)
  for (const d of trip.days) {
    // Night at holds a stay's ID, or a word like Transit.
    const night = trip.stays.find((s) => s.id === d.nightAt)?.place ?? d.nightAt
    out.push({ key: d.id, group: 'Days', title: `Day ${d.day}: ${d.title}`, note: [dayLabel(d.date), night && `Night: ${night}`].filter(Boolean).join(', '), more: [night], target: { to: 'day', day: d.day } })
  }
  for (const i of trip.items) {
    const time = i.start ? `, ${i.start}` : ''
    out.push({ key: i.id, group: 'Plan', title: i.plan, kind: i.kind, note: `Day ${i.day}${time}${i.status === 'Skip' ? ', skipped' : ''}`, more: [i.where, i.notes, i.planB, i.kind, booking(i.bookingId)?.confirmation], target: { to: 'item', item: i }, penalty: i.status === 'Skip' ? 10 : 0 })
  }
  for (const s of trip.stays) {
    const r = s.research
    out.push({ key: s.id, group: 'Stays', title: s.place, kind: s.kind || 'Stay', note: `${s.base}${s.pick === 'Pick' ? ', in the plan' : ', other option'}`, more: [s.base, s.type, s.address, s.why, s.tip, ...s.amenities, r.reviews, booking(s.bookingId)?.confirmation], pros: r.pros, cons: r.cons, target: { to: 'row', hash: 'Lists/Stays', rowId: s.id }, penalty: s.pick === 'Pick' ? 0 : 5 })
  }
  for (const b of trip.bookings) {
    const r = b.research
    out.push({ key: b.id, group: 'Bookings', title: b.what, kind: b.kind, note: b.booked ? 'Booked' : 'Not booked yet', more: [b.terms, b.confirmation, b.kind, b.why, b.forWhen, b.bookedBy, r.reviews], pros: r.pros, cons: r.cons, target: { to: 'row', ...bookingTarget(trip, b) } })
  }
  for (const f of trip.flights) {
    const ref = f.confirmation || booking(f.bookingId)?.confirmation
    out.push({ key: f.id, group: 'Flights', title: `${f.flightNumber} ${f.from} to ${f.to}`, kind: 'Flight', note: [f.airline, f.depart && dayLabel(f.depart.slice(0, 10)), f.seat && `Seat ${f.seat}`].filter(Boolean).join(', '), more: [f.airline, f.seat, ref, f.flightNumber.replace(/\s+/g, '')], target: { to: 'row', hash: 'Lists/Flights', rowId: f.id } })
  }
  for (const p of trip.places) {
    out.push({ key: p.id, group: 'Places', title: p.name, kind: p.kind, note: p.kind, more: [], target: { to: 'place', placeId: p.id } })
  }
  for (const c of trip.checklist) {
    out.push({ key: c.id, group: 'Checklist', title: c.task, note: `${c.category}${c.done ? ', done' : ''}`, more: [c.category, c.notes], target: { to: 'row', hash: c.category === 'Packing' ? 'Wear/Packing' : 'Lists/Checklist', rowId: c.id } })
  }
  for (const w of trip.wishlist) {
    out.push({ key: w.id, group: 'Ideas', title: w.wish, note: w.inPlan === 'In plan' ? 'In the plan' : 'Not in the plan', more: [w.whereWhy], target: { to: 'row', hash: 'Lists/Ideas', rowId: w.id } })
  }
  for (const e of trip.expenses) {
    out.push({ key: e.id, group: 'Spending', title: e.description, note: [e.date && dayLabel(e.date), e.category, e.paidBy].filter(Boolean).join(', '), more: [e.category, e.paidBy], target: { to: 'row', hash: 'Money', rowId: e.id } })
  }
  for (const d of trip.documents) {
    out.push({ key: d.id, group: 'Documents', title: d.title, note: [d.kind, d.forWho && `${d.forWho}'s`].filter(Boolean).join(', '), more: [d.kind, d.forWho, d.notes, d.fileName], target: { to: 'doc', doc: d } })
  }
  for (const d of trip.deleted) {
    out.push({ key: `deleted-${d.id}`, group: 'Deleted', title: d.label, note: `From ${d.from}`, more: [d.from], target: { to: 'row', hash: 'Lists/Deleted', rowId: d.id }, penalty: 20 })
  }
  return out
}

/** Best score for each part of a match; the order of the steps is the order of the results. */
const SCORE = { exact: 100, starts: 85, inTitle: 70, someInTitle: 50, elsewhere: 30, onlyCons: 12, typo: 12, phrase: 25 }

/** A row with its text folded once, so typing doesn't redo it on every key. */
interface Entry {
  row: Row
  title: string
  titleWords: string[]
  /** Everything but the cons. */
  body: string
  bodyWords: string[]
  cons: string
  consWords: string[]
  /** The fields a snippet can come from, in the order they're tried. */
  sources: { text: string; tone?: 'pro' | 'con' }[]
}

const cache = new WeakMap<Trip, Entry[]>()
function index(trip: Trip): Entry[] {
  const hit = cache.get(trip)
  if (hit) return hit
  const made = rows(trip).map((row): Entry => {
    const more = row.more.filter((m): m is string => !!m)
    const title = fold(row.title)
    const body = fold([row.title, row.note, ...more, ...(row.pros ?? [])].join(' '))
    const cons = fold((row.cons ?? []).join(' '))
    return {
      row, title, titleWords: tokens(title), body, bodyWords: tokens(body), cons, consWords: tokens(cons),
      sources: [...more.map((text) => ({ text })), ...(row.pros ?? []).map((text) => ({ text, tone: 'pro' as const })), ...(row.cons ?? []).map((text) => ({ text, tone: 'con' as const }))],
    }
  })
  cache.set(trip, made)
  return made
}

/** One letter only matches the start of a word, or "a" would match nearly everything. */
function cost(word: string, text: string, words: string[]): 0 | 1 | null {
  if (word.length === 1) return words.some((t) => t.startsWith(word)) ? 0 : null
  return wordCost(word, text, words)
}

function scoreEntry(e: Entry, words: string[], query: string): { score: number; typos: number; snippet?: string; tone?: 'pro' | 'con' } | null {
  let typos = 0
  let inTitle = 0
  let inCons = 0
  for (const w of words) {
    const t = cost(w, e.title, e.titleWords)
    if (t !== null) {
      inTitle++
      typos += t
      continue
    }
    const b = cost(w, e.body, e.bodyWords)
    if (b !== null) {
      typos += b
      continue
    }
    const c = cost(w, e.cons, e.consWords)
    if (c === null) return null
    inCons++
    typos += c
  }
  const base = e.title === query ? SCORE.exact
    : words.length === 1 && e.titleWords.some((t) => t.startsWith(query)) ? SCORE.starts
    : e.title.startsWith(query) ? SCORE.starts
    : inTitle === words.length ? SCORE.inTitle
    : inTitle ? SCORE.someInTitle
    : inCons === words.length ? SCORE.onlyCons
    : SCORE.elsewhere
  // Words typed together and found together, like "hot tub", beat the same words apart.
  const phrase = words.length > 1 && !inCons && base < SCORE.inTitle && e.body.includes(query) ? SCORE.phrase : 0
  const score = base + phrase - typos * SCORE.typo - (e.row.penalty ?? 0)
  if (inTitle === words.length) return { score, typos }
  const found = snippetOf(e.sources, words)
  return { score, typos, snippet: found?.text, tone: found?.tone }
}

/** Results most relevant first. Each group keeps its best results together. */
export function search(trip: Trip, query: string): Hit[] {
  const q = fold(query).trim().replace(/\s+/g, ' ')
  const words = q.split(' ').filter(Boolean)
  if (!words.length) return []
  const found = index(trip).flatMap((e) => {
    const m = scoreEntry(e, words, q)
    const { row } = e
    return m ? [{ typos: m.typos, hit: { key: row.key, group: row.group, title: row.title, note: row.note, kind: row.kind, snippet: m.snippet, tone: m.tone, score: m.score, target: row.target } as Hit }] : []
  })
  // Typo matches only help when nothing is spelled the way it was typed: "hotel" shouldn't list hostels.
  const exact = found.some((f) => f.typos === 0)
  const hits = found.filter((f) => !exact || f.typos === 0).map((f) => f.hit)
  const best = new Map<string, number>()
  for (const h of hits) best.set(h.group, Math.max(best.get(h.group) ?? -Infinity, h.score ?? 0))
  const order = (g: string) => GROUPS.indexOf(g as (typeof GROUPS)[number])
  return hits.sort((a, b) => (best.get(b.group)! - best.get(a.group)!) || order(a.group) - order(b.group) || (b.score ?? 0) - (a.score ?? 0))
}
