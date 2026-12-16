// A day's drawing (Parth, 16 Dec 2026): every day header shows one illustration in a single style
// that sums up the day, instead of a photo. The drawing follows the day's plans, the same way its
// photo did, so moving plans between days moves their drawing too. A day's own Art field wins: a
// scene name below, or the address of an image (for example one made with Gemini) to show instead.
import { mainPlans } from './dayPhoto'
import { dayItems } from './time'
import type { Day, Trip } from './trip'

export const SCENES = [
  'plane', 'seals', 'dolphins', 'stars', 'peaks', 'glacier', 'canyon', 'falls', 'road',
  'fiord', 'rafting', 'sledge', 'bungy', 'pools', 'beach', 'cave', 'cove', 'city',
] as const
export type Scene = (typeof SCENES)[number]

/** Which words in a plan call for which drawing, most telling first: a day with a dolphin swim and
 * a drive is a dolphin day. */
const RULES: [Scene, RegExp][] = [
  ['dolphins', /dolphin/i],
  ['bungy', /bungy|bungee|canyon swing/i],
  ['rafting', /raft/i],
  ['sledge', /sledg|river board/i],
  ['canyon', /canyon/i],
  ['cave', /cave|caving|abyss|glow ?worm/i],
  ['road', /mountain cart|go.?kart|luge/i],
  ['fiord', /fiord|fjord|\bsound\b/i],
  ['cove', /cove|arch/i],
  ['seals', /\bseals?\b|whale|penguin/i],
  ['glacier', /glacier/i],
  ['stars', /star|dark sky|observatory/i],
  ['beach', /beach|surf/i],
  ['falls', /falls|waterfall|blue pools/i],
  ['pools', /hot pool|hot spring|onsen|springs|spa\b/i],
  ['peaks', /track|hike|summit|tarn|peak|\bmt\b|mount|ridge|lookout|walk/i],
  ['plane', /\bfly\b|flight|airport|layover/i],
  ['road', /drive|road|cart|luge|car\b/i],
  ['city', /city|town|market|museum/i],
]

export function sceneOf(text: string): Scene | null {
  for (const [scene, re] of RULES) if (re.test(text)) return scene
  return null
}

export interface DayArt { scene: Scene; image: string; from: 'day' | 'plans' | 'default' }

const isImage = (s: string) => /^(https?:\/\/|\/)/.test(s)

/** The day's drawing: its own Art field, else the most telling of its plans, else mountains. */
export function dayArt(trip: Trip, day: Day): DayArt {
  const own = (day.art ?? '').trim()
  if (own) {
    if (isImage(own)) return { scene: 'peaks', image: own, from: 'day' }
    if ((SCENES as readonly string[]).includes(own)) return { scene: own as Scene, image: '', from: 'day' }
  }
  // The day's main plans first; a day of flights has no mapped plans, so every plan counts then.
  const plans = mainPlans(trip, day.day)
  const pool = plans.length ? plans : dayItems(trip, day.day).filter((i) => i.kind !== 'Alternative')
  let best: Scene | null = null
  let rank = RULES.length
  for (const item of pool) {
    const text = `${item.plan} ${item.kind}`
    const i = RULES.findIndex(([, re]) => re.test(text))
    if (i >= 0 && i < rank) { rank = i; best = RULES[i][0] }
  }
  if (!best) best = sceneOf(day.title)
  return best ? { scene: best, image: '', from: 'plans' } : { scene: 'peaks', image: '', from: 'default' }
}
