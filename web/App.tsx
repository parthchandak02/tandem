import { SIGN_IN, VIEW } from './lib/view'
import { useLiveQuery } from 'dexie-react-hooks'
import { lazy, memo, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { beforeEdits, choosePick, type CellEdit } from '../shared/decide'
import { cacheDocFile } from '../shared/documents'
import { bookByValue } from '../shared/booking'
import type { Row } from '../shared/doc'
import type { Hit, Spot } from '../shared/search'
import { dayLabel, plannedStatus, sheetItems, todayView } from '../shared/time'
import { dayPhoto, dayPlacePhotos } from '../shared/dayPhoto'
import { confirmEdits } from '../shared/wallet'
import { outfitRow } from '../shared/wear'
import type { Day, DeletedRow, Item } from '../shared/trip'
import { db, getPref, setPref, type Conflict, type StoredDoc } from './lib/db'
import { bootProblem, bootState, bootStep, onBoot, reloadFresh, within } from './lib/boot'
import { addRow, listTrips, pickTrip, setCell, startSync, type TripChoice, reportAs } from './lib/sync'
import { useNet, useNow, useTrip } from './lib/useTrip'
import { useUpdate } from './lib/useUpdate'
import type { Kind as AddKind } from './components/AddSheet'
import { Icon } from './components/Icon'
import { ItemSheet, type PlaceActions } from './components/ItemSheet'
import { UpdatePrompt } from './components/UpdatePrompt'
import { reveal } from './lib/reveal'
import { PACKING, packRow, SHARED } from '../shared/packing'
import type { PackActions } from './components/Packing'
import type { MapActions } from './screens/MapHome'
import type { ListActions } from './screens/Lists'
import type { BookingActions } from './screens/Bookings'
import { parseRoute, TABS, type Route, type Tab } from './lib/routes'
import { planDay } from './lib/planDay'
import { Trip } from './screens/Trip'
import type { Booking, TripDocument } from '../shared/trip'
import { alertCount, alertOptions } from './components/Alerts'
import type { MenuPart } from './components/Menu'
import type { BookActions } from './components/BookFlow'
import { AddDoc, DocViewer, type NewDoc } from './components/Documents'
import { usePeople } from './lib/people'
import { refreshSubscription } from './lib/push'
import { dayCard, seenIntro, setSeenIntro, setTempUnit, tempUnit } from './lib/prefs'
import { useWeather, WeatherContext } from './lib/weather'

// Only the Plan and the shared parts load with the page. Every other screen and sheet loads the
// first time it opens, so a phone has less to download and run before the Plan shows.
// Once its code is in, a screen draws at once rather than waiting a moment as React.lazy does.
function onDemand<P extends object>(load: () => Promise<React.ComponentType<P>>) {
  let Loaded: React.ComponentType<P> | null = null
  const get = () => load().then((c) => (Loaded = c))
  const Lazy = lazy(() => get().then((c) => ({ default: c })))
  const Screen = (props: P) => {
    // Chosen once, so a screen that mounted while loading isn't mounted again when the code comes in.
    const [Use] = useState<React.ComponentType<P>>(() => Loaded ?? Lazy)
    return <Use {...props} />
  }
  return Object.assign(Screen, { load: get })
}
const MapHome = onDemand(() => import('./screens/MapHome').then((m) => m.MapHome))
const Bookings = onDemand(() => import('./screens/Bookings').then((m) => m.Bookings))
const Lists = onDemand(() => import('./screens/Lists').then((m) => m.Lists))
const Money = onDemand(() => import('./screens/Money').then((m) => m.Money))
const Menu = onDemand(() => import('./components/Menu').then((m) => m.Menu))
const Search = onDemand(() => import('./components/Search').then((m) => m.Search))
const AddSheet = onDemand(() => import('./components/AddSheet').then((m) => m.AddSheet))
const BookFlow = onDemand(() => import('./components/BookFlow').then((m) => m.BookFlow))
const WearSheet = onDemand(() => import('./components/Wear').then((m) => m.WearSheet))
const Intro = onDemand(() => import('./components/Intro').then((m) => m.Intro))
const ON_DEMAND = [MapHome, Bookings, Lists, Money, Menu, Search, AddSheet, BookFlow, WearSheet]
/** What a screen shows for the moment it takes to load the first time. */
const Loading = () => <div aria-hidden className="shimmer h-full w-full opacity-40" />

/** The bar's four places. The map and the list of days are two views of the Plan. */
const PLACES: { name: string; icon: string; tabs: Tab[]; href: string }[] = [
  { name: 'Plan', icon: 'plan', tabs: ['Plan', 'Map'], href: '#Plan' },
  { name: 'Bookings', icon: 'ticket', tabs: ['Bookings'], href: '#Bookings' },
  { name: 'Lists', icon: 'todo', tabs: ['Lists'], href: '#Lists' },
  { name: 'Money', icon: 'money', tabs: ['Money'], href: '#Money' },
]
const TOAST_MS = 5000
/** Signed out, the site is the plan and its map only: no bookings, lists or money (Parth, 16 Dec
 * 2026), so an old link to one of those lands on the plan. */
const routeFromHash = (): Route => {
  const route = parseRoute(location.hash, 'Plan')
  return VIEW && route.tab !== 'Map' ? { ...route, tab: 'Plan' } : route
}

/** Says nothing while all is well. It speaks up when offline, holding edits, signed out or out of date. */
const VIEWER = 'Viewer'

/** The one set of buttons at the top of every screen: add, search and you. The count on your
 * initial is how many things need you; tapping it says which. */
function TopBar({ queued, who, alerts, onAdd, onSearch, onMenu }: { queued: number; who: string; alerts: number; onAdd: () => void; onSearch: () => void; onMenu: () => void }) {
  const net = useNet()
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = bar.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const set = () => document.documentElement.style.setProperty('--bar-w', `${Math.ceil(el.offsetWidth)}px`)
    const ro = new ResizeObserver(set)
    ro.observe(el)
    set()
    return () => ro.disconnect()
  }, [])
  const style = 'glass-crisp flex h-(--bar-control) items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-ink'
  const dot = (colour: string) => <span className="size-2 rounded-full" style={{ background: colour }} />
  let note: React.ReactNode = null
  if (net === 'offline') note = <p className={style}>{dot('var(--sun)')}Offline{queued > 0 ? `, ${queued} to send` : ''}</p>
  else if (queued > 0) note = <p className={style}>{dot('var(--sun)')}{queued} to send</p>
  const button = 'press relative flex size-11 items-center justify-center text-ink'
  return (
    <div className="pt-safe pointer-events-none fixed inset-x-0 top-0 z-20 flex justify-end px-(--gutter)">
      {/* One 44 px row, the same as every screen's title row, so nothing under it is covered.
          Its width is published as --bar-w, and title rows keep that much space free. */}
      <div ref={bar} className="pointer-events-auto -mr-1.5 flex h-11 items-center gap-1.5">
        {note}
        {/* View only, and the one way in: the password unlocks editing at this same address.
            Nothing else on the view-only site leads to the password page (Parth, 7 Dec 2026). */}
        {VIEW && <p className={style}>{dot('var(--teal)')}View only</p>}
        {VIEW && <a href={SIGN_IN} className={`press tap-44 ${style}`}>Sign in</a>}
        {!VIEW && (
          <div className="flex">
            <button data-edit onClick={onAdd} aria-label="Add something" className={button}><Icon name="plus" size={23} /></button>
            <button onClick={onSearch} aria-label="Search" className={button}><Icon name="search" size={20} /></button>
            <button onClick={onMenu} aria-label={alerts ? `Menu, ${alerts} need you` : 'Menu'} className={button}>
              <span className="flex size-8 items-center justify-center rounded-full bg-teal text-sm font-extrabold text-on-teal">{who.slice(0, 1)}</span>
              {alerts > 0 && <span className="absolute top-0.5 right-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-hot px-1 text-[10px] font-extrabold text-white">{alerts > 9 ? '9+' : alerts}</span>}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function ConflictBanner({ conflict, doc, who }: { conflict: Conflict; doc: StoredDoc; who: string }) {
  const c = conflict.change
  if (c.op !== 'set') return null
  const person = conflict.by || 'Someone'
  const theirs = person === who ? 'that' : `${person}'s`
  const keep = () => void db.conflicts.delete(conflict.id)
  const mine = async () => {
    await db.conflicts.delete(conflict.id)
    await setCell(doc, c.tab, c.rowId, c.column, c.newValue)
  }
  return (
    <div role="status" className="enter shadow-card mx-3 mb-2 rounded-card border border-hot bg-card p-3 text-sm font-semibold">
      <p>
        {person === who ? 'Your other phone' : person} changed {c.column} to {conflict.current || 'blank'}. You wrote {c.newValue || 'blank'}.
      </p>
      <div className="mt-2 flex gap-2">
        <button onClick={keep} className="press min-h-11 flex-1 rounded-xl border border-line font-bold">Keep {theirs}</button>
        <button onClick={() => void mine()} className="press min-h-11 flex-1 rounded-xl bg-teal font-bold text-on-teal">Use mine</button>
      </div>
    </div>
  )
}

const PROBLEM = {
  offline: { title: 'No signal', hint: 'This phone has no saved copy yet. Find signal, then try again.' },
  server: { title: 'Can\'t reach Tandem', hint: 'Check your signal, or try again in a minute.' },
  storage: { title: 'Phone storage is stuck', hint: 'Closing and reopening the app usually fixes it.' },
} as const

/** The opening screen says what it's waiting on, and offers a way out when something goes wrong
 * or takes too long, so it never just sits there (Parth, 20 Dec 2026). */
function Opening() {
  const [{ step, problem }, setBoot] = useState(bootState)
  const [slow, setSlow] = useState(false)
  useEffect(() => onBoot(() => setBoot(bootState())), [])
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 10_000)
    return () => clearTimeout(t)
  }, [])
  const issue = problem ? PROBLEM[problem] : slow ? { title: 'Taking a while', hint: 'Still trying. Weak signal can slow the first open.' } : null
  return (
    <main className="flex h-full flex-col justify-end bg-gradient-to-br from-photo-a to-photo-b p-8 pb-24 text-white">
      <p className="text-5xl font-extrabold tracking-tight">Tandem</p>
      <p role="status" aria-live="polite" className="mt-2 flex items-center gap-2 text-lg font-semibold">
        {!problem && <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
        {issue ? issue.title : `${step}...`}
      </p>
      {issue && (
        <div className="enter mt-3 flex max-w-sm flex-col gap-3">
          <p className="font-medium text-white/80">{issue.hint}</p>
          <div className="flex gap-2">
            <button onClick={() => location.reload()} className="press min-h-11 rounded-xl bg-white px-5 font-bold text-[#1f1913]">Try again</button>
            {(problem === 'server' || slow) && <button onClick={() => void reloadFresh()} className="press min-h-11 rounded-xl border-2 border-white/70 px-4 font-bold">Reload app</button>}
          </div>
        </div>
      )}
    </main>
  )
}

function WhoPicker({ names, onPick }: { names: string[]; onPick: (n: string) => void }) {
  return (
    <main className="mx-auto flex h-full w-full max-w-md flex-col justify-center gap-3 px-6">
      <h1 className="text-[32px] leading-[1.05] font-extrabold tracking-tight">Who's on this phone?</h1>
      <p className="font-medium text-muted">Your name shows on the edits you make.</p>
      {names.map((n) => (
        <button key={n} onClick={() => onPick(n)} className="press min-h-14 rounded-xl bg-teal text-lg font-bold text-on-teal">
          {n}
        </button>
      ))}
    </main>
  )
}

/** A tab out of sight keeps what it last drew and skips updates until it shows again, so an edit
 * or the clock only draws the screen you are looking at. It still keeps its place and state. */
const Kept = memo(function Kept({ children }: { visible: boolean; children: ReactNode }) {
  return <>{children}</>
}, (before, after) => !before.visible && !after.visible)

export function App() {
  const [focus, setFocus] = useState<string | null>(null)
  const [goTo, setGoTo] = useState<{ placeId: string | null; day: number } | null>(null)
  const update = useUpdate()
  const [tripId, setTripId] = useState<string | null>(null)
  const [who, setWho] = useState<string | null | undefined>(undefined)
  const { trip, doc, queued } = useTrip(tripId)
  const now = useNow()
  const conflicts = useLiveQuery(() => db.conflicts.toArray(), [])
  const [route, setRoute] = useState(routeFromHash)
  const { tab } = route
  const [opened, setOpened] = useState(() => new Set<string>())
  useEffect(() => setOpened((s) => (s.has(tab) ? s : new Set(s).add(tab))), [tab])
  const [menu, setMenu] = useState<false | MenuPart>(false)
  const [searching, setSearching] = useState(false)
  const [jumpDay, setJumpDay] = useState<number | null>(null)
  const [adding, setAdding] = useState<false | { kind: AddKind; day: number | null }>(false)
  const [openItem, setOpenItem] = useState<Item | null>(null)
  const [dropFor, setDropFor] = useState<Item | null>(null)
  const [spot, setSpot] = useState<Spot | null>(null)
  const [toast, setToast] = useState<{ text: string; undo?: () => void; at: number } | null>(null)
  const [trips, setTrips] = useState<TripChoice[]>([])
  const [wearDay, setWearDay] = useState<number | null>(null)
  const [later, setLater] = useState(false)
  const [bookFlow, setBookFlow] = useState<{ start?: string } | null>(null)
  const [docOpen, setDocOpen] = useState<TripDocument | null>(null)
  const [addDoc, setAddDoc] = useState<{ linkTo?: string } | null>(null)
  const [intro, setIntro] = useState(false)
  const [unit, setUnit] = useState(tempUnit)
  const { weather, loading: weatherLoading } = useWeather(tripId ?? '')
  const [people, savePerson] = usePeople()

  useEffect(() => {
    const onHash = () => setRoute(routeFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // On a keyboard, / or Cmd+K (Ctrl+K) opens search from anywhere except a text box.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      const typing = !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA'].includes(el.tagName))
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey)) {
        e.preventDefault()
        setSearching(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    // Viewers aren't one of the travellers, so they skip choosing a name.
    if (VIEW) setWho(VIEWER)
    else void getPref('who').then(setWho)
    // The phone's own store can stall on iPhone after the app sat in the background; say so
    // rather than wait on it forever.
    void within(getPref('trip'), 6000).catch(() => bootProblem('storage'))
    // The trip saved on this phone shows straight away; the server's list can only confirm or
    // change it, so weak signal at a trailhead never holds up opening the app.
    void getPref('trip').then((saved) => {
      if (saved) setTripId((id) => id ?? saved)
      else bootStep('Getting your trip')
    })
    void pickTrip().then((id) => {
      setTripId(id)
      if (!id && !bootState().problem) bootProblem(navigator.onLine ? 'server' : 'offline')
    })
    void listTrips().then(setTrips)
  }, [])

  useEffect(() => (tripId ? startSync(tripId) : undefined), [tripId])

  // On the trip, opening the app lands on today's map unless a link said otherwise.
  useEffect(() => {
    if (!trip || location.hash) return
    if (todayView(trip, now).day) setRoute((r) => ({ ...r, tab: 'Map' }))
  }, [trip?.id]) // eslint-disable-line react-hooks/exhaustive-deps


  // A phone abroad re-sends its time zone, so 9 AM reminders follow the local clock.
  useEffect(() => {
    if (who && !VIEW) {
      reportAs(who)
      void refreshSubscription(who)
    }
  }, [who])

  // Welcome, once per device, after choosing who's on this phone.
  useEffect(() => {
    if (!VIEW && who && trip?.travellers.includes(who) && !seenIntro()) setIntro(true)
  }, [who, trip?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Uploaded documents are fetched once while there's signal, so they open with none.
  useEffect(() => {
    if (!navigator.onLine || !('caches' in window)) return
    for (const d of trip?.documents ?? []) {
      if (d.file) void cacheDocFile(d.file)
    }
  }, [trip?.documents])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), TOAST_MS)
    return () => clearTimeout(timer)
  }, [toast])

  // Once the trip is on screen, the first time the phone is idle, fetch the other screens' code, so
  // each opens at once later, also with no signal on a phone that hasn't saved this version yet.
  const shown = !!trip && !!who
  useEffect(() => {
    if (!shown) return
    const warm = () => { for (const c of ON_DEMAND) void c.load().catch(() => {}) }
    if (!window.requestIdleCallback) return void setTimeout(warm, 500)
    const id = requestIdleCallback(warm, { timeout: 2000 })
    return () => cancelIdleCallback(id)
  }, [shown])

  // Warm the photo cache so every day has its picture offline.
  useEffect(() => {
    const keep = (src: string) => { if (src) new Image().src = src }
    for (const d of trip?.days ?? []) {
      keep(dayPhoto(trip!, d).photo)
      // The photos behind each card only matter to someone who chose photo cards.
      if (!VIEW && dayCard() === 'photos') dayPlacePhotos(trip!, d).forEach((g) => g.photos.forEach((p) => keep(p.src)))
    }
  }, [trip?.days])

  if (!trip || !doc || who === undefined) return <Opening />
  if (!who || (!VIEW && !trip.travellers.includes(who))) {
    return (
      <WhoPicker
        names={trip.travellers}
        onPick={(n) => {
          void setPref('who', n).then(() => setWho(n))
        }}
      />
    )
  }

  const say = (text: string, undo?: () => void) => setToast({ text, undo, at: Date.now() })
  /** Makes the edits and offers one Undo that puts every cell back. */
  const change = (text: string, edits: CellEdit[]) => {
    const before = beforeEdits(trip.doc, edits)
    for (const e of edits) void setCell(doc, e.tab, e.rowId, e.column, e.value)
    say(text, () => {
      for (const e of before) void setCell(doc, e.tab, e.rowId, e.column, e.value)
    })
  }
  const remove = (tab: DeletedRow['tab'], id: string, label: string) => change(`Deleted ${label}`, [{ tab, rowId: id, column: 'Deleted', value: 'TRUE' }])
  const added = (text: string, tab: DeletedRow['tab'], row: Row) => {
    const id = addRow(doc.tripId, tab, row)
    say(text, () => void setCell(doc, tab, id, 'Deleted', 'TRUE'))
  }
  const tick = (item: Item) => void setCell(doc, 'Itinerary', item.id, 'Done', item.done ? 'FALSE' : 'TRUE')
  const edit = (item: Item, column: string, value: string) => {
    if (column === 'Deleted') {
      setOpenItem(null)
      remove('Itinerary', item.id, item.plan)
    } else void setCell(doc, 'Itinerary', item.id, column, value)
  }
  const add = (day: Day, plan: string, optional = false) =>
    added(optional ? `Optional on Day ${day.day}` : `Added to Day ${day.day}`, 'Itinerary', { Day: String(day.day), Date: day.date, Plan: plan, Kind: 'Activity', Status: optional ? 'Optional' : 'No booking', Done: 'FALSE' })
  /** Moves an optional plan onto its day's timeline, with an Undo. */
  /** Saves one traveller's clothes for a day: one Outfits row each, so two people never collide. */
  const setOutfit = (day: number, who: string, pieces: string[]) => {
    const row = outfitRow(trip.outfits, day, who)
    if (row) void setCell(doc, 'Outfits', row.id, 'Pieces', pieces.join(' | '))
    else addRow(doc.tripId, 'Outfits', { Day: `Day ${day}`, Who: who, Pieces: pieces.join(' | ') })
  }
  const planIn = (item: Item) => change(`${item.plan} added to Day ${item.day}`, [{ tab: 'Itinerary', rowId: item.id, column: 'Status', value: plannedStatus(trip, item) }])
  const addCheck = (task: string, category: string) => category === PACKING ? added('Added to the packing list', 'Checklist', packRow(task, SHARED)) : added('Added to the checklist', 'Checklist', { Task: task, Category: category, Done: 'FALSE' })
  const pack: PackActions = {
    onPack: (c) => void setCell(doc, 'Checklist', c.id, 'Done', c.done ? 'FALSE' : 'TRUE'),
    onCount: (c, count) => void setCell(doc, 'Checklist', c.id, 'Count', String(count)),
    onToBuy: (c) => change(c.toBuy ? `Got ${c.task}` : `${c.task}: to buy`, [{ tab: 'Checklist', rowId: c.id, column: 'To buy', value: c.toBuy ? 'FALSE' : 'TRUE' }]),
    onRemove: (c) => remove('Checklist', c.id, c.task),
    onAdd: (tasks, forWho) => {
      const ids = tasks.map((t) => addRow(doc.tripId, 'Checklist', packRow(t, forWho)))
      say(tasks.length > 1 ? `${tasks.length} things added` : `Added ${tasks[0]}`, () => ids.forEach((id) => void setCell(doc, 'Checklist', id, 'Deleted', 'TRUE')))
    },
  }
  const addSpend = (e: Record<string, string>) => added('Spending logged', 'Expenses', e)
  const newPlace = (item: Item, lat: number, lng: number, name: string, source: string) => {
    const id = addRow(doc.tripId, 'Places', { Name: name, Lat: lat.toFixed(5), Lng: lng.toFixed(5), Kind: item.kind || 'Activity', Source: source, Checked: 'TRUE' })
    change(`Pinned ${item.plan}`, [{ tab: 'Itinerary', rowId: item.id, column: 'Place ID', value: id }])
  }
  const places: PlaceActions = {
    onLinkPlace: (item, p) => newPlace(item, p.lat, p.lng, p.name, 'Link'),
    onDropPin: (item) => {
      setOpenItem(null)
      setDropFor(item)
      location.hash = 'Map'
    },
  }
  /** Offline Directions from a plan: that day's map, focused on the pin when there is one. */
  const showOnMap = (placeId: string | null, day: number) => {
    setGoTo({ placeId, day })
    location.hash = 'Map'
  }
  const reorder = (list: Item[]) =>
    change('New order saved', list.flatMap((item, i) => (item.order === i ? [] : [{ tab: 'Itinerary' as const, rowId: item.id, column: 'Order', value: String(i) }])))
  const swap = (item: Item) => {
    void setCell(doc, 'Itinerary', item.id, 'Plan', item.planB)
    void setCell(doc, 'Itinerary', item.id, 'Plan B', item.plan)
    void setCell(doc, 'Itinerary', item.id, 'Status', 'Verify')
  }
  // Done on a plan's own day finishes it like on the road: swipe it away, then rate it.
  const onTheDay = (item: Item) => todayView(trip, now).day?.day === item.day
  const actions: MapActions = {
    onTick: tick,
    onPlanIn: planIn,
    onWear: setWearDay,
    onRate: (item, stars) => change(`${item.plan}: ${stars} star${stars > 1 ? 's' : ''}`, [{ tab: 'Itinerary', rowId: item.id, column: 'Rating', value: String(stars) }]),
    onEdit: edit,
    onSwap: swap,
    onBooked: (b) => change(b.booked ? `${b.what}: not booked` : `Booked ${b.what}`, [
      { tab: 'Bookings', rowId: b.id, column: 'Booked', value: b.booked ? 'FALSE' : 'TRUE' },
      { tab: 'Bookings', rowId: b.id, column: 'Booked by', value: b.booked ? '' : who },
    ]),
    places,
    onNewPin: (item, lat, lng) => newPlace(item, lat, lng, item.plan, 'You'),
    onAddSpot: (s, day) => {
      const target = trip.days.find((d) => d.day === day)
      if (!target) return
      const placeId = addRow(doc.tripId, 'Places', { Name: s.name, Lat: s.lat.toFixed(5), Lng: s.lng.toFixed(5), Kind: 'Activity', Source: 'Search', Checked: 'FALSE' })
      added(`Added ${s.name} to Day ${day}`, 'Itinerary', { Day: String(day), Date: target.date, Plan: s.name, Where: s.detail, Kind: 'Activity', Status: 'No booking', Done: 'FALSE', 'Place ID': placeId })
    },
    onPlace: (place, cells) => {
      for (const [column, value] of Object.entries(cells)) void setCell(doc, 'Places', place.id, column, value)
    },
  }

  const pick = (hit: Hit) => {
    setSearching(false)
    if (hit.target.to === 'item') setOpenItem(hit.target.item)
    else if (hit.target.to === 'list') location.hash = hit.target.hash
    else if (hit.target.to === 'row') {
      location.hash = hit.target.hash
      reveal(hit.target.rowId)
    } else if (hit.target.to === 'day') {
      setJumpDay(hit.target.day)
      location.hash = 'Plan'
    } else if (hit.target.to === 'doc') setDocOpen(hit.target.doc)
    else if (hit.target.to === 'spot') {
      setSpot(hit.target.spot)
      location.hash = 'Map'
    } else booking.onShow(hit.target.placeId)
  }
  const lists: ListActions = {
    onChecklist: (c) => void setCell(doc, 'Checklist', c.id, 'Done', c.done ? 'FALSE' : 'TRUE'),
    onWear: setWearDay,
    pack,
    onDeleteCheck: (c) => remove('Checklist', c.id, c.task),
    onProblem: (p) => {
      const id = p.ids[0] ?? ''
      const item = trip.items.find((i) => i.id === id)
      if (item) setOpenItem(item)
      else if (id.startsWith('st-')) location.hash = `Bookings/ToBook/${id}`
      else if (id.startsWith('bk-')) location.hash = `Bookings/ToBook/${id}`
      else location.hash = 'Plan'
    },
    onRestore: (d) => change(`Restored ${d.label}`, [{ tab: d.tab, rowId: d.id, column: 'Deleted', value: '' }]),
    onIdeaToDay: (wish, day) => {
      const target = trip.days.find((d) => d.day === day)
      if (target) add(target, wish.wish)
      void setCell(doc, 'Wishlist', wish.id, 'In plan', 'In plan')
    },
  }
  const booking: BookingActions = {
    onBooked: actions.onBooked,
    onConfirm: (row, code) => {
      const edits = confirmEdits(row, code, who)
      if (edits.length) change(row.bookingId ? `Booked ${row.title}` : 'Confirmation saved', edits)
    },
    onLike: (stay) => {
      // One like per stop, so liking a stay takes yours off the others.
      for (const s of trip.stays.filter((x) => x.base === stay.base)) {
        const had = s.votes.includes(who)
        const want = s.id === stay.id && !had
        if (had !== want) void setCell(doc, 'Stays', s.id, 'Votes', (want ? [...s.votes, who] : s.votes.filter((v) => v !== who)).join(', '))
      }
    },
    onChoose: (stay) => {
      change(`${stay.place} is now the plan`, choosePick(trip, stay))
    },
    onShow: (placeId) => {
      setFocus(placeId)
      location.hash = 'Map'
    },
    onBookFlow: (start) => setBookFlow({ start }),
    onDoc: setDocOpen,
    onAddDoc: (linkTo) => setAddDoc({ linkTo }),
  }
  const book: BookActions = {
    onClaim: (b: Booking, on: boolean) => {
      void setCell(doc, 'Bookings', b.id, 'Started by', on ? who : '')
      void setCell(doc, 'Bookings', b.id, 'Started at', on ? new Date(now).toISOString() : '')
    },
    onUnbook: (b) => actions.onBooked(b),
    onBookBy: (b, date) => {
      const value = bookByValue(date)
      change(value ? `${b.what}: book by ${dayLabel(value)}` : `${b.what}: no deadline`, [{ tab: 'Bookings', rowId: b.id, column: 'Book by', value }])
    },
    onBooked: (b, cells) => change(`Booked ${b.what}`, Object.entries(cells).map(([column, value]) => ({ tab: 'Bookings' as const, rowId: b.id, column, value }))),
    onRemove: (b) => {
      setBookFlow(null)
      remove('Bookings', b.id, b.what)
    },
    onDoc: setDocOpen,
    onAddDoc: (bookingId) => setAddDoc({ linkTo: bookingId }),
  }
  const saveDoc = (d: NewDoc) => added('Document saved', 'Documents', { ...d })
  actions.onBookFlow = (start) => setBookFlow({ start })
  actions.onDoc = setDocOpen
  /** Opens whatever a cost pays for: the plan's details, the stays list, or the booking. */
  const openRef = (ref: { type: string; id: string }) => {
    if (ref.type === 'item') {
      const item = trip.items.find((i) => i.id === ref.id)
      if (item) setOpenItem(item)
    } else if (ref.type === 'stay') location.hash = `Bookings/ToBook/${ref.id}`
    else if (ref.type === 'booking') {
      const b = trip.bookings.find((x) => x.id === ref.id)
      if (b && !b.booked) setBookFlow({ start: b.id })
      else location.hash = `Bookings/Booked/${ref.id}`
    }
  }
  const alertOpts = alertOptions(now, weather, unit)
  const me = people.find((p) => p.name === who)

  /** One add button for the whole app: it starts on what this screen holds, and the day in view. */
  const openAdd = (kind: AddKind, day: number | null = planDay()) => setAdding({ kind, day })

  return (
    <WeatherContext.Provider value={{ weather, loading: weatherLoading, unit }}>
    <div className="relative flex h-full flex-col md:flex-row">
      <TopBar queued={queued} who={who} alerts={alertCount(trip, me, alertOpts)} onAdd={() => openAdd(tab === 'Lists' ? 'Checklist' : tab === 'Money' ? 'Spending' : 'Activity')} onSearch={() => setSearching(true)} onMenu={() => setMenu('all')} />
      {bookFlow && <Suspense fallback={null}><BookFlow trip={trip} who={who} now={now} startId={bookFlow.start} actions={book} onClose={() => setBookFlow(null)} /></Suspense>}
      {addDoc && <AddDoc trip={trip} linkTo={addDoc.linkTo} onSave={saveDoc} onClose={() => setAddDoc(null)} />}
      {docOpen && <DocViewer doc={docOpen} onClose={() => setDocOpen(null)} onDelete={(d) => remove('Documents', d.id, d.title)} />}
      {intro && <Suspense fallback={null}><Intro who={who} onClose={() => { setSeenIntro(); setIntro(false) }} onAlerts={() => { setSeenIntro(); setIntro(false); setMenu('notifications') }} /></Suspense>}
      {update && !later && <UpdatePrompt onUpdate={update} onLater={() => setLater(true)} />}
      {wearDay !== null && trip.days.find((d) => d.day === wearDay) && <Suspense fallback={null}><WearSheet trip={trip} day={trip.days.find((d) => d.day === wearDay)!} onSet={setOutfit} onClose={() => setWearDay(null)} /></Suspense>}
      {searching && <Suspense fallback={null}><Search trip={trip} onClose={() => setSearching(false)} onPick={pick} /></Suspense>}
      {adding && <Suspense fallback={null}><AddSheet start={adding.kind} day={adding.day} trip={trip} who={who} now={now} actions={{ onActivity: (plan, day, optional) => { const d = trip.days.find((x) => x.day === day); if (d) add(d, plan, optional) }, onSpending: addSpend, onChecklist: addCheck }} onClose={() => setAdding(false)} /></Suspense>}
      {openItem && !VIEW && <ItemSheet trip={trip} items={sheetItems(trip, trip.items.find((i) => i.id === openItem.id) ?? openItem)} startId={openItem.id} completes={onTheDay(openItem)} onClose={() => setOpenItem(null)} onTick={tick} onEdit={edit} onSwap={swap} places={places} onDoc={setDocOpen} onBookFlow={actions.onBookFlow} onShow={showOnMap} />}
      {toast && (
        <div role="status" className="enter glass shadow-card fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+66px)] z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl px-4 py-1 md:bottom-6">
          <p className="min-w-0 truncate text-sm font-semibold">{toast.text}</p>
          {toast.undo && <button onClick={() => { toast.undo!(); setToast(null) }} className="press min-h-11 shrink-0 px-1 text-sm font-bold text-ink underline underline-offset-4">Undo</button>}
        </div>
      )}
      {menu && (
        <Suspense fallback={null}>
        <Menu
          trip={trip}
          trips={trips}
          who={who}
          start={menu}
          synced={doc.fetchedAt}
          queued={queued}
          opts={alertOpts}
          people={people}
          onSave={savePerson}
          onClose={() => setMenu(false)}
          onTrip={(id) => { void setPref('trip', id); setTripId(id) }}
          onSwitch={() => { setMenu(false); void setPref('who', '').then(() => setWho('')) }}
          unit={unit}
          onUnit={(u) => { setTempUnit(u); setUnit(u) }}
        />
        </Suspense>
      )}
      {conflicts?.length ? (
        <div className="pt-safe absolute inset-x-0 top-0 z-40 pt-10">
          {conflicts.map((c) => <ConflictBanner key={c.id} conflict={c} doc={doc} who={who} />)}
        </div>
      ) : null}
      {/* A tab mounts the first time it opens, then stays mounted, so each keeps its scroll
          position like a native app. */}
      {TABS.filter((t) => t === tab || opened.has(t)).map((t) => (
        <div key={t} hidden={t !== tab} className="min-h-0 min-w-0 flex-1">
          <Kept visible={t === tab}>
          <Suspense fallback={<Loading />}>
          {t === 'Map' && <MapHome trip={trip} now={now} trips={trips} onTrip={(id) => { void setPref('trip', id); setTripId(id) }} actions={actions} visible={tab === 'Map'} focus={focus} onFocused={() => setFocus(null)} goTo={goTo} onWent={() => setGoTo(null)} dropFor={dropFor} onDropped={() => setDropFor(null)} spot={spot} onSpotDone={() => setSpot(null)} />}
          {t === 'Plan' && <Trip trip={trip} now={now} onTick={tick} onEdit={edit} onAdd={(day) => openAdd('Activity', day)} onPlanIn={planIn} onWear={setWearDay} onSwap={swap} onOrder={reorder} places={places} onDoc={setDocOpen} onBookFlow={actions.onBookFlow} onShow={showOnMap} visible={tab === 'Plan'} jump={jumpDay} onJumped={() => setJumpDay(null)} />}
          {t === 'Bookings' && <Bookings trip={trip} who={who} now={now} booked={route.booked} openId={route.id} actions={booking} />}
          {t === 'Lists' && <Lists trip={trip} who={who} now={now} part={route.list} actions={lists} />}
          {t === 'Money' && <Money trip={trip} now={now} onOpen={openRef} onLog={() => openAdd('Spending')} onDelete={(e) => remove('Expenses', e.id, e.description)} />}
          </Suspense>
          </Kept>
        </div>
      ))}
      {/* A bottom bar on a phone, a rail down the side on a wide screen. Signed out there is only
          the Plan, so there is nowhere to go and no bar. */}
      {!VIEW && <nav aria-label="Main" className="bg-card pb-safe fixed inset-x-0 bottom-0 z-10 border-t border-line md:static md:order-first md:w-[84px] md:shrink-0 md:border-t-0 md:border-r">
        <ul className="mx-auto flex max-w-lg md:flex-col md:pt-2">
          {PLACES.map((p) => {
            const on = p.tabs.includes(tab)
            return (
              <li key={p.name} className="flex-1 md:flex-none">
                <a href={on ? undefined : p.href} role="link" aria-current={on ? 'page' : undefined} className={`press flex h-[54px] flex-col items-center justify-center gap-0.5 text-[11px] font-bold md:h-16 ${on ? 'text-ink' : 'text-quiet'}`}>
                  <span className={`flex h-7 w-14 items-center justify-center rounded-full ${on ? 'bg-ink/10' : ''}`}><Icon name={p.icon} size={21} /></span>
                  {p.name}
                </a>
              </li>
            )
          })}
        </ul>
      </nav>}
    </div>
    </WeatherContext.Provider>
  )
}
