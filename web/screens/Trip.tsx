// Photo day strip on top, one page per day below. Swipe between days; the strip follows.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { dayItems, dayLabel, optionalItems, sheetItems, todayView } from '../../shared/time'
import type { Day, Item, Trip as TripData } from '../../shared/trip'
import { DoneFold, ItemRow, NightRow, TimelineKey } from '../components/ItemRow'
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

function DayPage({ trip, day, style, onOpen, onTick, onAdd, onOrder, onPlanIn, onWear }: {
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
  const [mapOpen, setMapOpen] = useState(() => openDayMaps().includes(day.id))
  const toggleMap = (open: boolean) => {
    setMapOpen(open)
    setDayMapOpen(day.id, open)
  }
  return (
    <section className="scroller h-full w-full shrink-0 snap-center snap-always px-3 pb-28 @min-[600px]:w-1/2 @min-[600px]:snap-start @min-[600px]:px-2.5 @min-[960px]:w-1/3 @min-[1380px]:w-1/4 md:pb-6" aria-label={`Day ${day.day}`}>
      <div className="relative mb-2 flex h-28 flex-col justify-end overflow-hidden rounded-card bg-gradient-to-br from-photo-a to-photo-b text-white">
        {day.photo && <img src={day.photo} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />}
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 to-black/5" />
        <div className="relative px-3.5 pb-2.5">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] font-semibold">
            Day {day.day}, {dayLabel(day.date)}
            <DayWeather date={day.date} note={day.weather} />
          </p>
          <h1 className="text-[22px] leading-tight font-semibold">{day.title}</h1>
        </div>
      </div>
      <DayBalanceBar b={dayBalance(trip, day)}>
        {canMap && (
          <button onClick={() => toggleMap(!mapOpen)} aria-pressed={mapOpen} aria-expanded={mapOpen} aria-label={`Map of Day ${day.day}`} className="press -my-2 flex min-h-11 shrink-0 items-center">
            <span className={`flex h-6 items-center gap-1 rounded-full border-2 px-1.5 text-[12px] font-bold ${mapOpen ? 'border-teal bg-teal text-on-teal' : 'border-quiet text-quiet'}`}><Icon name="map" size={13} />Map</span>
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
            else if (pin.stay) location.hash = 'Lists/Stays'
          }}
        />
      )}
      {items.length > 0 ? (
        <Reorder items={left} onOrder={(next) => onOrder([...done, ...next])} label={(i) => i.plan} render={(i, handle) => <ItemRow trip={trip} zone={trip.timeZone} key={i.id} item={i} showStatus handle={handle} scale={scale?.get(i.id)} onOpen={() => onOpen(i.id, day.day)} onTick={() => onTick(i)} />} header={<DoneFold trip={trip} items={done} zone={trip.timeZone} onOpen={(i) => onOpen(i.id, day.day)} onTick={onTick} />} footer={<NightRow trip={trip} day={day} stubs onOpen={() => { location.hash = 'Lists/Stays' }} />} />
      ) : (
        <>
          <p className="px-1 font-medium text-muted">Nothing planned yet.</p>
          {(stay || day.nightAt === 'Transit') && <ul className="shadow-card mt-2 rounded-card bg-card"><NightRow trip={trip} day={day} stubs onOpen={() => { location.hash = 'Lists/Stays' }} /></ul>}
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
    const el = pager.current
    if (el) el.scrollTo({ left: pageWidth(el) * i, behavior: 'smooth' })
  }

  // Search turns straight to a day. It waits a frame so it lands after the tab's own placement.
  useEffect(() => {
    if (jump === null || !visible) return
    const i = trip.days.findIndex((d) => d.day === jump)
    if (i < 0) return onJumped?.()
    setIndex(i)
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
                className="press relative size-14 shrink-0 overflow-hidden rounded-2xl bg-teal text-white"
                style={{ outline: i === index ? '3px solid var(--teal)' : 'none', outlineOffset: 2 }}
              >
                {d.photo && <img src={d.photo} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />}
                <span className="absolute inset-0 bg-black/40" />
                <span className="relative block text-lg leading-5 font-extrabold">{d.day}</span>
                <span className="relative block text-[11px] leading-3 font-semibold">{dayLabel(d.date).split(' ').slice(1).join(' ')}</span>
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
        {trip.days.map((d) => (
          <DayPage key={d.id} trip={trip} day={d} style={style} onOpen={(id, day) => setOpen({ id, day })} onTick={onTick} onAdd={onAdd} onOrder={onOrder} onPlanIn={onPlanIn} onWear={onWear} />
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
