// The Trip tab: the map fills the screen and one day's sheet sits over it (today on the trip,
// else the day you last looked at). Swipe the sheet or use its arrows to move between days.
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { dayLabel, todayView, whenLabel, sheetItems } from '../../shared/time'
import { dayStops, driveTime, flightArcs, tripLegs, tripPins, type Lines, type Pin } from '../../shared/map'
import type { Spot } from '../../shared/search'
import { basemap as savedBasemap, lastTripDay, linzKey as savedLinzKey, loadLinzKey, setBasemap, setLastTripDay, type Basemap } from '../lib/prefs'
import type { Booking, Item, Place, Trip } from '../../shared/trip'
import { Icon } from '../components/Icon'
import { pinColours } from '../lib/mapStyle'
import { isDark } from '../lib/theme'
import { Choice, dayOptions } from '../components/Choice'
import { ItemSheet } from '../components/ItemSheet'
import { TripBody, TripHeader, tripStartDay, type TripSheetActions } from '../components/TripSheet'
import { askedMapDay, MAP_DAY_EVENT } from '../components/DayMap'
import { MapView, type LegTap, type MapHandle } from '../components/MapView'
import { db } from '../lib/db'
import { mapSource, mapState, saveMap, type MapState } from '../lib/offlineMap'
import type { TripChoice } from '../lib/sync'
import { type TodayActions } from './Today'
import { flightTime } from '../../shared/wallet'
import { bookingFlights, flightSearch } from '../../shared/links'
import { FlightLinks } from '../components/FlightLinks'

export interface MapActions extends TodayActions {
  /** The day sheet's two shortcuts, and rating a plan once it's done. */
  onWallet: () => void
  onSpend: () => void
  onRate: (item: Item, stars: number) => void
  /** Opens what to wear on a day. */
  onWear: (day: number) => void
  onPlace: (place: Place, cells: Record<string, string>) => void
  onNewPin: (item: Item, lat: number, lng: number) => void
  onAddSpot: (spot: Spot, day: number) => void
}

const NO_LINES: Lines = {}
const NAV = 54
const NEW_PIN = 'new'
/** How far a sideways swipe on the trip sheet must go to change the day. */
const SWIPE = 60
const SIDE = 404 // Room the docked panel takes on a wide screen.

function useWide() {
  const [wide, setWide] = useState(() => matchMedia('(min-width: 768px)').matches)
  useEffect(() => {
    const q = matchMedia('(min-width: 768px)')
    const change = () => setWide(q.matches)
    q.addEventListener('change', change)
    return () => q.removeEventListener('change', change)
  }, [])
  return wide
}
type Snap = 'peek' | 'half' | 'tall'



