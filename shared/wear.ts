// What to wear each day, worked out from what the day holds and its weather, for each traveller's
// cut and style. These are suggestions: anyone can pick their own pieces for a day (Outfits rows),
// and their picks win. Typical weather is only a guess, so a suggestion made from it says so.
import type { Wear } from './people'
import { dayItems, isActive } from './time'
import type { Day, Item, Outfit, Trip } from './trip'
import { rainOdds, type WeatherReading } from './weather'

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
const WATER = /\b(kayak|swim|dolphin|hot pools?|onsen|spa\b|raft|sledg|canyon|beach|paddle|snorkel)/i
const DINNER = /\b(dinner|tasting|degustation|restaurant|fine dining)\b/i
const NIGHT_OUT = /\b(stargaz|dark sky|glow ?worm|night sky|sunset)\b/i
const ICE = /\b(glacier|snow|ski|ice)\b/i

/**
 * Suggestions for one traveller on one day. readings are the day's weather, the night's place first
 * and then anywhere far from it: a warm valley night doesn't help up a cold mountain that morning.
 */
export function suggestWear(trip: Trip, day: Day, wear: Wear, readings: WeatherReading[] = []): DaySuggestion {
  const items = dayItems(trip, day.day).filter(isActive)
  const reading = readings[0]
  const high = reading?.high ?? null
  const wettest = [...readings].sort((a, b) => (b.rainChance ?? 0) - (a.rainChance ?? 0))[0]
  const wet = (wettest?.rainChance ?? 0) >= 50
  const chilly = readings.find((r) => (r.low !== null && r.low < 7) || (r.high !== null && r.high < 14))
  const cold = Boolean(chilly)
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
  const coldWhy = chilly && chilly.high !== null && chilly.low !== null ? `${chilly.name}, ${Math.round(chilly.high)}° / ${Math.round(chilly.low)}°` : 'Cold day'

  // The base layer for the day.
  if (flight) add(mens ? 'Joggers and a soft tee' : womens ? 'Soft leggings and a long top' : 'Comfy travel clothes', flight.plan)
  if (hike) {
    add(mens ? 'Hiking pants' : womens ? 'Hiking leggings or pants' : 'Hiking pants', hike.plan)
    add(warm ? 'Quick-dry tee' : 'Merino base layer', hike.plan)
    add(wet ? 'Waterproof hiking boots' : 'Hiking boots', hike.plan)
    if (!cold) add('Sun hat and sunglasses', 'Out in the open')
  } else if (water && !flight) {
    // Jeans and cotton stay wet and cold, so a water day never suggests them.
    add('Quick-dry tee and shorts', water.plan)
    add('Dry clothes for after', water.plan)
  } else if (!flight) {
    if (warm) add(mens ? 'Linen shirt and shorts' : womens ? 'Sundress or linen top and shorts' : 'Light shirt and shorts', temp)
    else add(mens ? 'Long-sleeve shirt and jeans' : womens ? 'Long-sleeve top and jeans' : 'Long sleeves and jeans', temp || 'Mild day')
    add('Comfortable walking shoes', 'On your feet a lot')
  }

  // Layers for the weather.
  if (cold) {
    add('Fleece or merino layer', coldWhy)
    add('Down jacket', coldWhy)
    add('Warm hat and gloves', coldWhy)
  } else if (cool) add('Light fleece or sweater', temp)
  // Typical weather is how often it rained around this date in past years, not a forecast.
  if (wet) add('Rain jacket', wettest.kind === 'typical' ? `Rain ${rainOdds(wettest.rainChance ?? 0)}` : `Rain likely, ${wettest.rainChance}%`)
  else if (hike && !warm) add('Packable rain jacket', 'Mountain weather changes fast')
  if (ice) add('Warm hat and gloves', ice.plan)

  // What the plans need.
  if (water) {
    add('Swimwear', water.plan)
    add('Quick-dry towel', water.plan)
    if (/\b(kayak|raft|sledg|canyon|paddle)/i.test(water.plan)) add('Shoes that can get wet', water.plan)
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

/** The broad kinds of clothing, for grouping. */
export type WearKind = 'jacket' | 'layer' | 'shoe' | 'swim' | 'hat' | 'smart' | 'bottom' | 'top' | 'under'

// Every type of clothing with its own icon (web/components/clothes.ts): its kind, a word or two for
// the day card, and how to spot it. The first match wins, so a more exact type sits above a looser
// one, and within a kind the most telling comes first.
const TYPES = {
  trunks: ['swim', 'Swim', /\b(trunks|board ?shorts|swim shorts)\b/i],
  swimsuit: ['swim', 'Swim', /\b(swim\w*|bikini|wetsuit)\b/i],
  towel: ['swim', 'Towel', /\btowels?\b/i],
  vest: ['layer', 'Vest', /\b(vest|gilet)\b/i],
  rain: ['jacket', 'Rain jacket', /\b(rain ?(jacket|coat|shell)|raincoat|waterproof (jacket|coat)|poncho)\b/i],
  puffer: ['jacket', 'Puffer', /\b(puffer|down (jacket|coat)|parka)\b/i],
  quarterzip: ['layer', 'Quarter-zip', /\b(quarter|half)[- ]zip\b/i],
  fleece: ['layer', 'Fleece', /\bfleece\b/i],
  coat: ['jacket', 'Jacket', /\b(jacket|coat|shell|windbreaker)\b/i],
  dress: ['smart', 'Dress', /\bdress(es)?\b(?! (shoes|shirt))/i],
  boots: ['shoe', 'Boots', /\b(boots?|gumboots|wellies)\b/i],
  trail: ['shoe', 'Trail shoes', /\b(trail (runners|shoes)|hiking shoes)\b/i],
  sandals: ['shoe', 'Sandals', /\b(sandals?|water shoes|shoes that can get wet)\b/i],
  flipflops: ['shoe', 'Flip-flops', /\b(flip[- ]?flops|jandals)\b/i],
  heels: ['shoe', 'Heels', /\bheels\b/i],
  sneakers: ['shoe', 'Sneakers', /\b(sneakers|trainers|runners|(walking|running|tennis) shoes)\b/i],
  slipons: ['shoe', 'Shoes', /\b(slip-ons?|loafers|flats|shoes?)\b/i],
  socks: ['under', 'Socks', /\bsocks?\b/i],
  beanie: ['hat', 'Beanie', /\b(beanie|(warm|wool|woolly) hat)\b/i],
  gloves: ['hat', 'Gloves', /\b(gloves?|mittens?)\b/i],
  cap: ['hat', 'Cap', /\bcaps?\b/i],
  sunhat: ['hat', 'Sun hat', /\bhats?\b/i],
  sunglasses: ['hat', 'Sunglasses', /\bsunglasses\b/i],
  scarf: ['hat', 'Scarf', /\b(scarf|scarves|buff|neck (gaiter|warmer)|shawl)\b/i],
  umbrella: ['hat', 'Umbrella', /\bumbrella\b/i],
  blazer: ['smart', 'Blazer', /\b(blazer|suit)\b/i],
  collared: ['smart', 'Smart shirt', /\b(collared|dress shirt|button[- ](up|down)|polo|smart)\b/i],
  sportsbra: ['under', 'Sports bra', /\bsports bras?\b/i],
  bra: ['under', 'Bra', /\bbras?\b/i],
  underwear: ['under', 'Underwear', /\b(underwear|boxers|briefs|knickers)\b/i],
  pyjamas: ['under', 'Pyjamas', /\b(pyjamas|pajamas|sleep (set|shirt)|sleepwear)\b/i],
  leggings: ['bottom', 'Leggings', /\b(leggings|tights|long johns)\b/i],
  base: ['layer', 'Base layer', /\b(base (top|layer)|thermals?|merino (top|tee|base))\b/i],
  hoodie: ['layer', 'Hoodie', /\bhoodie\b/i],
  sweater: ['layer', 'Sweater', /\b(sweater|jumper|pullover|cardigan|knit|merino|layers?|overshirt)\b/i],
  joggers: ['bottom', 'Joggers', /\b(joggers|sweatpants|track ?pants)\b/i],
  jeans: ['bottom', 'Jeans', /\bjeans\b/i],
  hiking: ['bottom', 'Hiking trousers', /\b(hiking|cargo) (pants|trousers)\b/i],
  trousers: ['bottom', 'Trousers', /\b(pants|trousers|chinos|slacks)\b/i],
  skirt: ['bottom', 'Skirt', /\bskirt\b/i],
  shorts: ['bottom', 'Shorts', /\bshorts\b/i],
  clothes: ['top', 'Spare clothes', /\bclothes\b/i],
  tank: ['top', 'Tank top', /\b(tank|cami(sole)?)\b/i],
  sunshirt: ['top', 'Sun shirt', /\b(sun shirt|sun hoody|rash ?(guard|vest))\b/i],
  longsleeve: ['top', 'Long sleeves', /\blong[- ]sleeves?\b/i],
  tee: ['top', 'Tee', /\b(tees?|t-?shirts?|tops?)\b/i],
} satisfies Record<string, [WearKind, string, RegExp]>

export type WearType = keyof typeof TYPES
const TYPE_LIST = Object.keys(TYPES) as WearType[]

/** The type of clothing a piece is, or null when it doesn't read as clothing. Plain "swimwear" is
 * trunks for a men's cut. */
export function typeOf(piece: string, cut: Wear['cut'] = ''): WearType | null {
  if (cut === 'mens' && /\bswimwear\b/i.test(piece)) return 'trunks'
  return TYPE_LIST.find((t) => TYPES[t][2].test(piece)) ?? (/\b(shirt|blouse)\b/i.test(piece) ? 'collared' : null)
}

export const kindOf = (piece: string): WearKind => {
  const type = typeOf(piece)
  // A plain shirt has the collared icon but is still an everyday top.
  return type && TYPES[type][2].test(piece) ? TYPES[type][0] : 'top'
}

/** A kind's own icon and words, for when the travellers wear different types of it. */
const KIND_CHIP: Record<WearKind, WearChip> = {
  jacket: { type: 'coat', word: 'Jacket' }, layer: { type: 'sweater', word: 'Layers' }, shoe: { type: 'sneakers', word: 'Good shoes' },
  swim: { type: 'swimsuit', word: 'Swim' }, hat: { type: 'sunhat', word: 'Hat' }, smart: { type: 'collared', word: 'Smart' },
  bottom: { type: 'trousers', word: 'Trousers' }, top: { type: 'tee', word: 'Everyday clothes' }, under: { type: 'underwear', word: 'Underwear' },
}

export interface WearChip { type: WearType; word: string }

/**
 * What a day calls for, most telling first, one per kind. It names the exact type when everyone wears
 * it (Rain jacket, Beanie), and the kind when they differ: a fleece and a quarter-zip are Layers.
 */
export function dayChips(rows: string[][], max = 6): WearChip[] {
  const order: WearKind[] = ['jacket', 'swim', 'layer', 'hat', 'smart', 'shoe']
  const worn = rows.filter((r) => r.length)
  const shown = order.filter((k) => worn.some((r) => r.some((p) => kindOf(p) === k))).slice(0, max)
  // Everyday tops and bottoms only show when the day calls for nothing else.
  if (!shown.length) return [KIND_CHIP.top]
  return shown.map((k) => {
    const type = TYPE_LIST.find((t) => TYPES[t][0] === k && worn.every((r) => r.some((p) => typeOf(p) === t)))
    return type ? { type, word: TYPES[type][1] } : KIND_CHIP[k]
  })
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
