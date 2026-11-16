// What to wear each day, worked out from what the day holds and its weather, for each traveller's
// cut and style. These are suggestions: anyone can pick their own pieces for a day (Outfits rows),
// and their picks win. Typical weather is only a guess, so a suggestion made from it says so.
import type { Wear } from './people'
import { dayItems, isActive } from './time'
import type { Day, Item, Outfit, Trip } from './trip'
import type { WeatherReading } from './weather'

export interface Piece {
  piece: string
  /** Short reason, like "Rain likely" or "Hooker Valley Track". */
  why: string
}

export interface DaySuggestion {
  /** One word for the day, shown beside the shirt icon. */
  hint: string
  pieces: Piece[]
  /** The weather it used was typical for the date, not a forecast. */
  typical: boolean
}

const has = (items: Item[], re: RegExp, kinds: string[] = []) => items.find((i) => kinds.includes(i.kind) || re.test(`${i.plan} ${i.where}`))

const HIKE = /\b(hike|hiking|track|trail|walk|summit|tarns?|peak|ridge|via ferrata)\b/i
const WATER = /\b(kayak|swim|dolphin|hot pools?|onsen|spa|raft|rafting|sledg|canyon|beach|paddle|snorkel)\b/i
const DINNER = /\b(dinner|tasting|degustation|restaurant|fine dining)\b/i
const NIGHT_OUT = /\b(stargaz|dark sky|glow ?worm|night sky|sunset)\b/i
const ICE = /\b(glacier|snow|ski|ice)\b/i

/**
 * Suggestions for one traveller on one day. reading is the day's main weather (the night's place),
 * when there is one.
 */
export function suggestWear(trip: Trip, day: Day, wear: Wear, reading?: WeatherReading): DaySuggestion {
  const items = dayItems(trip, day.day).filter(isActive)
  const high = reading?.high ?? null
  const low = reading?.low ?? null
  const wet = (reading?.rainChance ?? 0) >= 50
  const cold = (low !== null && low < 7) || (high !== null && high < 14)
  const cool = !cold && high !== null && high < 20
  const warm = high !== null && high >= 24
  const mens = wear.cut === 'mens'
  const womens = wear.cut === 'womens'

  const hike = has(items, HIKE, ['Hike'])
  const water = has(items, WATER)
  const flight = items.find((i) => i.kind === 'Flight')
  const dinner = items.find((i) => (i.kind === 'Meal' || i.kind === 'Stay') && DINNER.test(i.plan))
  const night = has(items, NIGHT_OUT)
  const ice = has(items, ICE)

  const out: Piece[] = []
  const add = (piece: string, why: string) => {
    if (!out.some((p) => p.piece === piece)) out.push({ piece, why })
  }
  const temp = high !== null ? `${Math.round(high)}° high` : ''

  // The base layer for the day.
  if (flight) add(mens ? 'Joggers and a soft tee' : womens ? 'Soft leggings and a long top' : 'Comfy travel clothes', flight.plan)
  if (hike) {
    add(mens ? 'Hiking pants' : womens ? 'Hiking leggings or pants' : 'Hiking pants', hike.plan)
    add(warm ? 'Quick-dry tee' : 'Merino base layer', hike.plan)
    add(wet ? 'Waterproof hiking boots' : 'Hiking boots', hike.plan)
    if (!cold) add('Sun hat and sunglasses', 'Out in the open')
  } else if (!flight) {
    if (warm) add(mens ? 'Linen shirt and shorts' : womens ? 'Sundress or linen top and shorts' : 'Light shirt and shorts', temp)
    else add(mens ? 'Long-sleeve shirt and jeans' : womens ? 'Long-sleeve top and jeans' : 'Long sleeves and jeans', temp || 'Mild day')
    add('Comfortable walking shoes', 'On your feet a lot')
  }

  // Layers for the weather.
  if (cold) {
    add('Fleece or merino layer', temp || 'Cold day')
    add('Down jacket', temp || 'Cold day')
  } else if (cool) add('Light fleece or sweater', temp)
  // Typical weather is how often it rained on this date in past years, not a forecast.
  if (wet) add('Rain jacket', reading?.kind === 'typical' ? `Wet ${reading.rainChance}% of years` : `Rain likely, ${reading?.rainChance}%`)
  else if (hike && !warm) add('Packable rain jacket', 'Mountain weather changes fast')
  if (ice) add('Warm hat and gloves', ice.plan)

  // What the plans need.
  if (water) {
    add('Swimwear', water.plan)
    add('Quick-dry towel', water.plan)
    if (/\b(kayak|raft|sledg|canyon|paddle)\b/i.test(water.plan)) add('Quick-dry layers, no cotton', water.plan)
  }
  if (night) add(cold || cool ? 'Warm hat and an extra layer' : 'Light jacket for the evening', night.plan)
  if (dinner) {
    const dressy = wear.style === 'dressy'
    if (mens) add(dressy ? 'Blazer, collared shirt and chinos' : 'Collared shirt and chinos', dinner.plan)
    else if (womens) add(dressy ? 'Dress and smart shoes' : 'Dress or nice top and trousers', dinner.plan)
    else add('Smart casual for dinner', dinner.plan)
  }

  const hint = wet ? 'Rain' : flight ? 'Comfy' : cold ? 'Warm' : water ? 'Swim' : hike ? 'Hike' : cool ? 'Layers' : warm ? 'Light' : dinner ? 'Smart' : 'Easy'
  return { hint, pieces: out, typical: reading?.kind === 'typical' }
}