const size = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`

function OfflinePanel({ state, basic, share, error, onSave, onClose }: { state: MapState; basic: boolean; share: number | null; error: string; onSave: () => void; onClose: () => void }) {
  return (
    <div role="dialog" aria-label="Offline map" className="enter glass shadow-card absolute top-[calc(env(safe-area-inset-top)+var(--edge)+56px)] right-3 left-3 z-20 rounded-card p-4 md:right-auto md:left-[404px] md:w-96">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg font-extrabold">Offline map</h2>
        <button onClick={onClose} aria-label="Close" className="press -mt-2 -mr-2 flex size-11 items-center justify-center"><Icon name="close" size={20} /></button>
      </div>
      {!state.supported && <p className="text-[15px] font-medium">This browser can't save the full map. Add Tandem to your Home Screen and try again.</p>}
      {state.supported && state.saved && <p className="text-[15px] font-medium">Saved on this phone, {size(state.bytes)}. Every street and trail works with no signal.</p>}
      {state.supported && !state.saved && basic && <p className="text-[15px] font-medium">No signal, so this is the basic map: towns and main roads. Connect to Wi-Fi to save the full map.</p>}
      {state.supported && !state.saved && !basic && <p className="text-[15px] font-medium">With no signal you get towns and main roads. Saving adds every street and trail from Kaikōura to Milford. About 180 MB, so use Wi-Fi.</p>}
      {state.saved && !state.persisted && <p className="mt-1 text-sm font-semibold text-hot">This phone hasn't promised to keep it. Open Tandem from the Home Screen.</p>}
      {error && <p role="alert" className="mt-1 text-sm font-semibold text-hot">{error}. Try again and it will pick up where it stopped.</p>}
      {share !== null ? (
        <div className="mt-3" role="status" aria-label={`Saving, ${Math.round(share * 100)} percent`}>
          <div className="h-2.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-teal" style={{ width: `${Math.max(share * 100, 2)}%` }} /></div>
          <p className="mt-1 text-sm font-semibold text-muted">Keep Tandem open while it saves. You can close this card.</p>
        </div>
      ) : (
        state.supported && !state.saved && <button onClick={onSave} className="press mt-3 min-h-12 w-full rounded-2xl bg-hot font-bold text-white">Save full map to this phone</button>
      )}
    </div>
  )
}


/** What a tapped road or flight is: where it goes, how long, and what to do about it. */
function LegCard({ trip, lines, leg, onClose, onDay, onBooked }: { trip: Trip; lines: Lines; leg: LegTap; onClose: () => void; onDay: (day: number) => void; onBooked: (b: Booking) => void }) {
  const button = 'press flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-line font-bold'
  let body: React.ReactNode = null
  if (leg.kind === 'drive') {
    const found = tripLegs(trip).find((l) => l.key === leg.key && l.day === leg.day)
    if (!found) return null
    const road = lines[leg.key]
    const day = trip.days.find((d) => d.day === leg.day)
    const url = `https://maps.apple.com/?saddr=${found.from.lat},${found.from.lng}&daddr=${found.to.lat},${found.to.lng}&dirflg=d`
    body = (
      <>
        <p className="text-sm font-semibold text-muted">Drive, Day {leg.day}{day ? `, ${dayLabel(day.date)}` : ''}</p>
        <h2 className="text-[26px] leading-[1.1] font-extrabold tracking-tight">{found.from.name} to {found.to.name}</h2>
        <p className="mt-2 text-[17px] font-semibold">{road ? `About ${driveTime(road.minutes)}, ${Math.round(road.km)} km` : 'Road not worked out yet, so this is a straight line'}</p>
        <div className="mt-4 grid grid-cols-2 gap-2 pb-5">
          <a href={url} target="_blank" rel="noreferrer" className={`${button} border-0 bg-hot text-white`}><Icon name="directions" size={18} />Directions</a>
          <button onClick={() => onDay(leg.day)} className={button}>See Day {leg.day}</button>
        </div>
      </>
    )
  } else {
    const f = trip.flights.find((x) => x.id === leg.id)
    if (!f) return null
    const booking = trip.bookings.find((b) => b.id === f.bookingId)
    const code = f.confirmation || booking?.confirmation
    body = (
      <>
        <p className="text-sm font-semibold text-muted">Flight {f.flightNumber}, {f.airline}</p>
        <h2 className="text-[26px] leading-[1.1] font-extrabold tracking-tight">{f.from} to {f.to}</h2>
        <p className="mt-2 font-medium">Leaves {flightTime(f.depart, f.from)}</p>
        <p className="font-medium">Lands {flightTime(f.arrive, f.to)}</p>
        <p className={`mt-2 font-bold ${booking?.booked || code ? 'text-teal' : 'text-hot'}`}>{code ? `Booked, confirmation ${code}` : booking?.booked ? 'Booked' : 'Not booked yet'}</p>
        {(() => {
          const search = booking ? flightSearch(trip, bookingFlights(trip, booking.id)) : flightSearch(trip, [f])
          return search && !booking?.booked ? <div className="mt-3"><FlightLinks search={search} /></div> : null
        })()}
        {booking?.booked && <button data-edit onClick={() => onBooked(booking)} className={`${button} mt-3 w-full`}><Icon name="undo" size={18} />Undo booking</button>}
        <div className="mt-4 grid grid-cols-2 gap-2 pb-5">
          <a href="#Lists/Bookings" onClick={onClose} className={button}>Booking</a>
          <a href="#Lists/Flights" onClick={onClose} className={button}>All flights</a>
        </div>
      </>
    )
  }
  return (
    <div className="scrim fixed inset-0 z-30 flex flex-col justify-end bg-black/40 md:justify-center" onClick={onClose}>
      <div role="dialog" aria-label={leg.kind === 'drive' ? 'Drive' : 'Flight'} onClick={(e) => e.stopPropagation()} className="sheet pb-safe mx-auto w-full max-w-xl rounded-t-sheet bg-card px-5 pt-5 md:rounded-sheet">
        {body}
      </div>
    </div>
  )
}

