// Photo day strip on top, one page per day below. Swipe between days; the strip follows.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { canReorder, dateParts, dayItems, optionalItems, sheetItems, todayView } from '../../shared/time'
import type { Day, Item, Trip as TripData } from '../../shared/trip'
import { DoneFold, ItemRow, NightRow, TimelineKey, nightHash } from '../components/ItemRow'
import { ItemSheet, type DocActions, type Edit, type PlaceActions, type ShowOnMap } from '../components/ItemSheet'
import { Reorder } from '../components/Reorder'
import { OptionalList } from '../components/OptionalList'
import { NightThreads } from '../components/NightThreads'
import { DayKit } from '../components/Wear'
import { PlanHead } from '../components/PlanHead'
import { Icon } from '../components/Icon'
import { ui } from '../components/ui'
import { DayBalanceBar, MixKey } from '../components/Balance'
import { cardStyle, dayCard, onCardStyle, onDayCard, type CardStyle, type DayCard } from '../lib/prefs'
import { DayPhotos } from '../components/DayPhotos'
import { dayCardPhoto, dayPlacePhotos } from '../../shared/dayPhoto'
import { scaleDay } from '../../shared/scale'
import { dayBalance } from '../../shared/balance'
import { dayDrawing, dayDrawingStill } from '../lib/drawings'
import { planDay, setPlanDay } from '../lib/planDay'

/** Asked for less motion: every drawing stays still. */
const STILL = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
import { VIEW } from '../lib/view'

/** Letters with macrons (Kaikōura) sit in their own font files, which the browser fetches only when
 * it first draws one. Days out of view are not drawn, so a title's font used to swap as its day
 * slid in. Asking up front means the words are right the first time they show. */
const readyFonts = () => {
  for (const font of ['20px "Bebas Neue"', '600 20px "Fraunces Variable"']) void document.fonts?.load(font, 'Aāō').catch(() => {})
}

/** One day fills a phone; wider panes show days side by side as columns (two from 600 px, three
 * from 960, four from 1380), sized from the pane itself so they always fit with no part column. */

const pageWidth = (el: HTMLElement) => (el.firstElementChild as HTMLElement | null)?.offsetWidth || el.clientWidth

/** The moving copy of a drawing. It fades in over the still one once it is ready, so the swap never
 * shows as a jump. */
function MovingDrawing({ src }: { src: string }) {
  const [ready, setReady] = useState(false)
  return <img src={src} alt="" onLoad={() => setReady(true)} className={`drawing drawing-moving absolute inset-0 size-full object-cover ${ready ? 'opacity-100' : 'opacity-0'}`} />
}

/** The top of a day, the same on a phone and in each wide column (Parth, 16 Dec 2026): where it is
 * and what you do, over the day's drawing or a photo, or as plain words (Parth, 24 Dec 2026). */