/** The pieces a traveller wears on a day: their own picks when they have any, else the suggestions. */
export function wearing(outfits: Outfit[], day: number, who: string, suggested: Piece[]): { pieces: string[]; picked: boolean } {
  const own = outfits.find((o) => o.day === day && o.who === who)
  return own && own.pieces.length ? { pieces: own.pieces, picked: true } : { pieces: suggested.map((p) => p.piece), picked: false }
}

/** Everything to pack for one traveller, with how many days each piece is worn, most worn first. */
export function packingList(days: { pieces: string[] }[]): { piece: string; days: number }[] {
  const count = new Map<string, number>()
  for (const d of days) for (const p of new Set(d.pieces)) count.set(p, (count.get(p) ?? 0) + 1)
  return [...count].map(([piece, days]) => ({ piece, days })).sort((a, b) => b.days - a.days || a.piece.localeCompare(b.piece))
}

/** What kind of clothing a piece is, for its icon. */
export type WearKind = 'jacket' | 'layer' | 'shoe' | 'swim' | 'hat' | 'smart' | 'bottom' | 'top'

const KINDS: [WearKind, RegExp][] = [
  ['swim', /\b(swim|bikini|trunks|towel)/i],
  ['jacket', /\b(jacket|raincoat|coat|parka|poncho|shell)\b/i],
  ['shoe', /\b(boots?|shoes?|sneakers|trainers|runners|sandals|flats|heels|loafers)\b/i],
  ['hat', /\b(hat|cap|beanie|gloves|sunglasses|scarf)\b/i],
  ['smart', /\b(blazer|dress|collared|chinos|smart|suit|heels)\b/i],
  ['layer', /\b(fleece|sweater|jumper|merino|cardigan|hoodie|overshirt|layers?|thermal)\b/i],
  ['bottom', /\b(pants|trousers|leggings|jeans|shorts|joggers|skirt)\b/i],
]

export const kindOf = (piece: string): WearKind => KINDS.find(([, re]) => re.test(piece))?.[0] ?? 'top'

/** The few kinds worth showing on a day's chip, most telling first: what sets the day apart. */
export function chipKinds(pieces: string[], max = 3): WearKind[] {
  const order: WearKind[] = ['jacket', 'swim', 'shoe', 'layer', 'hat', 'smart', 'bottom', 'top']
  const kinds = new Set(pieces.map(kindOf))
  // Everyday tops and bottoms only show when the day calls for nothing else.
  const shown = order.filter((k) => kinds.has(k) && k !== 'top' && k !== 'bottom').slice(0, max)
  return shown.length ? shown : ['top']
}

/**
 * A day's clothes with the overlap pulled out: what everyone wears once, then only what each
 * traveller wears that the others don't. Order follows the first traveller's list.
 */
export function splitShared(rows: { who: string; pieces: string[] }[]): { shared: string[]; own: { who: string; pieces: string[] }[] } {
  if (rows.length < 2) return { shared: [], own: rows }
  const shared = rows[0].pieces.filter((p) => rows.every((r) => r.pieces.includes(p)))
  return { shared, own: rows.map((r) => ({ who: r.who, pieces: r.pieces.filter((p) => !shared.includes(p)) })) }
}

/** Packing list groups, the way people sort a suitcase. */
export const PACK_GROUPS: { label: string; kinds: WearKind[] }[] = [
  { label: 'Clothes', kinds: ['top', 'bottom'] },
  { label: 'Layers', kinds: ['layer'] },
  { label: 'Jackets', kinds: ['jacket'] },
  { label: 'Shoes', kinds: ['shoe'] },
  { label: 'Swim', kinds: ['swim'] },
  { label: 'Going out', kinds: ['smart'] },
  { label: 'Hats and extras', kinds: ['hat'] },
]

export function packGroups<T extends { piece: string }>(list: T[]): { label: string; kind: WearKind; items: T[] }[] {
  return PACK_GROUPS.map((g) => ({ label: g.label, kind: g.kinds[0], items: list.filter((p) => g.kinds.includes(kindOf(p.piece))) })).filter((g) => g.items.length)
}

/** Back-to-back days that need exactly the same clothes, so the Wear tab shows them once. */
export function runs<T extends { day: { day: number }; hint: string; rows: unknown }>(all: T[]): T[][] {
  const same = (a: T, b: T) => a.hint === b.hint && a.day.day + 1 === b.day.day && JSON.stringify(a.rows) === JSON.stringify(b.rows)
  const out: T[][] = []
  for (const d of all) {
    const last = out[out.length - 1]
    if (last && same(last[last.length - 1], d)) last.push(d)
    else out.push([d])
  }
  return out
}
