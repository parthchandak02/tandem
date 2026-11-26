// Photo day strip on top, one page per day below. Swipe between days; the strip follows.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { dateParts, dayItems, dayLabel, optionalItems, sheetItems, todayView } from '../../shared/time'
import type { Day, Item, Trip as TripData } from '../../shared/trip'
import { DoneFold, ItemRow, NightRow, TimelineKey, nightHash } from '../components/ItemRow'
import { ItemSheet, type Edit, type PlaceActions } from '../components/ItemSheet'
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
import { dayPhoto } from '../../shared/dayPhoto'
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

function DayPage({ trip, day, style, active, pulse, onOpen, onTick, onAdd, onOrder, onPlanIn, onWear }: {
  /** The day you're on: its card lifts and its photo slowly zooms. */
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
  const items = dayItems(trip, day.day)
  const done = items.filter((i) => i.done)
  const left = items.filter((i) => !i.done)
  const stay = trip.stays.find((s) => s.id === day.nightAt)
  const scale = useMemo(() => (style === 'expanded' ? scaleDay(trip, left) : null), [style, trip, left])
  const canMap = useMemo(() => hasDayMap(trip, day.day), [trip, day.day])
  const photo = useMemo(() => dayPhoto(trip, day), [trip, day])
  const [mapOpen, setMapOpen] = useState(() => openDayMaps().includes(day.id))
  const toggleMap = (open: boolean) => {
    setMapOpen(open)
    setDayMapOpen(day.id, open)
  }
  return (
    <section className="scroller h-full w-full shrink-0 snap-center snap-always px-3 pb-28 @min-[600px]:w-1/2 @min-[600px]:snap-start @min-[600px]:px-2.5 @min-[960px]:w-1/3 @min-[1380px]:w-1/4 md:pb-6" aria-label={`Day ${day.day}`}>
      {/* Date block beside the title (Parth picked H2, 25 Nov 2026); weather sits in the corner. */}
      <div data-day-card data-active={active || undefined} className="day-card relative mb-2 flex min-h-28 flex-col justify-end overflow-hidden rounded-card bg-gradient-to-br from-photo-a to-photo-b text-white">
        {photo.photo && <img src={photo.photo} alt="" loading="lazy" className="day-photo absolute inset-0 size-full object-cover" />}
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 to-black/5" />
        <div className="absolute top-2.5 right-2.5 text-[13px] font-semibold"><DayWeather date={day.date} note={day.weather} /></div>
        <div className="relative flex items-end gap-3 px-3.5 pt-11 pb-2.5">
          <p className="grid shrink-0 justify-items-center border-r-[1.5px] border-white/35 pr-3" aria-label={dayLabel(day.date)}>
            <span className="font-display text-[34px] leading-none font-semibold">{dateParts(day.date).date}</span>
            <span className="mt-1 text-[12px] leading-none font-bold tracking-wide">{dateParts(day.date).weekday.toUpperCase()} {dateParts(day.date).month.toUpperCase()}</span>
          </p>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold opacity-85">Day {day.day}</p>
            <h1 className="line-clamp-3 text-[21px] leading-tight font-semibold">{day.title}</h1>
          </div>
        </div>
        {pulse > 0 && <span key={pulse} className="day-pulse" aria-hidden />}
      </div>
      <DayBalanceBar b={dayBalance(trip, day)}>
        {canMap && (
          <button onClick={() => toggleMap(!mapOpen)} aria-pressed={mapOpen} aria-expanded={mapOpen} aria-label={`Map of Day ${day.day}`} className="press -my-2 flex min-h-11 shrink-0 items-center">
            <span className={`flex h-6 items-center rounded-full border-2 px-1.5 ${mapOpen ? 'border-teal bg-teal text-on-teal' : 'border-quiet text-quiet'}`}><Icon name="map" size={13} /></span>
          </button>
        )}
        <WearChip trip={trip} day={day} onOpen={onWear} />
      </DayBalanceBar>
      {canMap && mapOpen && (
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

export function Trip({ trip, now, onTick, onEdit, onAdd, onSwap, onOrder, onPlanIn, onWear, places, visible, jump = null, onJumped }: {
  onOrder: (items: Item[]) => void
  places: PlaceActions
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
      <p className="h-11 shrink-0 truncate pr-[calc(var(--bar-w,16rem)+var(--gutter)+8px)] pl-3 text-[15px] @min-[600px]:pl-5 leading-[44px] font-bold">{trip.name}</p>
      <div ref={strip} className="pager flex shrink-0 gap-2 overflow-x-auto px-3 pt-1.5 pb-2 @min-[600px]:px-5">
        {trip.days.map((d, i) => {
          const b = balance[i]
          const hrs = ENUMS.mix.filter((m) => b.minutes[m]).map((m) => `${hours(b.minutes[m])} ${m.toLowerCase()}`).join(', ')
          return (
            <div key={d.id} className="flex shrink-0 flex-col items-center gap-1">
              <button
                onClick={() => go(i)}
                aria-current={i === index ? 'true' : undefined}
                aria-label={`Day ${d.day}, ${dayLabel(d.date)}${hrs ? `: ${hrs}` : ''}`}
                className="press relative grid h-[72px] w-[70px] shrink-0 grid-rows-[20px_1fr] overflow-hidden rounded-card bg-teal text-white"
                style={{ outline: i === index ? 'var(--ring-w) solid var(--teal)' : 'none', outlineOffset: 2 }}
              >
                {/* Calendar tile (Parth picked S2 with "8 · FRI" on the band, 25 Nov 2026). Same corners as the day cards. */}
                {dayPhoto(trip, d).photo && <img src={dayPhoto(trip, d).photo} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />}
                <span className="absolute inset-0 bg-black/45" />
                <span className="relative block bg-sun text-[12px] leading-5 font-extrabold whitespace-nowrap text-[#1f1913]">{[d.day, dateParts(d.date).weekday.toUpperCase()].filter((x) => x !== '').join(' · ')}</span>
                <span className="relative grid content-center justify-items-center">
                  <span className="font-display text-[22px] leading-none font-semibold">{dateParts(d.date).date}</span>
                  <span className="mt-0.5 text-[12px] leading-none font-bold">{dateParts(d.date).month}</span>
                </span>
              </button>
            </div>
          )
        })}
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 pb-2 @min-[600px]:px-5">
        <TimelineKey />
        {style === 'expanded' && <p className="text-[13px] font-semibold text-muted"><MixKey /></p>}
      </div>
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
          <DayPage key={d.id} trip={trip} day={d} style={style} active={i === index} pulse={pulse.i === i ? pulse.n : 0} onOpen={(id, day) => setOpen({ id, day })} onTick={onTick} onAdd={onAdd} onOrder={onOrder} onPlanIn={onPlanIn} onWear={onWear} />
        ))}
      </div>
      <NightThreads pager={pager} version={`${style}-${trip.days.map((d) => d.nightAt).join()}`} />
      </div>
      {open && (
        <ItemSheet trip={trip} items={opened ? sheetItems(trip, opened) : []} startId={open.id} onClose={() => setOpen(null)} onTick={onTick} onEdit={onEdit} onSwap={onSwap} places={places} />
      )}
    </main>
  )
}