/** A place found by search: where it is, and a one-tap way into the plan. */
function SpotCard({ trip, spot, onAdd, onClose }: { trip: Trip; spot: Spot; onAdd: (day: number) => void; onClose: () => void }) {
  const [day, setDay] = useState(trip.days[0]?.day ?? 0)
  return (
    <div className="scrim fixed inset-0 z-30 flex flex-col justify-end bg-black/40 md:justify-center" onClick={onClose}>
      <div role="dialog" aria-label={spot.name} onClick={(e) => e.stopPropagation()} className="sheet pb-safe mx-auto w-full max-w-xl rounded-t-sheet bg-card px-5 pt-5 pb-5 md:rounded-sheet">
        <p className="text-sm font-semibold text-muted">New place</p>
        <h2 className="text-[26px] leading-[1.1] font-extrabold tracking-tight">{spot.name}</h2>
        {spot.detail && <p className="mt-1 font-medium text-muted">{spot.detail}</p>}
        <div data-edit className="mt-4"><Choice label="Add to" value={String(day)} onChange={(v) => setDay(Number(v))} options={dayOptions(trip.days, dayLabel)} /></div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button onClick={onClose} className="press min-h-12 rounded-2xl border-2 border-line font-bold">Not now</button>
          <button data-edit onClick={() => onAdd(day)} className="press min-h-12 rounded-2xl bg-hot font-bold text-white">Add to the plan</button>
        </div>
      </div>
    </div>
  )
}

const BASEMAPS: [Basemap, string][] = [['map', 'Map'], ['aerial', 'Aerial'], ['topo', 'Topo']]

/** Picks the look under the routes. The online-only ones say so instead of failing quietly. */
/** What the map's lines and pins mean, drawn with the map's own colours. It sits in the Map menu,
 * one tap away, since the map's corner ⓘ is already the credits (Parth, 26 Nov 2026). */
function MapKey() {
  const c = pinColours(isDark())
  const row = 'flex min-h-7 items-center gap-2.5 text-[13px] font-semibold'
  const dot = (fill: string, ring = fill, dashed = false) => <span aria-hidden="true" className="size-3.5 shrink-0 rounded-full" style={{ background: fill, border: `2.5px ${dashed ? 'dashed' : 'solid'} ${ring}` }} />
  return (
    <div aria-label="Map key" className="mt-1.5 border-t border-line px-3 pt-2 pb-1">
      <p className="mb-1 text-[12px] font-bold text-muted">Key</p>
      <p className={row}><span aria-hidden="true" className="h-1 w-5 shrink-0 rounded-full" style={{ background: c.today }} />This day's drive</p>
      <p className={row}><span aria-hidden="true" className="h-1 w-5 shrink-0 rounded-full opacity-40" style={{ background: c.route }} />Other days</p>
      <p className={row}><span aria-hidden="true" className="w-5 shrink-0 border-t-[3px] border-dotted" style={{ borderColor: c.flight }} />Flight</p>
      <p className={row}><span aria-hidden="true" className="size-3.5 shrink-0 rounded-[3px]" style={{ background: c.stay }} />Stay</p>
      <p className={row}>{dot(c.ok, c.halo)}Booked</p>
      <p className={row}>{dot(c.halo, c.today)}To book</p>
      <p className={row}>{dot(c.pin, c.halo)}No booking needed</p>
      <p className={row}>{dot(c.halo, c.quiet, true)}Optional</p>
    </div>
  )
}

