// Photo day strip on top, one page per day below. Swipe between days; the strip follows.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { canReorder, dateParts, dayItems, dayLabel, daysUntil, localDate, optionalItems, sheetItems, todayView } from '../../shared/time'
import type { Day, Item, Trip as TripData } from '../../shared/trip'
import { DoneFold, ItemRow, NightRow, TimelineKey, nightHash } from '../components/ItemRow'
import { ItemSheet, type DocActions, type Edit, type PlaceActions } from '../components/ItemSheet'
import { Reorder } from '../components/Reorder'
import { OptionalList } from '../components/OptionalList'
import { NightThreads } from '../components/NightThreads'
import { DayKit } from '../components/Wear'
import { DayMap, hasDayMap } from '../components/DayMap'
import { Icon } from '../components/Icon'
import { DayBalanceBar, MixKey } from '../components/Balance'
import { cardStyle, dayCard, onCardStyle, onDayCard, openDayMaps, setDayMapOpen, type CardStyle, type DayCard } from '../lib/prefs'
import { DayPhotos } from '../components/DayPhotos'
import { dayCardPhoto, dayPlacePhotos } from '../../shared/dayPhoto'
import { scaleDay } from '../../shared/scale'
import { dayBalance } from '../../shared/balance'
import { dayDrawing, dayDrawingStill } from '../lib/drawings'

/** Asked for less motion: every drawing stays still. */
const STILL = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
import { VIEW } from '../lib/view'

/** Letters with macrons (Kaikōura) sit in their own font files, which the browser fetches only when
 * it first draws one. Days out of view are not drawn, so a title's font used to swap as its day
 * slid in. Asking up front means the words are right the first time they show. */
const readyFonts = () => {
  for (const font of ['20px "Bebas Neue"', '600 20px "Fraunces Variable"']) void document.fonts?.load(font, 'Aāō').catch(() => {})
}

/** Typing shows two ways in: Add puts it on the timeline, Optional keeps it in the maybe list. */
function AddItem({ day, onAdd }: { day: Day; onAdd: Add }) {
  const [text, setText] = useState('')
  const save = (optional: boolean) => {
    if (text.trim()) onAdd(day, text.trim(), optional)
    setText('')
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save(false)
      }}
      data-edit
      className="mt-2 flex gap-2"
    >
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Add something to this day"
        aria-label={`Add something to Day ${day.day}`}
        className="min-h-11 min-w-0 flex-1 rounded-2xl border-2 border-dashed border-muted bg-card/60 px-3.5 font-medium text-ink placeholder:text-muted"
      />
      {text.trim() && (
        <>
          <button type="button" onClick={() => save(true)} className="press min-h-11 rounded-2xl border-2 border-dashed border-muted px-3 font-bold text-muted">Optional</button>
          <button className="press min-h-11 rounded-2xl bg-teal px-4 font-bold text-on-teal">Add</button>
        </>
      )}
    </form>
  )
}

/** One day fills a phone; wider panes show days side by side as columns (two from 600 px, three
 * from 960, four from 1380), sized from the pane itself so they always fit with no part column. */
