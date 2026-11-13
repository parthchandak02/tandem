// How each day is spent: hours of travel, adventure, exploring and rest, plus whether lunch and
// dinner are sorted. Worked out from the plan itself, so it can never drift from what's planned.
import { ENUMS } from './format'
import { dayItems, isActive, itemEnd, itemStart } from './time'
import type { Day, Item, Trip } from './trip'

export type Mix = (typeof ENUMS.mix)[number]
export type MealState = 'planned' | 'included' | 'open'

export interface DayBalance {
  day: number
  /** Minutes per mix. */
  minutes: Record<Mix, number>
  /** True when some plan had no end time, so its length is a typical one. */
  estimated: boolean
  lunch: MealState
  dinner: MealState
  /** What each meal is: the meal plan's name, or the included note. */
  lunchNote: string
  dinnerNote: string
  /** Meals sorted that day: every meal plan, plus meals the day notes say come with the stay. */
  meals: number
}

const isMix = (v: string): v is Mix => (ENUMS.mix as readonly string[]).includes(v)

/**
 * The mix a plan counts as. Set by a person or Claude when it matters; otherwise a fair guess from
 * the kind: drives and flights are travel, hikes and anything hard are adventure, easy activities
 * are exploring, and free time is rest.
 */
export function mixOf(item: Item): Mix | null {
  if (isMix(item.mix)) return item.mix
  if (item.kind === 'Meal' || item.kind === 'Alternative') return null
  if (item.kind === 'Drive' || item.kind === 'Flight') return 'Travel'
  if (item.kind === 'Hike' || item.energy === 'Hard') return 'Adventure'
  if (item.kind === 'Free time' || item.kind === 'Stay') return 'Relax'
  return item.energy === 'Moderate' ? 'Adventure' : 'Explore'
}

/** A meal plan's slot: as set, or from its name, or from when it starts. */
export function mealOf(trip: Trip, item: Item): 'Lunch' | 'Dinner' | null {
  if (item.meal === 'Lunch' || item.meal === 'Dinner') return item.meal
  const named = /\blunch\b/i.test(item.plan) ? 'Lunch' : /\b(dinner|supper|tasting menu)\b/i.test(item.plan) ? 'Dinner' : null
  if (named) return named
  if (item.kind !== 'Meal') return null
  if (/\bbreakfast\b/i.test(item.plan)) return null
  const start = item.start || ''
  if (start) return start < '15:00' ? 'Lunch' : 'Dinner'
  return item.slot === 'Evening' || item.slot === 'Night' ? 'Dinner' : item.slot ? 'Lunch' : null
}

export function dayBalance(trip: Trip, day: Day): DayBalance {
  const minutes: Record<Mix, number> = { Travel: 0, Adventure: 0, Explore: 0, Relax: 0 }
  let estimated = false
  const meals: Record<'Lunch' | 'Dinner', string> = { Lunch: '', Dinner: '' }
  let mealPlans = 0
  for (const item of dayItems(trip, day.day).filter(isActive)) {
    const meal = mealOf(trip, item)
    if (meal && !meals[meal]) meals[meal] = item.plan
    if (meal || item.kind === 'Meal') mealPlans++
    const mix = mixOf(item)
    if (!mix) continue
    const s = itemStart(trip, item)
    const e = itemEnd(trip, item)
    if (!item.end) estimated = true
    if (s !== null && e !== null && e > s) minutes[mix] += Math.round((e - s) / 60_000)
  }
  const state = (planned: string, included: string): MealState => (planned ? 'planned' : included ? 'included' : 'open')
  return {
    day: day.day,
    minutes,
    estimated,
    lunch: state(meals.Lunch, day.lunch),
    dinner: state(meals.Dinner, day.dinner),
    lunchNote: meals.Lunch || day.lunch,
    dinnerNote: meals.Dinner || day.dinner,
    // An included meal counts once, and only when no plan already covers it.
    meals: mealPlans + (!meals.Lunch && day.lunch ? 1 : 0) + (!meals.Dinner && day.dinner ? 1 : 0),
  }
}

export const tripBalance = (trip: Trip): DayBalance[] => trip.days.map((d) => dayBalance(trip, d))

/** Hours to the nearest half, like "2.5h". */
export const hours = (minutes: number) => `${Math.round(minutes / 30) / 2}h`