const DayHeader = memo(function DayHeader({ trip, day, card, active, pulse, onPhotos }: { trip: TripData; day: Day; card: DayCard; active: boolean; pulse: number; onPhotos: (day: number) => void }) {
  const parts = dateParts(day.date)
  const photo = useMemo(() => (card === 'photos' ? dayCardPhoto(trip, day) : null), [card, trip, day])
  const places = useMemo(() => (card === 'photos' ? dayPlacePhotos(trip, day).length : 0), [card, trip, day])
  // The date shows once, in the pill; the area and title sit on the picture, so nothing repeats
  // (Parth, 17 Dec 2026).
  const when = [day.day, `${parts.weekday} ${parts.date} ${parts.month}`.toUpperCase()].filter((x) => x !== '').join(' · ')
  const ring = pulse > 0 && <span key={pulse} className="day-pulse" aria-hidden />
  if (card === 'text') {
    return (
      <header data-day-card data-active={active || undefined} className="relative mb-2 rounded-card px-3 py-2">
        <p className="truncate text-[13px] font-semibold text-muted">{when}{day.area && ` · ${day.area}`}</p>
        <h1 className="text-[22px] leading-tight font-semibold">{day.title}</h1>
        {ring}
      </header>
    )
  }
  // A day with no photo of its own keeps its drawing rather than an empty box or someone else's view.
  return (
    <header data-day-card data-active={active || undefined} className="day-card shadow-card relative mb-2 overflow-hidden rounded-card bg-card">
      <div className="relative h-[clamp(132px,40cqw,176px)] overflow-hidden bg-photo-a @min-[600px]:h-[clamp(120px,15cqw,160px)]">
        {photo ? (
          <img src={photo.src} alt="" decoding="async" className="absolute inset-0 size-full object-cover" />
        ) : (
          <>
            {/* Only the day in view moves; the still copy sits under it. */}
            <img src={dayDrawingStill(day)} alt="" decoding="sync" className="drawing absolute inset-0 size-full object-cover" />
            {active && !STILL && <MovingDrawing src={dayDrawing(day)} />}
            <span aria-hidden className="drawing-dim absolute inset-0" />
          </>
        )}
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-[70%] bg-linear-to-t from-[#1f3a4d]/90 via-[#1f3a4d]/50 to-transparent" />
        <div className="day-words absolute inset-0 text-[#fbf3e4]">
          <span className="absolute top-2 left-2 rounded-full bg-sun px-2.5 text-[12px] leading-[22px] font-extrabold whitespace-nowrap text-[#1f1913] shadow-sm">{when}</span>
          {places > 0 && <span aria-hidden className="absolute top-2 right-2 flex h-[22px] items-center gap-1 rounded-full bg-black/50 px-2 text-[12px] font-bold text-white"><Icon name="photos" size={13} />{places}</span>}
          <div className="absolute inset-x-3 bottom-2">
            {day.area && <p className="poster-label truncate text-[clamp(15px,4.4cqw,19px)] uppercase @min-[600px]:text-[clamp(14px,1.7cqw,18px)]">{day.area}</p>}
            <h1 className="line-clamp-2 text-[20px] leading-tight font-semibold [text-shadow:0_1px_3px_rgb(0_0_0/.45)]">{day.title}</h1>
            {photo?.credit && <p className="mt-0.5 truncate text-[10px] font-medium text-white/85">{photo.credit}</p>}
          </div>
        </div>
      </div>
      {places > 0 && <button onClick={() => onPhotos(day.day)} aria-label={`Photos of Day ${day.day}, ${places} ${places === 1 ? 'place' : 'places'}`} className="absolute inset-0 rounded-card" />}
      {ring}
    </header>
  )
})

/** Swiping changes which day is active, so only the two days whose active state changed render
 * again; the rest keep what they drew. Every callback it gets is stable for that reason. */
const DayPage = memo(function DayPage({ trip, day, style, card, onPhotos, active, pulse, onOpen, onTick, onAdd, onOrder, onPlanIn, onWear }: {
  card: DayCard
  onPhotos: (day: number) => void
  /** The day you're on: its card lifts and its drawing moves. */
  active: boolean
  /** Goes up each time you jump to this day, which plays the gold ring once. */
  pulse: number
  trip: TripData
  day: Day
  style: CardStyle
  onOrder: (items: Item[]) => void
  onOpen: (id: string, day: number) => void
  onTick: (item: Item) => void
  /** Opens the shared Add sheet on this day. */
  onAdd: (day: number) => void
  onPlanIn: (item: Item) => void
  onWear: (day: number) => void
}) {
  const items = useMemo(() => dayItems(trip, day.day), [trip, day.day])
  const done = useMemo(() => items.filter((i) => i.done), [items])
  const left = useMemo(() => items.filter((i) => !i.done), [items])
  const stay = trip.stays.find((s) => s.id === day.nightAt)
  const scale = useMemo(() => (style === 'expanded' ? scaleDay(trip, left) : null), [style, trip, left])
  const balance = useMemo(() => dayBalance(trip, day), [trip, day])
  const optional = useMemo(() => optionalItems(trip, day.day), [trip, day.day])
  return (
    <section data-here={active || undefined} className="scroller day-page h-full w-full shrink-0 snap-center snap-always px-(--gutter) pb-24 @min-[600px]:w-1/2 @min-[600px]:snap-start @min-[600px]:px-2.5 @min-[960px]:w-1/3 @min-[1380px]:w-1/4 md:pb-6" aria-label={`Day ${day.day}`}>
      <DayHeader trip={trip} day={day} card={card} onPhotos={onPhotos} active={active} pulse={pulse} />
      <DayKit trip={trip} day={day} onOpen={onWear} />
      {items.length > 0 ? (
        <Reorder items={left} canMove={canReorder} onOrder={(next) => onOrder([...done, ...next])} label={(i) => i.plan} render={(i, handle) => <ItemRow trip={trip} zone={trip.timeZone} key={i.id} item={i} showStatus handle={handle} scale={scale?.get(i.id)} onOpen={() => onOpen(i.id, day.day)} onTick={() => onTick(i)} />} header={<DoneFold trip={trip} items={done} zone={trip.timeZone} onOpen={(i) => onOpen(i.id, day.day)} onTick={onTick} />} footer={<NightRow trip={trip} day={day} stubs onOpen={() => { location.hash = nightHash(day) }} />} />
      ) : (
        <>
          <p className="px-1 font-medium text-muted">Nothing planned yet.</p>
          {(stay || day.nightAt === 'Transit') && <ul className="shadow-card mt-2 rounded-card bg-card"><NightRow trip={trip} day={day} stubs onOpen={() => { location.hash = nightHash(day) }} /></ul>}
        </>
      )}
      <OptionalList items={optional} onOpen={(i) => onOpen(i.id, day.day)} onPlanIn={onPlanIn} />
      <button data-edit onClick={() => onAdd(day.day)} className={`${ui.quiet} mt-1`}><Icon name="plus" size={16} />Add to this day</button>
      <DayBalanceBar b={balance} />
    </section>
  )
})

export function Trip({ trip, now, onTick, onEdit, onAdd, onSwap, onOrder, onPlanIn, onWear, places, onDoc, onBookFlow, onShow, visible, jump = null, onJumped }: {
  onOrder: (items: Item[]) => void
  places: PlaceActions
  onDoc?: DocActions['onDoc']
  onBookFlow?: DocActions['onBookFlow']
  onShow?: ShowOnMap
  trip: TripData
  now: number
  onTick: (item: Item) => void
  onEdit: Edit
  /** Opens the shared Add sheet on this day. */
  onAdd: (day: number) => void
  onPlanIn: (item: Item) => void
  onWear: (day: number) => void
  onSwap: (item: Item) => void
  visible: boolean
  /** A day to turn to, from search. */
  jump?: number | null
  onJumped?: () => void
}) {
  // Worked out once: it goes through every plan of the trip.
  const [index, setIndex] = useState(() => Math.max(trip.days.findIndex((d) => d.day === todayView(trip, now).day?.day), 0))
  const indexNow = useRef(index)
  indexNow.current = index
  const [pulse, setPulse] = useState({ i: -1, n: 0 })
  const ring = (i: number) => setPulse((p) => ({ i, n: p.n + 1 }))
  const [style, setStyle] = useState<CardStyle>(cardStyle)
  // Changed from the profile, which sits on top, so it switches straight away with no animation.
  useEffect(() => onCardStyle(setStyle), [])
  useEffect(readyFonts, [])
  // Signed out there is no profile to choose in, so guests always get the drawings.
  const [card, setCard] = useState<DayCard>(() => (VIEW ? 'drawing' : dayCard()))
  useEffect(() => onDayCard(setCard), [])
  const [photosOf, setPhotosOf] = useState<number | null>(null)
  const photoDay = trip.days.find((d) => d.day === photosOf)
  const [open, setOpenRaw] = useState<{ id: string; day: number } | null>(null)
  // Signed out, plans don't open (Parth, 16 Dec 2026: the guest view stays simple).
  const setOpen = (o: { id: string; day: number } | null) => { if (!VIEW) setOpenRaw(o) }
  // The days get callbacks that never change, which call whatever the latest ones are, so a swipe
  // draws only the days whose look it changes.
  const latest = useRef({ onTick, onAdd, onOrder, onPlanIn, onWear })
  latest.current = { onTick, onAdd, onOrder, onPlanIn, onWear }
  const dayActions = useMemo(() => ({
    onOpen: (id: string, d: number) => { if (!VIEW) setOpenRaw({ id, day: d }) },
    onTick: (item: Item) => latest.current.onTick(item),
    onAdd: (d: number) => latest.current.onAdd(d),
    onOrder: (items: Item[]) => latest.current.onOrder(items),
    onPlanIn: (item: Item) => latest.current.onPlanIn(item),
    onWear: (d: number) => latest.current.onWear(d),
  }), [])
  // The sheet follows the plan by ID, so it stays open if the plan moves on or off the timeline.
  const opened = open ? trip.items.find((i) => i.id === open.id) : undefined
  const pager = useRef<HTMLDivElement>(null)
  // How many days fit side by side; one means a phone layout (E1), more means column headers (E2).
  const [cols, setCols] = useState(1)
  useLayoutEffect(() => {
    const el = pager.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const measure = () => { if (el.clientWidth) setCols(Math.max(1, Math.round(el.clientWidth / pageWidth(el)))) }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    measure()
    return () => ro.disconnect()
  }, [visible])

  // A hidden tab has no width, so the pager is placed when the tab shows, and scroll events
  // are ignored until that placement has settled.
  const placed = useRef(false)
  useLayoutEffect(() => {
    if (!visible || !pager.current) return
    placed.current = false
    const el = pager.current
    const at = trip.days.findIndex((d) => d.day === planDay())
    const to = at < 0 ? index : at
    if (to !== index) { indexNow.current = to; setIndex(to) }
    el.scrollLeft = pageWidth(el) * to
    const frame = requestAnimationFrame(() => {
      el.scrollLeft = pageWidth(el) * to
      placed.current = true
      setPlanDay(trip.days[to]?.day ?? 0)
    })
    return () => cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  // The map opens on the day you were reading here, and the other way round.
  useEffect(() => { if (visible && placed.current) setPlanDay(trip.days[index]?.day ?? 0) }, [index, visible]) // eslint-disable-line react-hooks/exhaustive-deps

  const go = (i: number) => {
    ring(i)
    const el = pager.current
    if (el) el.scrollTo({ left: pageWidth(el) * i, behavior: 'smooth' })
  }

  // Search turns straight to a day. It waits a frame so it lands after the tab's own placement.
  useEffect(() => {
    if (jump === null || !visible) return
    const i = trip.days.findIndex((d) => d.day === jump)
    if (i < 0) return onJumped?.()
    setIndex(i)
    ring(i)
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = pager.current
      if (el) el.scrollLeft = pageWidth(el) * i
      onJumped?.()
    }))
    return () => cancelAnimationFrame(frame)
  }, [jump, visible]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main className="pt-safe @container flex h-full flex-col">
      <PlanHead trip={trip} now={now} view="Plan" index={index} cols={cols} visible={visible} onDay={go} help={<><TimelineKey />{style === 'expanded' && <span className="px-1 font-semibold text-muted"><MixKey /></span>}</>} />
      <div className="relative flex min-h-0 flex-1">
      <div
        ref={pager}
        data-day-pager
        onScroll={(e) => {
          const el = e.currentTarget
          if (!placed.current || !el.clientWidth) return
          // Scroll fires every frame of a swipe; only a new day is worth a render.
          const i = Math.round(el.scrollLeft / pageWidth(el))
          if (i !== indexNow.current) {
            indexNow.current = i
            setIndex(i)
          }
        }}
        className="pager relative flex min-h-0 min-w-0 flex-1 snap-x snap-mandatory overflow-x-auto @min-[600px]:scroll-px-2.5 @min-[600px]:px-2.5"
      >
        {trip.days.map((d, i) => (
          <DayPage key={d.id} trip={trip} day={d} style={style} card={card} onPhotos={setPhotosOf} active={i === index} pulse={pulse.i === i ? pulse.n : 0} {...dayActions} />
        ))}
        <NightThreads pager={pager} version={`${style}-${trip.days.map((d) => d.nightAt).join()}`} />
      </div>
      </div>
      {photoDay && <DayPhotos trip={trip} day={photoDay} onClose={() => setPhotosOf(null)} />}
      {open && (
        <ItemSheet trip={trip} items={opened ? sheetItems(trip, opened) : []} startId={open.id} onClose={() => setOpen(null)} onTick={onTick} onEdit={onEdit} onSwap={onSwap} places={places} onDoc={onDoc} onBookFlow={onBookFlow} onShow={onShow} />
      )}
    </main>
  )
}