export type Add = (day: Day, plan: string, optional?: boolean) => void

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
  onAdd: Add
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
  const canMap = useMemo(() => hasDayMap(trip, day.day), [trip, day.day])
  const [mapOpen, setMapOpen] = useState(() => openDayMaps().includes(day.id))
  const toggleMap = (open: boolean) => {
    setMapOpen(open)
    setDayMapOpen(day.id, open)
  }
  return (
    <section data-here={active || undefined} className="scroller day-page h-full w-full shrink-0 snap-center snap-always px-3 pb-28 @min-[600px]:w-1/2 @min-[600px]:snap-start @min-[600px]:px-2.5 @min-[960px]:w-1/3 @min-[1380px]:w-1/4 md:pb-6" aria-label={`Day ${day.day}`}>
      <DayHeader trip={trip} day={day} card={card} onPhotos={onPhotos} active={active} pulse={pulse} />
      <DayKit trip={trip} day={day} onOpen={onWear} />
      <DayBalanceBar b={balance}>
        {canMap && (
          <button data-full onClick={() => toggleMap(!mapOpen)} aria-pressed={mapOpen} aria-expanded={mapOpen} aria-label={`Map of Day ${day.day}`} className="press -my-2 flex min-h-11 shrink-0 items-center">
            <span className={`flex h-6 items-center rounded-full border-2 px-1.5 ${mapOpen ? 'border-teal bg-teal text-on-teal' : 'border-quiet text-quiet'}`}><Icon name="map" size={13} /></span>
          </button>
        )}
      </DayBalanceBar>
      {canMap && mapOpen && !VIEW && (
        <DayMap
          trip={trip}
          day={day}
          onPin={(pin) => {
            const item = pin.items.find((i) => i.day === day.day) ?? pin.items[0]
            if (item) onOpen(item.id, item.day ?? day.day)
            else if (pin.stay) location.hash = nightHash(day)
          }}
        />
      )}
      {items.length > 0 ? (
        <Reorder items={left} canMove={canReorder} onOrder={(next) => onOrder([...done, ...next])} label={(i) => i.plan} render={(i, handle) => <ItemRow trip={trip} zone={trip.timeZone} key={i.id} item={i} showStatus handle={handle} scale={scale?.get(i.id)} onOpen={() => onOpen(i.id, day.day)} onTick={() => onTick(i)} />} header={<DoneFold trip={trip} items={done} zone={trip.timeZone} onOpen={(i) => onOpen(i.id, day.day)} onTick={onTick} />} footer={<NightRow trip={trip} day={day} stubs onOpen={() => { location.hash = nightHash(day) }} />} />
      ) : (
        <>
          <p className="px-1 font-medium text-muted">Nothing planned yet.</p>
          {(stay || day.nightAt === 'Transit') && <ul className="shadow-card mt-2 rounded-card bg-card"><NightRow trip={trip} day={day} stubs onOpen={() => { location.hash = nightHash(day) }} /></ul>}
        </>
      )}
      <OptionalList items={optional} onOpen={(i) => onOpen(i.id, day.day)} onPlanIn={onPlanIn} />
      <AddItem day={day} onAdd={onAdd} />
    </section>
  )
})

/** The trip's name, centred in a storybook face, with its dates and how long until it starts. */
const TripTitle = memo(function TripTitle({ trip, now }: { trip: TripData; now: number }) {
  const first = trip.days[0], last = trip.days[trip.days.length - 1]
  const until = first ? daysUntil(first.date, localDate(now, trip.timeZone)) : 0
  const today = todayView(trip, now).day
  const short = (iso: string) => { const p = dateParts(iso); return `${p.date} ${p.month}` }
  const span = first && last ? `${short(first.date)} to ${short(last.date)} ${last.date.slice(0, 4)}` : ''
  const when = until > 0 ? `${until} ${until === 1 ? 'day' : 'days'} to go` : today && first && localDate(now, trip.timeZone) <= last.date ? `Day ${today.day} of ${last.day}` : ''
  return (
    <div className="shrink-0 px-3 pb-1 text-center @min-[600px]:px-5">
      {/* On a phone the bar of buttons has the first row to itself; wide panes have room beside it. */}
      <div className="h-11 @min-[1000px]:hidden" />
      <h1 className="trip-title mx-auto max-w-[min(36rem,calc(100cqw-2*var(--bar-w,16rem)))] truncate text-[27px] leading-[44px] @max-[999px]:max-w-full @max-[999px]:leading-tight">{trip.name}</h1>
      {(span || when) && <p className="text-[13px] font-semibold text-muted">{span}{span && when && ' · '}{when && <span className="text-ink">{when}</span>}</p>}
    </div>
  )
})