function BasemapMenu({ value, hasKey, onPick }: { value: Basemap; hasKey: boolean; onPick: (b: Basemap) => void }) {
  const [open, setOpen] = useState(false)
  const online = navigator.onLine
  const note = (b: Basemap) => (b === 'map' ? 'Works with no signal' : !online ? 'Needs signal' : b === 'aerial' && !hasKey ? 'Needs a LINZ key' : 'Needs signal')
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Map style" className="glass shadow-card press tap-44 flex h-(--bar-control) items-center gap-1.5 rounded-full px-3 text-[13px] font-bold"><Icon name="layers" size={16} />{BASEMAPS.find(([b]) => b === value)?.[1]}</button>
      {open && (
        <div role="menu" className="glass shadow-card absolute top-10 left-0 z-20 w-52 rounded-card p-1.5">
          {BASEMAPS.map(([b, name]) => {
            const off = b !== 'map' && (!online || (b === 'aerial' && !hasKey))
            return (
              <button key={b} role="menuitemradio" aria-checked={b === value} disabled={off} onClick={() => { onPick(b); setOpen(false) }} className={`press flex min-h-11 w-full flex-col items-start justify-center rounded-xl px-3 text-left ${b === value ? 'bg-teal text-on-teal' : ''} ${off ? 'opacity-50' : ''}`}>
                <span className="text-sm font-bold">{name}</span>
                <span className="text-[12px] font-semibold opacity-80">{note(b)}</span>
              </button>
            )
          })}
          <MapKey />
        </div>
      )}
    </div>
  )
}

