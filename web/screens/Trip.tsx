// Photo day strip on top, one page per day below. Swipe between days; the strip follows.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { dateParts, dayItems, dayLabel, optionalItems, sheetItems, todayView } from '../../shared/time'
import type { Day, Item, Trip as TripData } from '../../shared/trip'
import { DoneFold, ItemRow, NightRow, TimelineKey, nightHash } from '../components/ItemRow'
import { ItemSheet, type DocActions, type Edit, type PlaceActions } from '../components/ItemSheet'
import { DayWeather } from '../components/Weather'
import { Reorder } from '../components/Reorder'
import { OptionalList } from '../components/OptionalList'
import { NightThreads } from '../components/NightThreads'
import { WearChip } from '../components/Wear'
import { DayMap, hasDayMap } from '../components/DayMap'
import { Icon } from '../components/Icon'
import { DayBalanceBar, MixKey } from '../components/Balance'
import { cardStyle, onCardStyle, openDayMaps, setDayMapOpen, type CardStyle } from '../lib/prefs'
import { scaleDay } from '../../shared/scale'
import { dayArt } from '../../shared/dayArt'
import { DayPicture } from '../components/DayArt'
import { VIEW } from '../lib/view'
import { dayBalance, hours, tripBalance } from '../../shared/balance'
import { ENUMS } from '../../shared/format'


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

/** The tile's own band and date, the same on the strip, on a grown tile and on a column header. */
function TileDate({ day }: { day: Day }) {
  const parts = dateParts(day.date)
  return (
    <span className="relative grid w-[70px] shrink-0 grid-rows-[26px_1fr]">
      {/* A rounded pill, not a sharp band across the top (Parth, 26 Nov 2026). */}
      <span className="mx-auto mt-1.5 block h-5 rounded-full bg-sun px-2 text-center text-[12px] leading-5 font-extrabold whitespace-nowrap text-[#1f1913]">{[day.day, parts.weekday.toUpperCase()].filter((x) => x !== '').join(' · ')}</span>
      <span className="grid content-center justify-items-center">
        <span className="font-display text-[22px] leading-none font-semibold">{parts.date}</span>
        <span className="mt-0.5 text-[12px] leading-none font-bold">{parts.month}</span>
      </span>
    </span>
  )
}

/** What the circles mean, behind one button at the top (Parth, 16 Dec 2026: not under the dates).
 * The button itself shows the four circles, so it reads as a key before it is opened. */
function PlanKey({ expanded }: { expanded: boolean }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => { if (!(e.target as Element).closest?.('[data-plan-key]')) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    addEventListener('pointerdown', close)
    addEventListener('keydown', esc)
    return () => { removeEventListener('pointerdown', close); removeEventListener('keydown', esc) }
  }, [open])
  const dot = 'relative inline-block size-2.5 rounded-full border-[1.5px]'
  return (
    <div data-plan-key className="relative z-[3]">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Key" className={`press tap-44 flex h-(--bar-control) items-center gap-1 rounded-full px-2.5 ${open ? 'bg-card shadow-card' : ''}`}>
        <span className={`${dot} border-line`}><span className="absolute -right-[3px] -bottom-[3px] size-1.5 rounded-full bg-ok" /></span>
        <span className={`${dot} border-hot`}><span className="absolute -right-[3px] -bottom-[3px] size-1.5 rounded-full bg-hot" /></span>
        <span className={`${dot} border-dashed border-muted`} />
        <span className={`${dot} border-done bg-done`} />
      </button>
      {open && (
        <div role="note" className="enter shadow-card absolute top-full left-0 mt-1 grid w-max max-w-[80vw] gap-2 rounded-card bg-card p-3">
          <TimelineKey />
          {expanded && <span className="px-1 text-[13px] font-semibold text-muted"><MixKey /></span>}
        </div>
      )}
    </div>
  )
}

