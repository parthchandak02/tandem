// A day's own map, opened from the Map button on its bar in the Plan (Parth picked the drawer,
// 25 Nov 2026). It is the same live map as the Map tab, so it works with no signal from the saved
// map, shows only that day's route and pins, and a pin opens its plan.
import { useLiveQuery } from 'dexie-react-hooks'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { dayStops, driveTime, tripLegs, type Lines, type Pin } from '../../shared/map'
import type { Day, Trip } from '../../shared/trip'
import { db } from '../lib/db'
import { basemap, linzKey } from '../lib/prefs'
import { Icon } from './Icon'

const NO_LINES: Lines = {}
// The map code loads only when a day's map comes near the screen, not with the Plan.
const MapView = lazy(() => import('./MapView').then((m) => ({ default: m.MapView })))

/** Ask the Map tab to show a day; MapHome listens for this. */
export const MAP_DAY_EVENT = 'tandem:map-day'
/** The day last asked for, so the Map tab can still show it when it only mounts after the ask. */
export const askedMapDay: { day: number | null } = { day: null }
export function openOnMap(day: number) {
  askedMapDay.day = day
  window.dispatchEvent(new CustomEvent(MAP_DAY_EVENT, { detail: day }))
  location.hash = 'Map'
}

/** True when a day has somewhere to show, so its bar offers a Map button. */
export const hasDayMap = (trip: Trip, day: number) => dayStops(trip, day).length > 0

export function DayMap({ trip, day, onPin }: { trip: Trip; day: Day; onPin: (pin: Pin) => void }) {
  const stored = useLiveQuery(() => db.lines.get(trip.id), [trip.id])
  const lines = stored?.lines ?? NO_LINES
  // Fit the whole drive, not only the stops: a road can swing far out between them (Milford via Te Anau).
  const fit = useMemo(() => {
    const stops = dayStops(trip, day.day)
    const road = tripLegs(trip).filter((l) => l.day === day.day).flatMap((l) => {
      const coords = lines[l.key]?.coords ?? []
      const step = Math.max(1, Math.floor(coords.length / 40))
      return coords.filter((_, i) => i % step === 0).map(([lng, lat], i) => ({ id: `${l.key}:${i}`, lat, lng }))
    })
    return [...stops, ...road]
  }, [trip, lines, day.day])
  const minutes = useMemo(() => tripLegs(trip).filter((l) => l.day === day.day).reduce((sum, l) => sum + (lines[l.key]?.minutes ?? 0), 0), [trip, lines, day.day])
  // Only a map on screen (or nearly) holds a WebGL context; the pager keeps every day rendered.
  const box = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    const el = box.current
    if (!el || typeof IntersectionObserver === 'undefined') return setNear(true)
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '200px 600px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <div ref={box} data-day-map={day.day} className="relative mb-2 h-56 overflow-hidden rounded-card bg-paper">
      {near && <Suspense fallback={null}><MapView mini trip={trip} lines={lines} activeDay={day.day} fit={fit} padding={{ top: 28, bottom: 52, left: 36 }} visible onPin={onPin} onLeg={() => {}} basemap={basemap()} linzKey={linzKey()} /></Suspense>}
      <div className="pointer-events-none absolute inset-x-2 bottom-2 flex items-end justify-between gap-2">
        {minutes > 0 ? <span className="glass flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-bold text-ink"><Icon name="car" size={14} />{driveTime(minutes)}</span> : <span />}
        <button onClick={() => openOnMap(day.day)} className="press tap-44 glass pointer-events-auto flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-bold text-ink"><Icon name="map" size={14} />Big map</button>
      </div>
    </div>
  )
}
