import { dayPhoto } from '../../shared/dayPhoto'
import { VIEW } from '../lib/view'
import { useState } from 'react'
import { computeBudget } from '../../shared/budget'
import { directionsUrl } from '../../shared/map'
import { clock, countdown, dayItems, dayLabel, daysUntil, itemEnd, localDate, todayView, whenLabel, optionalItems, sheetItems } from '../../shared/time'
import type { Booking, ChecklistItem, Item, Trip } from '../../shared/trip'
import { OptionalList } from '../components/OptionalList'
import { Icon } from '../components/Icon'
import { ItemRow, Tick } from '../components/ItemRow'
import { ItemSheet, type Edit, type PlaceActions } from '../components/ItemSheet'
import { Hero, Screen } from '../components/Screen'
import { SwipeCard } from '../components/SwipeCard'
import { moneyLine } from '../../shared/money'
import { bookingQueue, deadlineTag } from '../../shared/booking'
import { money } from '../../shared/money'
import { BookingTag } from '../components/BookingTag'
import { docsFor } from '../../shared/documents'
import { mainReading, rough } from '../../shared/weather'
import { PACKING } from '../../shared/packing'
import type { Day, TripDocument } from '../../shared/trip'
import { useTripWeather } from '../lib/weather'
import { DocLinks } from '../components/Documents'
import { DayWeather, WeatherChip, WeatherLoading, WeatherPanel } from '../components/Weather'

export interface TodayActions {
  onTick: (item: Item) => void
  /** Moves an optional plan onto its day's timeline. */
  onPlanIn: (item: Item) => void
  onEdit: Edit
  onSwap: (item: Item) => void
  onBooked: (b: Booking) => void
  onChecklist: (c: ChecklistItem) => void
  places?: PlaceActions
  /** Opens Book next, at a booking or at the top of the queue. */
  onBookFlow?: (bookingId?: string) => void
  onDoc?: (d: TripDocument) => void
}

/** The confirmation code on a booked plan, or empty when there isn't one. */
const confirmation = (trip: Trip, i: Item) => trip.bookings.find((b) => b.booked && (b.id === i.bookingId || b.itemIds.includes(i.id)))?.confirmation ?? ''