function DayPage({ trip, day, style, active, pulse, wide, onOpen, onTick, onAdd, onOrder, onPlanIn, onWear }: {
  /** The day you're on: its card lifts and its photo slowly zooms. */
  active: boolean
  /** Goes up each time you jump to this day, which plays the gold ring once. */
  pulse: number
  /** Two or more days side by side: each day's header is its grown tile (E2). On a phone the strip
   * tile grows instead and the day has no header of its own (E1). Parth, 26 Nov 2026. */
  wide: boolean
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
  const items = dayItems(trip, day.day)
  const done = items.filter((i) => i.done)
  const left = items.filter((i) => !i.done)
  const stay = trip.stays.find((s) => s.id === day.nightAt)
  const scale = useMemo(() => (style === 'expanded' ? scaleDay(trip, left) : null), [style, trip, left])
  const canMap = useMemo(() => hasDayMap(trip, day.day), [trip, day.day])
  const art = useMemo(() => dayArt(trip, day), [trip, day])
  const [mapOpen, setMapOpen] = useState(() => openDayMaps().includes(day.id))
  const toggleMap = (open: boolean) => {
    setMapOpen(open)
    setDayMapOpen(day.id, open)
  }
  return (
    <section className="scroller h-full w-full shrink-0 snap-center snap-always px-3 pb-28 @min-[600px]:w-1/2 @min-[600px]:snap-start @min-[600px]:px-2.5 @min-[960px]:w-1/3 @min-[1380px]:w-1/4 md:pb-6" aria-label={`Day ${day.day}`}>
      {wide ? (
        // The day's drawing on top, then its date and title on the card, so a glance says what the
        // day is about (Parth, 16 Dec 2026). Weather and the day pill sit on the drawing's corners.
        <div data-day-card data-active={active || undefined} className="day-card shadow-card relative mb-2 overflow-hidden rounded-card bg-card">
          <div className="relative h-[132px] overflow-hidden">
            <DayPicture art={art} className="day-photo absolute inset-0" />
            <span className="absolute top-2 left-2 h-5 rounded-full bg-sun px-2 text-[12px] leading-5 font-extrabold whitespace-nowrap text-[#1f1913]">{[day.day, dateParts(day.date).weekday.toUpperCase()].filter((x) => x !== '').join(' · ')}</span>
            <span className="absolute top-1.5 right-2 text-[12px] font-semibold text-white"><DayWeather date={day.date} note={day.weather} /></span>
          </div>
          <div className="flex min-h-[60px] items-center gap-3 px-3 py-2">
            <span className="grid w-9 shrink-0 justify-items-center">
              <span className="font-display text-[24px] leading-none font-semibold">{dateParts(day.date).date}</span>
              <span className="mt-0.5 text-[12px] leading-none font-bold text-muted">{dateParts(day.date).month}</span>
            </span>
            <h1 className="font-display line-clamp-2 min-w-0 flex-1 text-[19px] leading-tight font-semibold">{day.title}</h1>
          </div>
          {pulse > 0 && <span key={pulse} className="day-pulse" aria-hidden />}
        </div>
      ) : (
        <h1 className="sr-only">Day {day.day}, {dayLabel(day.date)}: {day.title}</h1>
      )}
      <DayBalanceBar b={dayBalance(trip, day)}>
        {canMap && !VIEW && (
          <button onClick={() => toggleMap(!mapOpen)} aria-pressed={mapOpen} aria-expanded={mapOpen} aria-label={`Map of Day ${day.day}`} className="press -my-2 flex min-h-11 shrink-0 items-center">
            <span className={`flex h-6 items-center rounded-full border-2 px-1.5 ${mapOpen ? 'border-teal bg-teal text-on-teal' : 'border-quiet text-quiet'}`}><Icon name="map" size={13} /></span>
          </button>
        )}
        {!VIEW && <WearChip trip={trip} day={day} onOpen={onWear} />}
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
        <Reorder items={left} onOrder={(next) => onOrder([...done, ...next])} label={(i) => i.plan} render={(i, handle) => <ItemRow trip={trip} zone={trip.timeZone} key={i.id} item={i} showStatus handle={handle} scale={scale?.get(i.id)} onOpen={() => onOpen(i.id, day.day)} onTick={() => onTick(i)} />} header={<DoneFold trip={trip} items={done} zone={trip.timeZone} onOpen={(i) => onOpen(i.id, day.day)} onTick={onTick} />} footer={<NightRow trip={trip} day={day} stubs onOpen={() => { location.hash = nightHash(day) }} />} />
      ) : (
        <>
          <p className="px-1 font-medium text-muted">Nothing planned yet.</p>
          {(stay || day.nightAt === 'Transit') && <ul className="shadow-card mt-2 rounded-card bg-card"><NightRow trip={trip} day={day} stubs onOpen={() => { location.hash = nightHash(day) }} /></ul>}
        </>
      )}
      <OptionalList items={optionalItems(trip, day.day)} onOpen={(i) => onOpen(i.id, day.day)} onPlanIn={onPlanIn} />
      <AddItem day={day} onAdd={onAdd} />
    </section>
  )
}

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
  const startIndex = Math.max(trip.days.findIndex((d) => d.day === todayView(trip, now).day?.day), 0)
  const [index, setIndex] = useState(startIndex)
  const [pulse, setPulse] = useState({ i: -1, n: 0 })
  const ring = (i: number) => setPulse((p) => ({ i, n: p.n + 1 }))
  const balance = useMemo(() => tripBalance(trip), [trip])
  const [style, setStyle] = useState<CardStyle>(cardStyle)
  // Changed from the profile, which sits on top, so it switches straight away with no animation.
  useEffect(() => onCardStyle(setStyle), [])
  const [open, setOpen] = useState<{ id: string; day: number } | null>(null)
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
  const wide = cols > 1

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
      {/* The trip's name, centred in a display face (Parth, 16 Dec 2026). On a phone it gets its own
          row under the top bar; wider, it sits in the bar's row. The key to the circles is one tap away. */}
      <header className="relative shrink-0">
        <div className="flex h-11 items-center pl-1.5 @min-[600px]:pl-3.5"><PlanKey expanded={style === 'expanded'} /></div>
        <p className="trip-title pointer-events-none truncate px-4 pb-1 text-center text-[24px] leading-[34px] @min-[600px]:absolute @min-[600px]:inset-x-0 @min-[600px]:top-0 @min-[600px]:mt-0 @min-[600px]:px-[calc(var(--bar-w,16rem)+var(--gutter)+8px)] @min-[600px]:pb-0 @min-[600px]:text-[26px] @min-[600px]:leading-[44px]">{trip.name}</p>
      </header>
      {wide ? (
        // E2: a date bar indexes every day; the days in view are shaded, the first one ringed.
        <div ref={strip} className="pager flex shrink-0 gap-1 overflow-x-auto px-3 pt-1.5 pb-2 @min-[600px]:px-5">
          {trip.days.map((d, i) => {
            const parts = dateParts(d.date)
            const inView = i >= index && i < index + cols
            return (
              <button
                key={d.id}
                onClick={() => go(i)}
                aria-current={i === index ? 'true' : undefined}
                aria-label={`Day ${d.day}, ${dayLabel(d.date)}`}
                className={`press grid h-11 min-w-11 shrink-0 content-center justify-items-center rounded-card px-1 text-[12px] leading-tight font-bold ${inView ? 'bg-sun/25 text-ink' : 'bg-card text-muted'}`}
                style={{ boxShadow: i === index ? 'inset 0 0 0 var(--ring-w) var(--teal)' : undefined }}
              >
                <span>{parts.weekday.slice(0, 2).toUpperCase()}</span>
                <span className="font-display text-[15px] leading-none font-semibold text-ink">{parts.date}</span>
              </button>
            )
          })}
        </div>
      ) : (
      <div ref={strip} className="pager flex shrink-0 gap-2 overflow-x-auto px-3 pt-1.5 pb-2">
        {trip.days.map((d, i) => {
          const b = balance[i]
          const hrs = ENUMS.mix.filter((m) => b.minutes[m]).map((m) => `${hours(b.minutes[m])} ${m.toLowerCase()}`).join(', ')
          const on = i === index
          const a = dayArt(trip, d)
          return (
            // E1: the day you're on grows in place to show its title and weather (Parth, 26 Nov 2026).
            <button
              key={d.id}
              onClick={() => go(i)}
              aria-current={on ? 'true' : undefined}
              aria-label={`Day ${d.day}, ${dayLabel(d.date)}${hrs ? `: ${hrs}` : ''}`}
              className={`press relative flex h-[84px] shrink-0 overflow-hidden rounded-card bg-teal text-white transition-[width] duration-[380ms] ease-[cubic-bezier(.2,.7,.2,1)] motion-reduce:transition-none ${on ? 'w-[min(260px,calc(100cqw-110px))]' : 'w-[70px]'}`}
              style={{ outline: on ? 'var(--ring-w) solid var(--teal)' : 'none', outlineOffset: 2 }}
            >
              <DayPicture art={a} align={on ? 'xMidYMid' : 'xMaxYMid'} className="absolute inset-0" />
              <span className={`absolute inset-0 ${on ? 'bg-gradient-to-r from-black/75 via-black/40 to-black/0' : 'bg-gradient-to-t from-black/60 to-black/10'}`} />
              <TileDate day={d} />
              {on && (
                <span className="tile-more relative flex min-w-0 flex-1 flex-col justify-end gap-1 py-2 pr-2.5 pl-1 text-left">
                  <span className="text-[12px] font-semibold"><DayWeather date={d.date} note={d.weather} /></span>
                  <span className="font-display line-clamp-2 text-[16px] leading-tight font-semibold">{d.title}</span>
                </span>
              )}
            </button>
          )
        })}
      </div>
      )}
      <div className="h-1.5 shrink-0" />
      <div className="relative flex min-h-0 flex-1">
      <div
        ref={pager}
        data-day-pager
        onScroll={(e) => {
          const el = e.currentTarget
          if (placed.current && el.clientWidth) setIndex(Math.round(el.scrollLeft / pageWidth(el)))
        }}
        className="pager relative flex min-h-0 min-w-0 flex-1 snap-x snap-mandatory overflow-x-auto @min-[600px]:scroll-px-2.5 @min-[600px]:px-2.5"
      >
        {trip.days.map((d, i) => (
          <DayPage key={d.id} trip={trip} day={d} style={style} wide={wide} active={i === index} pulse={pulse.i === i ? pulse.n : 0} onOpen={(id, day) => setOpen({ id, day })} onTick={onTick} onAdd={onAdd} onOrder={onOrder} onPlanIn={onPlanIn} onWear={onWear} />
        ))}
        <NightThreads pager={pager} version={`${style}-${trip.days.map((d) => d.nightAt).join()}`} />
      </div>
      </div>
      {open && (
        <ItemSheet trip={trip} items={opened ? sheetItems(trip, opened) : []} startId={open.id} onClose={() => setOpen(null)} onTick={onTick} onEdit={onEdit} onSwap={onSwap} places={places} onDoc={onDoc} onBookFlow={onBookFlow} />
      )}
    </main>
  )
}
