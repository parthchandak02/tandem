import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { overlay } from '../../shared/changes'
import { parseTrip, type Trip } from '../../shared/trip'
import { db, type StoredDoc } from './db'
import { netState, onNetState, type NetState } from './sync'

export function useTrip(tripId: string | null): { trip: Trip | null; doc: StoredDoc | null; queued: number } {
  const doc = useLiveQuery(() => (tripId ? db.docs.get(tripId) : undefined), [tripId])
  const outbox = useLiveQuery(() => db.outbox.orderBy('at').toArray(), [])
  // A sync that finds nothing new still saves the doc with a new fetch time, once a minute, and an
  // edit passes through the outbox and back from the server as the same content. The trip only
  // changes when what it says does, so the screens don't all draw again for nothing.
  const last = useRef<{ key: string; trip: Trip } | null>(null)
  const trip = useMemo(() => {
    if (!doc) return null
    const merged = overlay(doc, outbox ?? [])
    const key = JSON.stringify({ ...merged, fetchedAt: '', version: '' })
    if (last.current?.key === key) return last.current.trip
    const next = parseTrip(merged)
    last.current = { key, trip: next }
    return next
  }, [doc, outbox])
  return { trip, doc: doc ?? null, queued: outbox?.length ?? 0 }
}

export function useNet(): NetState {
  const [state, setState] = useState(netState())
  useEffect(() => onNetState(() => setState(netState())), [])
  return state
}

/** Current time, refreshed each minute. `?now=2027-04-12T09:00:00Z` pins it for walkthroughs. */
export function useNow(): number {
  const pinned = new URLSearchParams(location.search).get('now')
  const [now, setNow] = useState(() => (pinned ? Date.parse(pinned) : Date.now()))
  useEffect(() => {
    if (pinned) return
    // Each tick draws the whole app again, so it ticks once a minute and not while the app is
    // in the background, then catches up as soon as it's back on screen.
    const tick = () => { if (!document.hidden) setNow(Date.now()) }
    const t = setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [pinned])
  return now
}