function Ticket({ trip, label, item, note, onOpen, now }: { trip: Trip; label: string; item: Item; note: string; onOpen: () => void; now?: boolean }) {
  const [copied, setCopied] = useState(false)
  const code = confirmation(trip, item)
  return (
    <div className={`ticket rounded-card ${now ? 'bg-hot text-white' : 'bg-card'}`}>
      <button onClick={onOpen} className="press w-full px-4 pt-3 pb-2 text-left">
        <span className="flex justify-between text-sm font-bold">
          <span>{label}</span>
          <span>{note}</span>
        </span>
        <span className="mt-1 block text-[22px] leading-[1.12] font-extrabold tracking-tight">{item.plan}</span>
        <span className={`mt-0.5 block text-[15px] font-medium ${now ? '' : 'text-muted'}`}>
          {whenLabel(item, trip.timeZone)}
          {item.where ? `, ${item.where}` : ''}
        </span>
      </button>
      {code && (
        <button
          onClick={() => { void navigator.clipboard?.writeText(code).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
          aria-label={`Copy confirmation ${code}`}
          className="press flex min-h-11 w-full items-center gap-1.5 px-4 text-left text-sm font-bold"
        >
          <span className="font-mono">{code}</span>
          <Icon name={copied ? 'check' : 'copy'} size={16} />
          <span className={now ? '' : 'text-teal'}>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      )}
      <div className="flex gap-5 px-4 pb-1.5 text-sm font-bold">
        <a href={directionsUrl(trip, item)} target="_blank" rel="noreferrer" className={`press flex min-h-11 items-center gap-1.5 ${now ? '' : 'text-teal'}`}>
          <Icon name="directions" size={18} /> Directions
        </a>
        {item.link && (
          <a href={item.link} target="_blank" rel="noreferrer" className={`press flex min-h-11 items-center gap-1.5 ${now ? '' : 'text-teal'}`}>
            <Icon name="link" size={18} /> Booking
          </a>
        )}
      </div>
    </div>
  )
}


/** What needs doing before the trip. The same lists show on the map sheet and in Today. */
export function ToDo({ trip, now, actions }: { trip: Trip; now: number; actions: Pick<TodayActions, 'onBooked' | 'onChecklist' | 'onBookFlow'> }) {
  const today = localDate(now, trip.timeZone)
  const next = bookingQueue(trip).slice(0, 6)
  const prep = trip.checklist.filter((c) => !c.done && c.category !== PACKING).slice(0, 4)
  return (
    <>
        <section>
          <h2 className="font-hand mb-1 flex items-center justify-between px-1 text-[24px] leading-none text-teal">Book next<a href="#Lists/Bookings" className="press -my-3 flex min-h-11 items-center">See all</a></h2>
          {next.length > 0 && actions.onBookFlow && (
            <button data-edit onClick={() => actions.onBookFlow!()} className="press shadow-card mb-2 flex min-h-12 w-full items-center justify-between gap-3 rounded-card bg-hot px-4 text-left font-bold text-white">
              <span>Book next, one at a time</span>
              <Icon name="arrow" size={22} />
            </button>
          )}
          {next.length === 0 && <p className="rounded-card bg-card px-4 py-3 font-semibold">Everything's booked.</p>}
          {next.length > 0 && <ul className="shadow-card rounded-card bg-card">
            {next.map((b) => {
              const body = (
                <>
                  <span className="block text-base leading-snug font-semibold">{b.what}</span>
                  <span className="mt-0.5 flex items-center gap-2 text-[13px] font-semibold text-muted">
                    <BookingTag tag={deadlineTag(b, today, now)} />
                    {b.costTotal ? money(trip, b.costTotal, b.currency).main : null}
                  </span>
                </>
              )
              return (
                <li key={b.id} className="flex items-stretch border-b-2 border-dashed border-line last:border-b-0">
                  <Tick done={b.booked} label={b.what} onTick={() => actions.onBooked(b)} />
                  {actions.onBookFlow ? (
                    <button data-edit onClick={() => actions.onBookFlow!(b.id)} className="press min-h-14 min-w-0 flex-1 py-2.5 pr-3 text-left">{body}</button>
                  ) : (
                    <a href={b.link || undefined} target="_blank" rel="noreferrer" className="press min-h-14 min-w-0 flex-1 py-2.5 pr-3">{body}</a>
                  )}
                </li>
              )
            })}
          </ul>}
        </section>

        {prep.length > 0 && (
          <section>
            <h2 className="font-hand mb-1 flex items-center justify-between px-1 text-[24px] leading-none text-teal">Get ready<a href="#Lists/Checklist" className="press -my-3 flex min-h-11 items-center">See all</a></h2>
            <ul className="shadow-card rounded-card bg-card">
              {prep.map((c) => (
                <li key={c.id} className="flex items-stretch border-b-2 border-dashed border-line last:border-b-0">
                  <Tick done={c.done} label={c.task} onTick={() => actions.onChecklist(c)} />
                  <div className="min-h-12 min-w-0 flex-1 py-2.5 pr-3">
                    <p className="text-[13px] font-semibold text-muted">{c.category}</p>
                    <p className="text-base leading-snug font-semibold">{c.task}</p>
                  </div>
                  {c.link && <a href={c.link} target="_blank" rel="noreferrer" aria-label={`Open the link for ${c.task}`} className="press flex w-11 shrink-0 items-center justify-center text-teal"><Icon name="link" size={18} /></a>}
                </li>
              ))}
            </ul>
          </section>
        )}
    </>
  )
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

/** Booked, or covered by a booking someone ticked. */
const isBooked = (trip: Trip, i: Item) => i.status === 'Booked' || trip.bookings.some((b) => b.booked && (b.id === i.bookingId || b.itemIds.includes(i.id)))

/** Rough weather on a day with outdoor plans, with each plan's Plan B. */
export function WeatherWarning({ trip, day }: { trip: Trip; day: Day }) {
  const { weather } = useTripWeather()
  const worst = (weather?.days[day.date] ?? []).map((r) => ({ r, why: rough(r) })).find((x) => x.why)
  const outdoor = dayItems(trip, day.day).filter((i) => i.status !== 'Skip' && (i.energy === 'Hard' || i.kind === 'Hike' || i.planB))
  if (!worst || !outdoor.length) return null
  return (
    <div className="rounded-xl border-2 border-sun bg-sun/15 px-3 py-2 text-sm leading-snug">
      <p className="font-bold">{worst.why} in {worst.r.name}</p>
      {outdoor.map((i) => <p key={i.id}>{i.plan}{i.planB ? <>: Plan B is <span className="font-semibold">{i.planB}</span></> : ', check it\'s still on'}</p>)}
    </div>
  )
}

/** Today at a glance: weather, what's planned and booked, and where you sleep. */
export function TodayCard({ trip, day, docs = [], onDoc }: { trip: Trip; day: Day; docs?: TripDocument[]; onDoc?: (d: TripDocument) => void }) {
  const { weather, loading, unit } = useTripWeather()
  const items = dayItems(trip, day.day).filter((i) => i.status !== 'Skip' && i.kind !== 'Alternative')
  const booked = items.filter((i) => isBooked(trip, i)).length
  const stay = trip.stays.find((s) => s.id === day.nightAt)
  const stayBooking = stay && trip.bookings.find((b) => b.id === stay.bookingId)
  const readings = weather?.days[day.date] ?? []
  return (
    <section aria-label="Today" className="shadow-card grid gap-2.5 rounded-card bg-card px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-extrabold">Today</h2>
        <p className="text-sm font-semibold text-muted">{plural(items.length, 'plan')}{booked ? `, ${booked} booked` : ''}{items.some((i) => i.energy === 'Hard') ? ', a big day' : ''}</p>
      </div>
      {readings.length ? <WeatherPanel readings={readings} unit={unit} typicalYears={weather!.typicalYears} /> : loading ? <WeatherLoading /> : day.weather ? <p className="text-sm font-semibold text-muted">{day.weather}</p> : null}
      <WeatherWarning trip={trip} day={day} />
      {stay && (
        <div className="flex items-start gap-3 border-t-2 border-dashed border-line pt-2.5">
          <span className="mt-0.5 text-teal"><Icon name="moon" size={22} /></span>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-muted">{stay.checkIn === day.date ? 'Check in tonight' : 'Tonight'}</p>
            <p className="leading-tight font-extrabold">{stay.place}</p>
            {stay.address && <p className="text-sm font-medium text-muted">{stay.address}</p>}
            {stayBooking?.confirmation && <p className="mt-0.5 font-mono text-sm font-bold select-text">{stayBooking.confirmation}</p>}
          </div>
        </div>
      )}
      {docs.length > 0 && onDoc && <DocLinks docs={docs} onOpen={onDoc} />}
    </section>
  )
}

/** Tomorrow, so the evening before you know when to set the alarm and what to pack. */
export function TomorrowCard({ trip, day, onOpen }: { trip: Trip; day: Day; onOpen: (i: Item) => void }) {
  const { weather, unit } = useTripWeather()
  const items = dayItems(trip, day.day).filter((i) => i.status !== 'Skip' && i.kind !== 'Alternative')
  const first = items.find((i) => i.start)
  const reading = mainReading(weather, day.date)
  const prev = trip.days.find((d) => d.day === day.day - 1)
  const moving = prev && day.nightAt && prev.nightAt !== day.nightAt ? trip.stays.find((s) => s.id === day.nightAt) : null
  const leaving = moving && prev ? trip.stays.find((s) => s.id === prev.nightAt) : null
  return (
    <section aria-label="Tomorrow" className="shadow-card grid gap-2 rounded-card bg-card px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-lg font-extrabold">Tomorrow<span className="font-semibold text-muted">, Day {day.day}{day.title ? `: ${day.title}` : ''}</span></h2>
        {reading && <WeatherChip reading={reading} unit={unit} />}
      </div>
      {first && first.start < '08:00' && <p className="text-sm font-bold text-hot">Early start: {clock(first.start)}</p>}
      <WeatherWarning trip={trip} day={day} />
      {items.length ? (
        <ul className="-mx-2 grid">
          {items.map((i) => (
            <li key={i.id}>
              <button onClick={() => onOpen(i)} className="press flex min-h-11 w-full items-baseline gap-3 rounded-xl px-2 py-2 text-left">
                <span className="w-[4.5rem] shrink-0 text-[13px] font-bold text-muted">{i.start ? clock(i.start) : i.slot}</span>
                <span className="min-w-0 flex-1 leading-snug font-semibold">{i.plan}{confirmation(trip, i) && <span className="ml-1.5 font-mono text-[13px] text-teal">{confirmation(trip, i)}</span>}</span>
                {i.status === 'To book' && !isBooked(trip, i) && <span className="shrink-0 text-[12px] font-bold text-hot">To book</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="font-medium text-muted">Nothing planned yet.</p>}
      {optionalItems(trip, day.day).length > 0 && (
        <button onClick={() => onOpen(optionalItems(trip, day.day)[0])} className="press -mx-2 flex min-h-11 items-center gap-2 rounded-xl px-2 text-left text-sm font-semibold text-muted">
          <span className="size-3 shrink-0 rounded-full border-2 border-dashed border-muted" />
          <span className="min-w-0 truncate">Optional: {optionalItems(trip, day.day).map((i) => i.plan).join(', ')}</span>
        </button>
      )}
      {moving && <p className="border-t-2 border-dashed border-line pt-2.5 text-sm font-semibold">{leaving ? `Check out of ${leaving.place}. ` : ''}Tomorrow night: {moving.place}</p>}
    </section>
  )
}

function BeforeTrip({ trip, now, actions }: { trip: Trip; now: number; actions: TodayActions }) {
  const days = daysUntil(trip.startDate, localDate(now, trip.timeZone))
  const booked = trip.bookings.filter((b) => b.booked).length
  const total = trip.bookings.length
  const budget = computeBudget(trip)
  const cover = trip.coverPhoto || trip.days.map((d) => dayPhoto(trip, d).photo).find(Boolean)
  const credit = trip.days.map((d) => dayPhoto(trip, d)).find((p) => p.photo === cover)?.credit

  return (
    <Screen
      title={trip.name}
      hero={
        <Hero photo={cover} credit={credit}>
          <p className="text-sm font-semibold">
            {dayLabel(trip.startDate)} to {dayLabel(trip.endDate)}
          </p>
          <h1 className="text-[60px] leading-[.95] font-extrabold tracking-tight">
            {days} <span className="text-[36px]">days</span>
          </h1>
          <p className="font-display mt-0.5 text-[24px] leading-tight font-semibold">until {trip.name}</p>
        </Hero>
      }
    >
      <div className="enter mx-auto grid max-w-5xl items-start gap-3 px-3 pt-3 sm:px-4 md:px-5 md:pb-6 lg:grid-cols-2">
        <section className="ticket rounded-card bg-card px-4 py-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-extrabold">
              {booked} of {total} booked
            </h2>
            <p className="text-sm font-semibold text-muted">
              {moneyLine(trip, budget.committed).main} of {moneyLine(trip, budget.total).main}
            </p>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-line">
            <div className="h-full rounded-full bg-gradient-to-r from-teal to-sun transition-[width] duration-500" style={{ width: `${total ? Math.max((booked / total) * 100, 2) : 0}%` }} />
          </div>
        </section>

        <ToDo trip={trip} now={now} actions={actions} />
      </div>
    </Screen>
  )
}


export function Today({ trip, now, actions }: { trip: Trip; now: number; actions: TodayActions }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const view = todayView(trip, now)

  if (view.phase === 'before') return <BeforeTrip trip={trip} now={now} actions={actions} />

  if (view.phase === 'after' || !view.day) {
    return (
      <Screen title={trip.name} hero={<Hero photo={trip.coverPhoto}><h1 className="text-4xl font-extrabold">{trip.name}</h1><p className="font-hand text-3xl">what a trip</p></Hero>}>
        <p className="px-4 pt-4 font-medium text-muted">Trip finished.</p>
      </Screen>
    )
  }

  const day = view.day
  const tomorrow = trip.days.find((d) => d.day === day.day + 1)
  const minsLeft = view.now ? (itemEnd(trip, view.now) ?? now) - now : 0

  return (
    <Screen
      title={`Day ${day.day}: ${day.title}`}
      hero={
        <Hero photo={dayPhoto(trip, day).photo} credit={dayPhoto(trip, day).credit}>
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            {dayLabel(day.date)}
            <DayWeather date={day.date} note={day.weather} />
          </p>
          <p className="font-display text-[60px] leading-[.95] font-extrabold tracking-tight">Day {day.day}</p>
          <h1 className="mt-0.5 text-[26px] leading-tight font-semibold">{day.title}</h1>
        </Hero>
      }
    >
      <div className="enter mx-auto grid max-w-5xl items-start gap-3 px-3 pt-3 sm:px-4 md:px-5 md:pb-6 lg:grid-cols-2">
        <TodayCard trip={trip} day={day} docs={docsFor(trip, ...dayItems(trip, day.day).flatMap((i) => [i.id, i.bookingId]).filter(Boolean), ...trip.stays.filter((s) => s.id === day.nightAt).map((s) => s.bookingId))} onDoc={actions.onDoc} />
        {view.now && (
          <SwipeCard key={view.now.id} can={(d) => !VIEW && d === 'right'} rightLabel="Done" onSwipe={() => actions.onTick(view.now!)}>
            <Ticket trip={trip} now label="Now" item={view.now} note={countdown(minsLeft).replace('in ', '') + ' left'} onOpen={() => setOpenId(view.now!.id)} />
          </SwipeCard>
        )}
        {view.next && (
          <SwipeCard key={view.next.id} can={(d) => !VIEW && d === 'right'} rightLabel="Done" onSwipe={() => actions.onTick(view.next!)}>
            <Ticket trip={trip} now={!view.now} label="Next" item={view.next} note={view.nextAt ? countdown(view.nextAt - now) : ''} onOpen={() => setOpenId(view.next!.id)} />
          </SwipeCard>
        )}

        {view.rest.length > 0 && (
          <section>
            <h2 className="font-hand mb-1 px-1 text-[24px] leading-none text-teal">Later today</h2>
            <ul className="shadow-card rounded-card bg-card">
              {view.rest.map((i) => (
                <ItemRow trip={trip} zone={trip.timeZone} key={i.id} item={i} onOpen={() => setOpenId(i.id)} onTick={() => actions.onTick(i)} />
              ))}
            </ul>
          </section>
        )}

        <OptionalList items={optionalItems(trip, day.day)} onOpen={(i) => setOpenId(i.id)} onPlanIn={actions.onPlanIn} />
        {tomorrow && <TomorrowCard trip={trip} day={tomorrow} onOpen={(i) => setOpenId(i.id)} />}
      </div>
      {openId && (
        <ItemSheet trip={trip} items={(() => { const it = trip.items.find((i) => i.id === openId); return it ? sheetItems(trip, it) : [] })()} startId={openId} completes onClose={() => setOpenId(null)} onTick={actions.onTick} onEdit={actions.onEdit} onSwap={actions.onSwap} places={actions.places} onDoc={actions.onDoc} onBookFlow={actions.onBookFlow} />
      )}
    </Screen>
  )
}
