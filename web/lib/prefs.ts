// Small choices kept on this device. They live in localStorage because the map reads them before
// anything else has loaded.

import { browserStorage } from './storage'

export type Basemap = 'map' | 'aerial' | 'topo'
export interface MapView {
  lng: number
  lat: number
  zoom: number
  day: number | null
}

const read = <T>(key: string, fallback: T): T => {
  try {
    const raw = browserStorage()?.getItem(key) ?? null
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}
const write = (key: string, value: unknown) => browserStorage()?.setItem(key, JSON.stringify(value))

/** On unless someone turns it off in the profile. */
export const rememberMap = () => read('rememberMap', true)
export const setRememberMap = (on: boolean) => {
  write('rememberMap', on)
  if (!on) browserStorage()?.removeItem('mapView')
}
export const savedView = (): MapView | null => (rememberMap() ? read<MapView | null>('mapView', null) : null)
export const saveView = (view: MapView) => rememberMap() && write('mapView', view)

/** The day last shown on the Trip tab, for opening there again when it isn't a trip day. */
export const lastTripDay = () => read<number | null>('tripDay', null)
export const setLastTripDay = (day: number) => {
  try { write('tripDay', day) } catch { /* storage blocked: it opens on the first day next time */ }
}

/** Days whose map is open on the Plan, by day ID. Closed unless opened, then kept until closed. */
export const openDayMaps = () => read<string[]>('dayMaps', [])
export const setDayMapOpen = (dayId: string, open: boolean) => {
  const rest = openDayMaps().filter((id) => id !== dayId)
  try { write('dayMaps', open ? [...rest, dayId] : rest) } catch { /* storage full or blocked: it just won't be remembered */ }
}

export const basemap = () => read<Basemap>('basemap', 'map')
export const setBasemap = (b: Basemap) => write('basemap', b)

/** The free LINZ key for aerial photos, from the server, kept for when there's no signal. */
export const linzKey = () => read<string>('linzKey', '')
export async function loadLinzKey(): Promise<string> {
  try {
    const res = await fetch('/api/map-config')
    if (res.ok) write('linzKey', ((await res.json()) as { linzKey?: string }).linzKey ?? '')
  } catch {
    // No signal: keep the last one.
  }
  return linzKey()
}

/** Fahrenheit by default, like money shown in dollars first. */
export const tempUnit = () => read<'F' | 'C'>('tempUnit', 'F')
export const setTempUnit = (u: 'F' | 'C') => write('tempUnit', u)

/** The welcome tour shows once per device. */
export const seenIntro = () => read('seenIntro', false)
export const setSeenIntro = () => write('seenIntro', true)

const RECENT = 6
/** The last few searches someone picked a result from, newest first. */
export const recentSearches = () => read<string[]>('recentSearches', [])
export function rememberSearch(query: string) {
  const q = query.trim()
  if (!q) return
  try {
    write('recentSearches', [q, ...recentSearches().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, RECENT))
  } catch {
    // A full or blocked storage only loses the history.
  }
}
export const clearSearches = () => browserStorage()?.removeItem('recentSearches')

/** How the Plan tab draws a day: expanded spaces plans by the clock, compact is the plain list. */
export type CardStyle = 'expanded' | 'compact'
const CARD_STYLE_EVENT = 'tandem:cardstyle'
// Compact is the default (Parth, 16 Nov 2026); expanded is a choice in the profile.
export const cardStyle = (): CardStyle => (read<string>('cardStyle', 'compact') === 'expanded' ? 'expanded' : 'compact')
export const setCardStyle = (s: CardStyle) => {
  try { write('cardStyle', s) } catch { /* private mode: the choice lasts this visit only */ }
  window.dispatchEvent(new CustomEvent(CARD_STYLE_EVENT, { detail: s }))
}
/** Calls back when the card style is changed in the profile. */
export const onCardStyle = (fn: (s: CardStyle) => void) => {
  const listen = (e: Event) => fn((e as CustomEvent<CardStyle>).detail)
  window.addEventListener(CARD_STYLE_EVENT, listen)
  return () => window.removeEventListener(CARD_STYLE_EVENT, listen)
}

/** What sits at the top of a day (Parth, 24 Dec 2026): its drawing, a real photo that opens the
 * photos of every place that day, or only words. */
export type DayCard = 'drawing' | 'photos' | 'text'
const DAY_CARD_EVENT = 'tandem:daycard'
export const dayCard = (): DayCard => {
  const saved = read<string>('dayCard', 'drawing')
  return saved === 'photos' || saved === 'text' ? saved : 'drawing'
}
export const setDayCard = (c: DayCard) => {
  try { write('dayCard', c) } catch { /* private mode: the choice lasts this visit only */ }
  window.dispatchEvent(new CustomEvent(DAY_CARD_EVENT, { detail: c }))
}
/** Calls back when the day card is changed in the profile. */
export const onDayCard = (fn: (c: DayCard) => void) => {
  const listen = (e: Event) => fn((e as CustomEvent<DayCard>).detail)
  window.addEventListener(DAY_CARD_EVENT, listen)
  return () => window.removeEventListener(DAY_CARD_EVENT, listen)
}