function PlaceCard({ trip, pin, onClose, onOpen, onMove, onConfirm }: { trip: Trip; pin: Pin; onClose: () => void; onOpen: (item: Item) => void; onMove: () => void; onConfirm: () => void }) {
  const place = trip.places.find((p) => p.id === pin.place.id) ?? pin.place
  const stays = trip.stays.filter((s) => s.placeId === place.id && s.pick === 'Pick')
  return (
    <div className="scrim fixed inset-0 z-30 flex flex-col justify-end bg-black/40 md:justify-center" onClick={onClose}>
      <div role="dialog" aria-label={place.name} onClick={(e) => e.stopPropagation()} className="sheet pb-safe mx-auto max-h-[72dvh] w-full max-w-xl overflow-y-auto rounded-t-sheet bg-card px-5 pt-5">
        <p className="text-sm font-semibold text-muted">{place.kind}{pin.days.length ? `, Day ${pin.days.join(', ')}` : ''}</p>
        <h2 className="text-[26px] leading-[1.1] font-extrabold tracking-tight">{place.name}</h2>
        {stays.map((s) => <p key={s.id} className="mt-1 font-medium text-muted">Night stay, {s.checkIn ? dayLabel(s.checkIn) : s.base}</p>)}
        {pin.items.length > 0 && (
          <ul className="mt-3 rounded-2xl border-2 border-line">
            {pin.items.map((i) => (
              <li key={i.id} className="border-b-2 border-dashed border-line last:border-b-0">
                <button onClick={() => onOpen(i)} className="press min-h-14 w-full px-3 py-2 text-left">
                  <span className="block text-[13px] font-semibold text-muted">Day {i.day}{whenLabel(i, trip.timeZone) ? `, ${whenLabel(i, trip.timeZone)}` : ''}</span>
                  <span className="block leading-snug font-semibold">{i.plan}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {!place.checked && (
          <p className="mt-3 flex flex-wrap items-center gap-x-3 text-sm font-semibold text-muted">
            <span>{place.source === 'Estimate' ? 'Spot is an estimate' : 'Spot from a map search'}</span>
            <button data-edit onClick={onConfirm} className="press min-h-11 font-bold text-teal">Looks right</button>
          </p>
        )}
        <div className="mt-3 mb-5 grid grid-cols-2 gap-2">
          <a href={`https://maps.apple.com/?ll=${place.lat},${place.lng}&q=${encodeURIComponent(place.name)}`} target="_blank" rel="noreferrer" className="press flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-line font-bold"><Icon name="directions" size={18} />Directions</a>
          <button data-edit onClick={onMove} className="press flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-line font-bold"><Icon name="pin" size={18} />Move pin</button>
        </div>
      </div>
    </div>
  )
}





export function MapHome({ trip, trips, onTrip, now, actions, visible, focus, onFocused, dropFor, onDropped, spot, onSpotDone }: { trip: Trip; trips: TripChoice[]; onTrip: (id: string) => void; now: number; actions: MapActions; visible: boolean; focus: string | null; onFocused: () => void; dropFor: Item | null; onDropped: () => void; spot: Spot | null; onSpotDone: () => void }) {
  const stored = useLiveQuery(() => db.lines.get(trip.id), [trip.id])
  const lines = stored?.lines ?? NO_LINES
  const root = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const header = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapHandle>(null)
  const [height, setHeight] = useState(0)
  const [peek, setPeek] = useState(190)
  const [snap, setSnap] = useState<Snap>('peek')
  const today = todayView(trip, now).day?.day ?? null
  // The Trip tab shows one day: today on the trip, otherwise the day you last looked at here
  // (kept on this phone), otherwise where the trip starts. Parth, 25 Nov 2026.
  const [tripDay, setTripDayState] = useState(() => askedMapDay.day ?? today ?? (trip.days.some((d) => d.day === lastTripDay()) ? lastTripDay()! : tripStartDay(trip, now)))
  const setTripDay = (day: number) => {
    setTripDayState(day)
    setLastTripDay(day)
  }
  const [style, setStyle] = useState<Basemap>(savedBasemap)
  const [linz, setLinz] = useState(savedLinzKey)
  const [spotOpen, setSpotOpen] = useState(false)
  const activeDay: number | null = tripDay
  const [open, setOpen] = useState<Item | null>(null)
  const [pin, setPin] = useState<Pin | null>(null)
  const [leg, setLeg] = useState<LegTap | null>(null)
  const [moving, setMoving] = useState<Place | null>(null)
  const [offline, setOffline] = useState<MapState | null>(null)
  const [panel, setPanel] = useState(false)
  const world = false
  const wide = useWide()
  const [basic, setBasic] = useState(false)
  const [share, setShare] = useState<number | null>(null)
  const [saveError, setSaveError] = useState('')

  useEffect(() => void mapState().then(setOffline), [])
  useEffect(() => void loadLinzKey().then(setLinz), [])
  useEffect(() => {
    if (!spot || !visible) return
    mapRef.current?.mark({ id: 'spot', name: spot.name, lat: spot.lat, lng: spot.lng, kind: '', source: 'Search', checked: false, updatedAt: '', updatedBy: '' })
    setSpotOpen(true)
  }, [spot, visible])
  useEffect(() => void mapSource().then((s) => setBasic(s === 'basic')), [])
  const save = () => {
    setSaveError('')
    setShare(0)
    saveMap(setShare)
      .then((s) => {
        setOffline(s)
        // The basic map's source is fixed for this session, so a restart picks up the full one.
        if (basic) location.reload()
      })
      .catch((e: Error) => setSaveError(e.message))
      .finally(() => setShare(null))
  }
  useEffect(() => {
    const place = trip.places.find((p) => p.id === focus)
    if (!place || !visible) return
    mapRef.current?.mark(place)
    onFocused()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, visible])

  useLayoutEffect(() => {
    const measure = () => {
      if (root.current?.clientHeight) setHeight(root.current.clientHeight)
      // The tab bar sits under the sheet on a phone, so the peek leaves room for it.
      if (header.current) setPeek(header.current.offsetHeight + (document.querySelector<HTMLElement>('nav[aria-label="Main"]')?.offsetHeight ?? 0))
    }
    measure()
    const seen = new ResizeObserver(measure)
    if (root.current) seen.observe(root.current)
    if (header.current) seen.observe(header.current)
    return () => seen.disconnect()
  }, [])

  const heights: Record<Snap, number> = { peek, half: Math.round(height * 0.56), tall: Math.max(height - 170, peek) }
  const offset = heights.tall - heights[snap]
  const shown = moving ? 0 : heights[snap]

  const arcs = useMemo(() => flightArcs(trip), [trip])
  const fit = useMemo(() => {
    if (moving) return []
    const ends = (list: typeof arcs) => list.flatMap((a) => [a.coords[0], a.coords.at(-1)!].map(([lng, lat]) => ({ id: `${a.id}-${lng}`, lat, lng })))
    if (activeDay !== null) {
      const stops = [...dayStops(trip, activeDay), ...ends(arcs.filter((a) => a.day === activeDay))]
      if (stops.length) return stops
    } else if (world && arcs.length) return ends(arcs)
    return tripPins(trip).map((p) => p.place)
  }, [trip, activeDay, moving, world, arcs])

  const drag = useRef<{ y: number; base: number; at: number; moved: boolean; id: number } | null>(null)
  const down = (e: React.PointerEvent) => {
    if (wide) return
    drag.current = { y: e.clientY, base: offset, at: e.timeStamp, moved: false, id: e.pointerId }
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || !sheet.current) return
    const dy = e.clientY - d.y
    if (!d.moved && Math.abs(dy) < 6) return
    if (!d.moved) {
      d.moved = true
      header.current?.setPointerCapture(d.id)
      sheet.current.style.transition = 'none'
    }
    sheet.current.style.transform = `translateY(${Math.min(Math.max(d.base + dy, 0), heights.tall - heights.peek)}px)`
  }
  const up = (e: React.PointerEvent) => {
    const d = drag.current
    drag.current = null
    if (!d?.moved || !sheet.current) return
    const dy = e.clientY - d.y
    const speed = dy / Math.max(e.timeStamp - d.at, 1)
    const goal = heights.tall - Math.min(Math.max(d.base + dy + speed * 180, 0), heights.tall - heights.peek)
    const next = (['peek', 'half', 'tall'] as const).reduce((best, s) => (Math.abs(heights[s] - goal) < Math.abs(heights[best] - goal) ? s : best), 'peek' as Snap)
    sheet.current.style.transition = ''
    sheet.current.style.transform = ''
    setSnap(next)
  }

  const swipe = useRef<{ x: number; y: number } | null>(null)

  const showDay = (day: number | null) => {
    if (day !== null) setTripDay(day)
  }
  // A day's Big map button on the Plan opens this tab on that day.
  const showDayRef = useRef(showDay)
  showDayRef.current = showDay
  useEffect(() => {
    const on = (e: Event) => showDayRef.current((e as CustomEvent<number>).detail)
    window.addEventListener(MAP_DAY_EVENT, on)
    return () => window.removeEventListener(MAP_DAY_EVENT, on)
  }, [])

  const openPin = (p: Pin) => setPin(p)
  const startMove = () => {
    if (!pin) return
    const place = trip.places.find((p) => p.id === pin.place.id) ?? pin.place
    setPin(null)
    setMoving(place)
    mapRef.current?.focus(place)
  }
  const saveMove = () => {
    const c = mapRef.current?.center()
    if (moving && c && moving.id === NEW_PIN && dropFor) actions.onNewPin(dropFor, c.lat, c.lng)
    else if (moving && c) actions.onPlace(moving, { Lat: c.lat.toFixed(5), Lng: c.lng.toFixed(5), Source: 'You', Checked: 'TRUE' })
    setMoving(null)
    onDropped()
  }
  const cancelMove = () => {
    setMoving(null)
    onDropped()
  }

  // An item with no pin starts at that night's stay, or wherever the day goes.
  useEffect(() => {
    if (!dropFor || !visible) return
    const existing = trip.places.find((p) => p.id === dropFor.placeId)
    const near = existing ?? dayStops(trip, dropFor.day)[0] ?? tripPins(trip)[0]?.place
    if (!near) return onDropped()
    const place = existing ?? { ...near, id: NEW_PIN, name: dropFor.plan }
    setPin(null)
    setMoving(place)
    setTimeout(() => mapRef.current?.focus(place), 450)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dropFor, visible])

  const current = open ? trip.items.find((i) => i.id === open.id) ?? open : null
  const days = current ? sheetItems(trip, current) : []
  const tripDayRow = trip.days.find((d) => d.day === tripDay) ?? trip.days[0]
  const showOnMap = (placeId: string | null, day: number) => {
    setTripDay(day)
    setSnap('peek')
    const place = placeId ? trip.places.find((p) => p.id === placeId) : undefined
    if (place) mapRef.current?.mark(place)
  }
  const sheetActions: TripSheetActions = { onOpen: setOpen, onTick: actions.onTick, onPlanIn: actions.onPlanIn, onWallet: actions.onWallet, onSpend: actions.onSpend, onRate: actions.onRate, onWear: actions.onWear, onDoc: actions.onDoc, onBookFlow: actions.onBookFlow, onShow: showOnMap }

  return (
    <div ref={root} className="relative h-full overflow-hidden">
      <MapView ref={mapRef} trip={trip} lines={lines} activeDay={activeDay} fit={fit} padding={wide ? { top: 56, bottom: 48, left: moving ? 48 : SIDE + 48 } : { top: Math.round(Math.min(100, Math.max((height - shown) * 0.3, 16))), bottom: shown + 12 }} visible={visible} onPin={openPin} onLeg={setLeg} basemap={style} linzKey={linz} />

      <div className="pt-safe pointer-events-none absolute inset-x-0 top-0 z-10 md:left-[392px]">
        <div className="pointer-events-auto mt-2 ml-3 inline-flex flex-col items-start gap-2">
          <BasemapMenu value={style} hasKey={!!linz} onPick={(b) => { setBasemap(b); setStyle(b) }} />
          {trips.length > 1 && (
            <div className="glass shadow-card w-56 rounded-2xl"><Choice label="Trip" hideLabel variant="list" value={trip.id} onChange={onTrip} options={trips.map((t) => ({ value: t.id, label: t.name }))} /></div>
          )}
          {/* Once the map is saved there is nothing to say here; its status lives in the profile. */}
          {(!offline?.saved || share !== null || panel) && (
            <button onClick={() => setPanel(!panel)} aria-label={offline?.saved ? 'Offline map saved' : 'Save map offline'} className="glass shadow-card press tap-44 flex h-(--bar-control) items-center gap-1.5 rounded-full px-3 text-[13px] font-bold">
              <Icon name={offline?.saved ? 'check' : 'offline'} size={15} />{share !== null ? `Saving ${Math.round(share * 100)}%` : offline?.saved ? 'Map saved' : basic ? 'Basic map' : 'Save map'}
            </button>
          )}
        </div>
      </div>
      {panel && offline && <OfflinePanel state={offline} basic={basic} share={share} error={saveError} onSave={save} onClose={() => setPanel(false)} />}


      {moving ? (
        <>
          <div className="pointer-events-none absolute top-1/2 left-1/2 z-10 -mt-[38px] -ml-[19px] text-hot"><Icon name="pin" size={38} /></div>
          <div className="pb-safe absolute inset-x-3 bottom-[70px] z-20 md:right-auto md:bottom-6 md:left-1/2 md:w-96 md:-translate-x-1/2">
            <div className="glass shadow-card rounded-card p-4">
              <p className="font-bold">Drag the map until the pin sits on {moving.name}</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button onClick={cancelMove} className="press min-h-12 rounded-2xl border-2 border-line font-bold">Cancel</button>
                <button onClick={saveMove} className="press min-h-12 rounded-2xl bg-hot font-bold text-white">Save here</button>
              </div>
            </div>
          </div>
        </>
      ) : (
        <div
          ref={sheet}
          onPointerDownCapture={(e) => { swipe.current = { x: e.clientX, y: e.clientY } }}
          onPointerUpCapture={(e) => {
            const s = swipe.current
            swipe.current = null
            if (!s) return
            const dx = e.clientX - s.x
            const dy = e.clientY - s.y
            if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(dy) * 2) return
            const at = trip.days.findIndex((d) => d.day === tripDay)
            const to = trip.days[at + (dx < 0 ? 1 : -1)]
            if (to) setTripDay(to.day)
          }}
          className="absolute inset-x-0 bottom-0 z-[5] mx-auto flex max-w-xl flex-col rounded-t-sheet bg-paper shadow-sheet transition-transform duration-[360ms] ease-[cubic-bezier(.22,1,.36,1)] md:top-3 md:right-auto md:bottom-3 md:left-3 md:mx-0 md:w-[380px] md:max-w-none md:rounded-sheet"
          style={wide ? undefined : { height: heights.tall || undefined, transform: `translateY(${offset}px)` }}
        >
          <div ref={header} data-sheet-header onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="shrink-0 touch-none pb-2 md:pt-3">
            <div className="flex justify-center pt-2 pb-1.5 md:hidden"><div className="h-1.5 w-11 rounded-full bg-line" /></div>
            {tripDayRow && <TripHeader trip={trip} day={tripDayRow} now={now} actions={sheetActions} onDay={setTripDay} />}
          </div>
          <div ref={body} data-sheet-body className="scroller min-h-0 flex-1 px-3 pt-1" style={{ paddingBottom: wide ? 24 : NAV + 40 + (heights.tall - heights[snap]) }}>
            {/* An inner grid, because a height-limited grid would squash the cards instead of scrolling. */}
            <div className="grid gap-3">
            {tripDayRow && <TripBody trip={trip} day={tripDayRow} actions={sheetActions} />}
            </div>
          </div>
        </div>
      )}

      {spot && spotOpen && <SpotCard trip={trip} spot={spot} onClose={() => { setSpotOpen(false); onSpotDone() }} onAdd={(day) => { setSpotOpen(false); actions.onAddSpot(spot, day); onSpotDone() }} />}
      {leg && <LegCard trip={trip} lines={lines} leg={leg} onClose={() => setLeg(null)} onDay={(day) => { setLeg(null); showDay(day) }} onBooked={actions.onBooked} />}
      {pin && <PlaceCard trip={trip} pin={pin} onClose={() => setPin(null)} onOpen={(i) => { setPin(null); setOpen(i) }} onMove={startMove} onConfirm={() => { const place = pin.place; setPin(null); actions.onPlace(place, { Checked: 'TRUE' }) }} />}
      {open && <ItemSheet trip={trip} items={days} startId={open.id} completes={!!open && open.day === today} onClose={() => setOpen(null)} onTick={actions.onTick} onEdit={actions.onEdit} onSwap={actions.onSwap} places={actions.places} onDoc={actions.onDoc} onBookFlow={actions.onBookFlow} />}
    </div>
  )
}
