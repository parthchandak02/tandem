import { SIGN_IN, VIEW } from './lib/view'
import { useLiveQuery } from 'dexie-react-hooks'
import { lazy, memo, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { choosePick, type CellEdit } from '../shared/decide'
import { cacheDocFile } from '../shared/documents'
import { bookByValue } from '../shared/booking'
import type { Row } from '../shared/doc'
import type { Hit, Spot } from '../shared/search'
import { dayLabel, plannedStatus, sheetItems, todayView } from '../shared/time'
import { dayPhoto, dayPlacePhotos } from '../shared/dayPhoto'
import { confirmEdits, type Pass } from '../shared/wallet'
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
import { SEGMENTS, type Segment } from './lib/segments'
import { Trip } from './screens/Trip'
import type { Booking, TripDocument } from '../shared/trip'
import { AlertsSheet, alertCount, alertOptions } from './components/Alerts'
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
const Today = onDemand(() => import('./screens/Today').then((m) => m.Today))
const Lists = onDemand(() => import('./screens/Lists').then((m) => m.Lists))
const Money = onDemand(() => import('./screens/Money').then((m) => m.Money))
const WearScreen = onDemand(() => import('./screens/WearScreen').then((m) => m.WearScreen))
const Wallet = onDemand(() => import('./screens/Wallet').then((m) => m.Wallet))
const Profile = onDemand(() => import('./components/Profile').then((m) => m.Profile))
const Search = onDemand(() => import('./components/Search').then((m) => m.Search))
const AddSheet = onDemand(() => import('./components/AddSheet').then((m) => m.AddSheet))
const BookFlow = onDemand(() => import('./components/BookFlow').then((m) => m.BookFlow))
const WearSheet = onDemand(() => import('./components/Wear').then((m) => m.WearSheet))
const Intro = onDemand(() => import('./components/Intro').then((m) => m.Intro))
const ON_DEMAND = [MapHome, Lists, Money, WearScreen, Wallet, Profile, Search, AddSheet, BookFlow, WearSheet]
/** What a screen shows for the moment it takes to load the first time. */
const Loading = () => <div aria-hidden className="shimmer h-full w-full opacity-40" />

// Each mode shows its own tabs. Each stays mounted once opened, so a link or a mode flip never loses your place.
const TABS = ['Map', 'Plan', 'Lists', 'Wear', 'Money', 'Today', 'Wallet']
// On the trip, Today leads: it's what you open the app for.
// One set of tabs (Parth dropped Plan and Trip modes, 25 Nov 2026). The Map tab is now the Trip tab:
// the map with one day's sheet. Its hash stays #Map so old links and reminders still open it.
const MAIN_TABS = ['Map', 'Plan', 'Lists', 'Wear', 'Wallet', 'Money']
const ICONS: Record<string, string> = { Map: 'map', Plan: 'plan', Lists: 'todo', Money: 'money', Today: 'today', Wallet: 'wallet', Wear: 'shirt' }
/** Signed out, the site is the plan and the map only: no to-dos, wallet, money or clothes (Parth, 16 Dec 2026). */
const GUEST_TABS = ['Map', 'Plan']
const LABELS: Record<string, string> = { Map: 'Trip', Lists: 'To do' }
const TOAST_MS = 5000
const tabFromHash = (fallback = 'Map') => {
  const tab = location.hash.slice(1).split('/')[0]
  // Today now lives in the Trip tab's day sheet, so old links and reminders open it.
  if (tab === 'Today') return 'Map'
  // A guest who follows an old link to a private tab lands on the plan.
  if (VIEW && TABS.includes(tab) && !GUEST_TABS.includes(tab)) return 'Plan'
  return TABS.includes(tab) ? tab : fallback
}
const segmentFromHash = (): Segment => {
  const part = location.hash.split('/')[1] as Segment
  return SEGMENTS.includes(part) ? part : 'Bookings'
}

/** Says nothing while all is well. It speaks up when offline, holding edits, signed out or out of date. */
const VIEWER = 'Viewer'

/** What the view-only copy shows in place of a private screen, so people know it exists. */
function Private({ title }: { title: string }) {
  return (
    <main className="pt-safe flex h-full flex-col items-center justify-center gap-2 px-(--gutter) text-center">
      <span className="flex size-14 items-center justify-center rounded-full border-2 border-dashed border-muted text-muted"><Icon name="money" size={26} /></span>
      <h1 className="font-display text-2xl font-extrabold">{title}</h1>
      <p className="font-medium text-muted">Private in the view-only copy</p>
    </main>
  )
}

function StatusBar({ queued, onSearch, alerts, onAlerts }: { queued: number; onSearch: () => void; alerts: number; onAlerts: () => void }) {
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
  if (net === 'offline') note = <p className={style}>{dot('#ffb020')}Offline{queued > 0 ? `, ${queued} to send` : ''}</p>
  else if (queued > 0) note = <p className={style}>{dot('#ffb020')}{queued} to send</p>
  return (
    <div className="pt-safe pointer-events-none fixed inset-x-0 top-0 z-20 flex justify-end px-(--gutter)">
      {/* One 44 px row, the same as every screen's title row, so nothing under it is covered.
          Its width is published as --bar-w, and title rows keep that much space free. */}
      <div ref={bar} className="pointer-events-auto flex h-11 items-center gap-1.5">
        {note}
        {/* View only, and the one way in: the password unlocks editing at this same address.
            Nothing else on the view-only site leads to the password page (Parth, 7 Dec 2026). */}
        {VIEW && <p className={style}>{dot('var(--teal)')}View only</p>}
        {VIEW && <a href={SIGN_IN} className={`press tap-44 ${style} text-teal`}>Sign in</a>}
        <button data-edit onClick={onAlerts} aria-label={alerts ? `Alerts, ${alerts} need you` : 'Alerts'} className="press tap-44 glass-crisp shadow-card flex size-(--bar-control) items-center justify-center rounded-full text-ink">
          <Icon name="bell" size={18} />
          {alerts > 0 && <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-hot px-1 text-[10px] font-extrabold text-white">{alerts > 9 ? '9+' : alerts}</span>}
        </button>
        <button data-full onClick={onSearch} aria-label="Search" className="press tap-44 glass-crisp shadow-card flex size-(--bar-control) items-center justify-center rounded-full text-ink"><Icon name="search" size={18} /></button>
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
    <div role="status" className="enter shadow-card mx-3 mb-2 rounded-2xl border-2 border-hot bg-card p-3 text-sm font-semibold">
      <p>
        {person === who ? 'Your other phone' : person} changed {c.column} to {conflict.current || 'blank'}. You wrote {c.newValue || 'blank'}.
      </p>
      <div className="mt-2 flex gap-2">
        <button onClick={keep} className="press min-h-11 flex-1 rounded-xl border-2 border-line font-bold">Keep {theirs}</button>
        <button onClick={() => void mine()} className="press min-h-11 flex-1 rounded-xl bg-hot font-bold text-white">Use mine</button>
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
        <button key={n} onClick={() => onPick(n)} className="press min-h-14 rounded-2xl bg-hot text-lg font-bold text-white">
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

/** The round add button. It keeps its own hidden or shown state, so hiding it while you scroll
 * draws only the button, not the whole app. */
function AddButton({ tab, show, onAdd }: { tab: string; show: boolean; onAdd: () => void }) {
  const [fabAway, setFabAway] = useState(false)
  // The add button hides while you scroll down any list and returns when you scroll back up, so it
  // never sits on top of what you're reading. Scroll events don't bubble, so this listens early.
  useEffect(() => {
    const last = new WeakMap<EventTarget, number>()
    const onScroll = (e: Event) => {
      const el = e.target as HTMLElement
      if (!el || typeof el.scrollTop !== 'number') return
      const prev = last.get(el) ?? 0
      const top = el.scrollTop
      if (Math.abs(top - prev) < 8) return
      last.set(el, top)
      setFabAway(top > prev && top > 40)
    }
    document.addEventListener('scroll', onScroll, true)
    return () => document.removeEventListener('scroll', onScroll, true)
  }, [])
  useEffect(() => setFabAway(false), [tab])
  // It also steps aside while someone types, so it never sits on a form's own buttons.
  useEffect(() => {
    const typing = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) setFabAway(e.type === 'focusin')
    }
    document.addEventListener('focusin', typing)
    document.addEventListener('focusout', typing)
    return () => {
      document.removeEventListener('focusin', typing)
      document.removeEventListener('focusout', typing)
    }
  }, [])
  if (!show) return null
  return <button data-edit onClick={onAdd} aria-label="Add something" className={`fab ${fabAway ? 'away' : ''} press fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+66px)] z-[9] flex size-14 items-center justify-center rounded-full bg-teal text-on-teal shadow-lg md:right-6 md:bottom-6`}><Icon name="plus" size={26} /></button>
}

export function App() {
  const [focus, setFocus] = useState<string | null>(null)
  const update = useUpdate()
  const [tripId, setTripId] = useState<string | null>(null)
  const [who, setWho] = useState<string | null | undefined>(undefined)
  const { trip, doc, queued } = useTrip(tripId)
  const now = useNow()
  const conflicts = useLiveQuery(() => db.conflicts.toArray(), [])
  const [tab, setTab] = useState(tabFromHash)
  const [opened, setOpened] = useState(() => new Set<string>())
  useEffect(() => setOpened((s) => (s.has(tab) ? s : new Set(s).add(tab))), [tab])
  const [segment, setSegment] = useState(segmentFromHash)
  const [profile, setProfile] = useState(false)
  const [searching, setSearching] = useState(false)
  const [jumpDay, setJumpDay] = useState<number | null>(null)
  const [adding, setAdding] = useState<false | AddKind>(false)
  const [openItem, setOpenItem] = useState<Item | null>(null)
  const [dropFor, setDropFor] = useState<Item | null>(null)
  const [spot, setSpot] = useState<Spot | null>(null)
  const [toast, setToast] = useState<{ text: string; undo?: () => void; at: number } | null>(null)
  const [trips, setTrips] = useState<TripChoice[]>([])
  const [alertsOpen, setAlertsOpen] = useState(false)
  const [walletOpen, setWalletOpen] = useState(false)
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
    const onHash = () => {
      setTab(tabFromHash())
      setSegment(segmentFromHash())
    }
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

  // On the trip, opening the app lands on Today unless a link said otherwise.
  useEffect(() => {
    if (!trip || location.hash) return
    if (todayView(trip, now).day) setTab('Map')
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
    const before = edits.map((e) => ({ ...e, value: doc.tabs[e.tab].find((r) => r.ID === e.rowId)?.[e.column] ?? '' }))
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
    const row = doc.tabs.Outfits?.find((r) => r.Who === who && Number((r.Day ?? '').replace(/\D/g, '')) === day && r.Deleted !== 'TRUE')
    if (row) void setCell(doc, 'Outfits', row.ID, 'Pieces', pieces.join(' | '))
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
    onWallet: () => setWalletOpen(true),
    onSpend: () => setAdding('Spending'),
    onRate: (item, stars) => change(`${item.plan}: ${stars} star${stars > 1 ? 's' : ''}`, [{ tab: 'Itinerary', rowId: item.id, column: 'Rating', value: String(stars) }]),
    onEdit: edit,
    onSwap: swap,
    onBooked: (b) => change(b.booked ? `${b.what}: not booked` : `Booked ${b.what}`, [
      { tab: 'Bookings', rowId: b.id, column: 'Booked', value: b.booked ? 'FALSE' : 'TRUE' },
      { tab: 'Bookings', rowId: b.id, column: 'Booked by', value: b.booked ? '' : who },
    ]),
    onChecklist: (c) => void setCell(doc, 'Checklist', c.id, 'Done', c.done ? 'FALSE' : 'TRUE'),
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
    } else lists.onShow(hit.target.placeId)
  }
  const lists: ListActions = {
    onBooked: actions.onBooked,
    onChecklist: actions.onChecklist,
    onConfirm: (b, code) => void setCell(doc, 'Bookings', b.id, 'Confirmation', code),
    onAddChecklist: addCheck,
    onDeleteCheck: (c) => remove('Checklist', c.id, c.task),
    onProblem: (p) => {
      const id = p.ids[0] ?? ''
      const item = trip.items.find((i) => i.id === id)
      if (item) setOpenItem(item)
      else if (id.startsWith('st-')) location.hash = `Lists/Stays/${id}`
      else if (id.startsWith('bk-')) location.hash = 'Lists/Bookings'
      else location.hash = 'Plan'
    },
    onRestore: (d) => change(`Restored ${d.label}`, [{ tab: d.tab, rowId: d.id, column: 'Deleted', value: '' }]),
    onIdeaToDay: (wish, day) => {
      const target = trip.days.find((d) => d.day === day)
      if (target) add(target, wish.wish)
      void setCell(doc, 'Wishlist', wish.id, 'In plan', 'In plan')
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
    onBookFlow: () => {},
    onDoc: () => {},
    onAddDoc: () => {},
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
  lists.onBookFlow = (start) => setBookFlow({ start })
  lists.onDoc = setDocOpen
  lists.onAddDoc = (linkTo) => setAddDoc({ linkTo })
  /** Opens whatever a cost pays for: the plan's details, the stays list, or the booking. */
  const openRef = (ref: { type: string; id: string }) => {
    if (ref.type === 'item') {
      const item = trip.items.find((i) => i.id === ref.id)
      if (item) setOpenItem(item)
    } else if (ref.type === 'stay') location.hash = `Lists/Stays/${ref.id}`
    else if (ref.type === 'booking') {
      const b = trip.bookings.find((x) => x.id === ref.id)
      if (b && !b.booked) setBookFlow({ start: b.id })
      else location.hash = 'Lists/Bookings'
    }
  }
  const alertOpts = alertOptions(now, weather, unit)
  const me = people.find((p) => p.name === who)

  const confirm = (pass: Pass, code: string) => {
    const edits = confirmEdits(pass, code, who)
    if (edits.length) change(pass.bookingId ? `Booked ${pass.title}` : 'Confirmation saved', edits)
  }

  return (
    <WeatherContext.Provider value={{ weather, loading: weatherLoading, unit }}>
    <div className="relative flex h-full flex-col md:flex-row">
      <StatusBar queued={queued} onSearch={() => setSearching(true)} alerts={alertCount(trip, me, alertOpts)} onAlerts={() => setAlertsOpen(true)} />
      {alertsOpen && <AlertsSheet trip={trip} who={who} people={people} onSave={savePerson} opts={alertOpts} onClose={() => setAlertsOpen(false)} />}
      {bookFlow && <Suspense fallback={null}><BookFlow trip={trip} who={who} now={now} startId={bookFlow.start} actions={book} onClose={() => setBookFlow(null)} /></Suspense>}
      {addDoc && <AddDoc trip={trip} linkTo={addDoc.linkTo} onSave={saveDoc} onClose={() => setAddDoc(null)} />}
      {docOpen && <DocViewer doc={docOpen} onClose={() => setDocOpen(null)} onDelete={(d) => remove('Documents', d.id, d.title)} />}
      {intro && <Suspense fallback={null}><Intro who={who} onClose={() => { setSeenIntro(); setIntro(false) }} onAlerts={() => { setSeenIntro(); setIntro(false); setAlertsOpen(true) }} /></Suspense>}
      {update && !later && <UpdatePrompt onUpdate={update} onLater={() => setLater(true)} />}
      {walletOpen && (
        <div role="dialog" aria-modal="true" aria-label="Wallet" className="enter fixed inset-0 z-30 flex flex-col bg-paper">
          <button onClick={() => setWalletOpen(false)} className="press glass shadow-card fixed bottom-[calc(env(safe-area-inset-bottom)+16px)] left-1/2 z-40 flex min-h-12 -translate-x-1/2 items-center gap-1.5 rounded-full px-5 font-bold"><Icon name="map" size={18} />Back to trip</button>
          <div className="min-h-0 flex-1 overflow-y-auto pb-24"><Suspense fallback={<Loading />}><Wallet trip={trip} onConfirm={confirm} onBooked={actions.onBooked} onDoc={setDocOpen} onAddDoc={() => setAddDoc({})} /></Suspense></div>
        </div>
      )}
      {wearDay !== null && trip.days.find((d) => d.day === wearDay) && <Suspense fallback={null}><WearSheet trip={trip} day={trip.days.find((d) => d.day === wearDay)!} onSet={setOutfit} onClose={() => setWearDay(null)} /></Suspense>}
      {searching && <Suspense fallback={null}><Search trip={trip} onClose={() => setSearching(false)} onPick={pick} /></Suspense>}
      {adding && <Suspense fallback={null}><AddSheet start={adding} trip={trip} who={who} now={now} actions={{ onActivity: (plan, day, optional) => { const d = trip.days.find((x) => x.day === day); if (d) add(d, plan, optional) }, onSpending: addSpend, onChecklist: addCheck }} onClose={() => setAdding(false)} /></Suspense>}
      {openItem && !VIEW && <ItemSheet trip={trip} items={sheetItems(trip, trip.items.find((i) => i.id === openItem.id) ?? openItem)} startId={openItem.id} completes={onTheDay(openItem)} onClose={() => setOpenItem(null)} onTick={tick} onEdit={edit} onSwap={swap} places={places} onDoc={setDocOpen} onBookFlow={actions.onBookFlow} />}
      <AddButton tab={tab} show={tab !== 'Map' && tab !== 'Wear'} onAdd={() => setAdding('Activity')} />
      {toast && (
        <div role="status" className="enter glass shadow-card fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+66px)] z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-full px-4 py-2 md:bottom-6">
          <p className="min-w-0 truncate text-sm font-semibold">{toast.text}</p>
          {toast.undo && <button onClick={() => { toast.undo!(); setToast(null) }} className="press min-h-11 shrink-0 px-1 text-sm font-bold text-teal">Undo</button>}
        </div>
      )}
      {profile && (
        <Suspense fallback={null}>
        <Profile
          trip={trip}
          trips={trips}
          who={who}
          synced={doc.fetchedAt}
          queued={queued}
          onClose={() => setProfile(false)}
          onTrip={(id) => { void setPref('trip', id); setTripId(id) }}
          onSwitch={() => { setProfile(false); void setPref('who', '').then(() => setWho('')) }}
          unit={unit}
          onUnit={(u) => { setTempUnit(u); setUnit(u) }}
          onAlerts={() => { setProfile(false); setAlertsOpen(true) }}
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
          {t === 'Map' && <MapHome trip={trip} now={now} trips={trips} onTrip={(id) => { void setPref('trip', id); setTripId(id) }} actions={actions} visible={tab === 'Map'} focus={focus} onFocused={() => setFocus(null)} dropFor={dropFor} onDropped={() => setDropFor(null)} spot={spot} onSpotDone={() => setSpot(null)} />}
          {t === 'Today' && <Today trip={trip} now={now} actions={actions} />}
          {t === 'Plan' && <Trip trip={trip} now={now} onTick={tick} onEdit={edit} onAdd={add} onPlanIn={planIn} onWear={setWearDay} onSwap={swap} onOrder={reorder} places={places} onDoc={setDocOpen} onBookFlow={actions.onBookFlow} visible={tab === 'Plan'} jump={jumpDay} onJumped={() => setJumpDay(null)} />}
          {t === 'Lists' && <Lists trip={trip} who={who} now={now} segment={segment} actions={lists} />}
          {t === 'Money' && VIEW && <Private title="Money" />}
          {t === 'Money' && !VIEW && <Money trip={trip} now={now} onOpen={openRef} onLog={() => setAdding('Spending')} onDelete={(e) => remove('Expenses', e.id, e.description)} />}
          {t === 'Wear' && <WearScreen trip={trip} who={who} now={now} onOpen={setWearDay} pack={pack} />}
          {t === 'Wallet' && <Wallet trip={trip} onConfirm={confirm} onBooked={actions.onBooked} onDoc={setDocOpen} onAddDoc={() => setAddDoc({})} />}
          </Suspense>
          </Kept>
        </div>
      ))}
      {/* A bottom bar on a phone, a rail down the side on a wide screen. */}
      {<nav aria-label="Main" className="glass pb-safe fixed inset-x-0 bottom-0 z-10 border-t border-line md:static md:order-first md:flex md:w-[72px] md:shrink-0 md:flex-col md:border-t-0 md:border-r">
        <ul className="flex md:h-full md:w-full md:flex-col md:pt-2">
          {(VIEW ? GUEST_TABS : MAIN_TABS).map((t) => (
            <li key={t} className="flex-1 md:flex-none">
              <a
                href={`#${t}`}
                aria-current={t === tab ? 'page' : undefined}
                className={`press flex h-[54px] md:h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${t === tab ? 'text-teal' : 'text-muted'}`}
              >
                <Icon name={ICONS[t]} size={23} />
                {LABELS[t] ?? t}
              </a>
            </li>
          ))}
          <li className="flex-1 md:mt-auto md:flex-none md:pb-2">
            <button data-edit onClick={() => setProfile(true)} aria-label="Profile" className="press flex h-[54px] w-full flex-col items-center justify-center gap-0.5 text-[11px] font-bold text-muted md:h-14">
              <span className="flex size-[23px] items-center justify-center rounded-full border-2 border-current text-[11px] font-extrabold">{who.slice(0, 1)}</span>
              {who}
            </button>
          </li>
        </ul>
      </nav>}
    </div>
    </WeatherContext.Provider>
  )
}