export function Trip({ trip, now, onTick, onEdit, onAdd, onSwap, onOrder, onPlanIn, onWear, places, onDoc, onBookFlow, visible, jump = null, onJumped }: {
  onOrder: (items: Item[]) => void
  places: PlaceActions
  onDoc?: DocActions['onDoc']
  onBookFlow?: DocActions['onBookFlow']
  trip: TripData
  now: number
  onTick: (item: Item) => void
  onEdit: Edit
  onAdd: Add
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
  const [keyOpen, setKeyOpen] = useState(false)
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
    onAdd: ((d, plan, optional) => latest.current.onAdd(d, plan, optional)) as Add,
    onOrder: (items: Item[]) => latest.current.onOrder(items),
    onPlanIn: (item: Item) => latest.current.onPlanIn(item),
    onWear: (d: number) => latest.current.onWear(d),
  }), [])
  // The date bar's labels only change with the days.
  const dateBar = useMemo(() => trip.days.map((d) => ({ d, parts: dateParts(d.date), label: `Day ${d.day}, ${dayLabel(d.date)}${d.title ? `: ${d.title}` : ''}` })), [trip.days])
  // The sheet follows the plan by ID, so it stays open if the plan moves on or off the timeline.
  const opened = open ? trip.items.find((i) => i.id === open.id) : undefined
  const pager = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)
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
    el.scrollLeft = pageWidth(el) * index
    const frame = requestAnimationFrame(() => {
      el.scrollLeft = pageWidth(el) * index
      placed.current = true
    })
    return () => cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  useEffect(() => {
    strip.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
  }, [index, visible])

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
      <TripTitle trip={trip} now={now} />
      {/* A date bar indexes every day; the days in view are shaded, the first one ringed. The key to
          the circles and colours sits behind the i at its end (Parth, 16 Dec 2026: not up top). */}
      <div className="shrink-0 px-3 pb-2 @min-[600px]:px-5">
        <div className="flex items-center">
          <div ref={strip} className="pager flex min-w-0 gap-1 overflow-x-auto pt-1.5 pb-0.5">
            {dateBar.map(({ d, parts, label }, i) => {
              const inView = i >= index && i < index + cols
              return (
                <button
                  key={d.id}
                  onClick={() => go(i)}
                  aria-current={i === index ? 'true' : undefined}
                  aria-label={label}
                  className={`press grid h-11 min-w-11 shrink-0 content-center justify-items-center rounded-card px-1 text-[12px] leading-tight font-bold ${inView ? 'bg-sun/25 text-ink' : 'bg-card text-muted'}`}
                  style={{ boxShadow: i === index ? 'inset 0 0 0 var(--ring-w) var(--teal)' : undefined }}
                >
                  <span>{parts.weekday.slice(0, 2).toUpperCase()}</span>
                  <span className="font-display text-[15px] leading-none font-semibold text-ink">{parts.date}</span>
                </button>
              )
            })}
          </div>
          <button onClick={() => setKeyOpen(!keyOpen)} aria-expanded={keyOpen} aria-label="What the circles and colours mean" className="press ml-0.5 flex size-11 shrink-0 items-center justify-center text-muted"><Icon name="info" size={16} /></button>
        </div>
        {keyOpen && <div role="note" className="enter mt-1 flex flex-col gap-1.5 rounded-xl bg-card px-2 py-2 text-[13px]"><TimelineKey />{style === 'expanded' && <span className="px-1 font-semibold text-muted"><MixKey /></span>}</div>}
      </div>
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
        <ItemSheet trip={trip} items={opened ? sheetItems(trip, opened) : []} startId={open.id} onClose={() => setOpen(null)} onTick={onTick} onEdit={onEdit} onSwap={onSwap} places={places} onDoc={onDoc} onBookFlow={onBookFlow} />
      )}
    </main>
  )
}
