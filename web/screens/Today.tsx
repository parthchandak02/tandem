import { useState } from 'react'
import { computeBudget } from '../../shared/budget'
import { directionsUrl } from '../../shared/map'
import { countdown, dayItems, dayLabel, daysUntil, itemEnd, localDate, todayView, whenLabel } from '../../shared/time'
import type { Booking, ChecklistItem, Item, Trip } from '../../shared/trip'
import { Icon } from '../components/Icon'
import { ItemRow, Tick } from '../components/ItemRow'
import { ItemSheet, type Edit, type PlaceActions } from '../components/ItemSheet'
import { Hero, Screen } from '../components/Screen'
import { SwipeCard } from '../components/SwipeCard'
import { Amount } from '../components/Amount'
import { moneyLine } from '../../shared/money'

export interface TodayActions {
  onTick: (item: Item) => void
  onEdit: Edit
  onSwap: (item: Item) => void
  onBooked: (b: Booking) => void
  onChecklist: (c: ChecklistItem) => void
  places?: PlaceActions
}

function Ticket({ trip, label, item, note, onOpen, now }: { trip: Trip; label: string; item: Item; note: string; onOpen: () => void; now?: boolean }) {
  return (
    <div className={`ticket rounded-card ${now ? 'bg-hot text-white' : 'bg-card'}`}>
      <button onClick={onOpen} className="press w-full px-5 pt-4 pb-3 text-left">
        <span className="flex justify-between text-sm font-bold">
          <span>{label}</span>
          <span>{note}</span>
        </span>
        <span className="mt-1.5 block text-2xl leading-[1.12] font-extrabold tracking-tight">{item.plan}</span>
        <span className={`mt-1 block text-[15px] font-medium ${now ? '' : 'text-muted'}`}>
          {whenLabel(item, trip.timeZone)}
          {item.where ? `, ${item.where}` : ''}
        </span>
      </button>
      <div className="flex gap-5 px-5 pb-4 text-sm font-bold">
        <a href={directionsUrl(trip, item)} target="_blank" rel="noreferrer" className={`press flex min-h-9 items-center gap-1.5 ${now ? '' : 'text-teal'}`}>
          <Icon name="directions" size={18} /> Directions
        </a>
        {item.link && (
          <a href={item.link} target="_blank" rel="noreferrer" className={`press flex min-h-9 items-center gap-1.5 ${now ? '' : 'text-teal'}`}>
            <Icon name="link" size={18} /> Booking
          </a>
        )}
      </div>
    </div>
  )
}

function deadline(iso: string, today: string): { text: string; urgent: boolean } {
  if (!iso) return { text: 'No date', urgent: false }
  const n = daysUntil(iso, today)
  if (n < 0) return { text: `${-n} day${n === -1 ? '' : 's'} late`, urgent: true }
  if (n === 0) return { text: 'Today', urgent: true }
  return { text: `in ${n} day${n === 1 ? '' : 's'}`, urgent: n <= 7 }
}

/** What needs doing before the trip. The same lists show on the map sheet and in Today. */
export function ToDo({ trip, now, actions }: { trip: Trip; now: number; actions: Pick<TodayActions, 'onBooked' | 'onChecklist'> }) {
  const today = localDate(now, trip.timeZone)
  const next = trip.bookings
    .filter((b) => !b.booked)
    .sort((a, b) => (a.bookBy || '9999').localeCompare(b.bookBy || '9999'))
    .slice(0, 6)
  const prep = trip.checklist.filter((c) => !c.done).slice(0, 4)
  return (
    <>
        <section>
          <h2 className="font-hand mb-1 flex justify-between px-1 text-[28px] leading-none text-teal">Book next<a href="#Lists/Bookings" className="press">See all</a></h2>
          <ul className="shadow-card rounded-card bg-card">
            {next.map((b) => {
              const when = deadline(b.bookBy, today)
              return (
                <li key={b.id} className="flex items-stretch border-b-2 border-dashed border-line last:border-b-0">
                  <Tick done={b.booked} label={b.what} onTick={() => actions.onBooked(b)} />
                  <a href={b.link || undefined} target="_blank" rel="noreferrer" className="press min-h-16 min-w-0 flex-1 py-3 pr-4">
                    <span className={`block text-[13px] font-bold ${when.urgent ? 'text-hot' : 'text-muted'}`}>
                      {when.text}
                      {b.costTotal ? <>, <Amount trip={trip} amount={b.costTotal} currency={b.currency} /></> : ''}
                    </span>
                    <span className="block text-base leading-snug font-semibold">{b.what}</span>
                  </a>
                </li>
              )
            })}
          </ul>
        </section>

        {prep.length > 0 && (
          <section>
            <h2 className="font-hand mb-1 flex justify-between px-1 text-[28px] leading-none text-teal">Get ready<a href="#Lists/Checklist" className="press">See all</a></h2>
            <ul className="shadow-card rounded-card bg-card">
              {prep.map((c) => (
                <li key={c.id} className="flex items-stretch border-b-2 border-dashed border-line last:border-b-0">
                  <Tick done={c.done} label={c.task} onTick={() => actions.onChecklist(c)} />
                  <div className="min-h-14 min-w-0 flex-1 py-3 pr-4">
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

function BeforeTrip({ trip, now, actions }: { trip: Trip; now: number; actions: TodayActions }) {
  const days = daysUntil(trip.startDate, localDate(now, trip.timeZone))
  const booked = trip.bookings.filter((b) => b.booked).length
  const total = trip.bookings.length
  const budget = computeBudget(trip)
  const cover = trip.coverPhoto || trip.days.find((d) => d.photo)?.photo
  const credit = trip.days.find((d) => d.photo === cover)?.photoCredit

  return (
    <Screen
      title={trip.name}
      hero={
        <Hero photo={cover} credit={credit}>
          <p className="text-[15px] font-semibold">
            {dayLabel(trip.startDate)} to {dayLabel(trip.endDate)}
          </p>
          <h1 className="text-[76px] leading-[.95] font-extrabold tracking-tight">
            {days} <span className="text-[44px]">days</span>
          </h1>
          <p className="font-hand mt-1 text-4xl leading-none">until {trip.name}</p>
        </Hero>
      }
    >
      <div className="enter mx-auto grid max-w-5xl items-start gap-4 px-4 pt-4 md:pb-6 lg:grid-cols-2 lg:px-8">
        <section className="ticket rounded-card bg-card px-5 py-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-extrabold">
              {booked} of {total} booked
            </h2>
            <p className="text-sm font-semibold text-muted">
              {moneyLine(trip, budget.committed).main} of {moneyLine(trip, budget.total).main}
            </p>
          </div>
          <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-line">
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
      <Screen title={trip.name} hero={<Hero photo={trip.coverPhoto}><h1 className="text-5xl font-extrabold">{trip.name}</h1><p className="font-hand text-4xl">what a trip</p></Hero>}>
        <p className="px-5 pt-5 font-medium text-muted">Trip finished.</p>
      </Screen>
    )
  }

  const day = view.day
  const stay = trip.stays.find((s) => s.id === day.nightAt)
  const minsLeft = view.now ? (itemEnd(trip, view.now) ?? now) - now : 0

  return (
    <Screen
      title={`Day ${day.day}: ${day.title}`}
      hero={
        <Hero photo={day.photo} credit={day.photoCredit}>
          <p className="text-[15px] font-semibold">
            {dayLabel(day.date)}
            {day.weather ? ` · ${day.weather}` : ''}
          </p>
          <p className="text-[84px] leading-[.95] font-extrabold tracking-tight">Day {day.day}</p>
          <h1 className="font-hand mt-1 text-[38px] leading-none">{day.title}</h1>
        </Hero>
      }
    >
      <div className="enter mx-auto grid max-w-5xl items-start gap-4 px-4 pt-4 md:pb-6 lg:grid-cols-2 lg:px-8">
        {view.now && (
          <SwipeCard key={view.now.id} can={(d) => d === 'right'} rightLabel="Done" onSwipe={() => actions.onTick(view.now!)}>
            <Ticket trip={trip} now label="Now" item={view.now} note={countdown(minsLeft).replace('in ', '') + ' left'} onOpen={() => setOpenId(view.now!.id)} />
          </SwipeCard>
        )}
        {view.next && (
          <SwipeCard key={view.next.id} can={(d) => d === 'right'} rightLabel="Done" onSwipe={() => actions.onTick(view.next!)}>
            <Ticket trip={trip} now={!view.now} label="Next" item={view.next} note={view.nextAt ? countdown(view.nextAt - now) : ''} onOpen={() => setOpenId(view.next!.id)} />
          </SwipeCard>
        )}

        {view.rest.length > 0 && (
          <section>
            <h2 className="font-hand mb-1 px-1 text-[28px] leading-none text-teal">Later today</h2>
            <ul className="shadow-card rounded-card bg-card">
              {view.rest.map((i) => (
                <ItemRow zone={trip.timeZone} key={i.id} item={i} onOpen={() => setOpenId(i.id)} onTick={() => actions.onTick(i)} />
              ))}
            </ul>
          </section>
        )}

        {stay && (
          <section className="shadow-card flex items-center gap-3 rounded-card bg-card px-5 py-4">
            <span className="text-teal"><Icon name="moon" size={26} /></span>
            <div className="min-w-0">
              <h2 className="text-[13px] font-semibold text-muted">Tonight</h2>
              <p className="text-lg leading-tight font-extrabold">{stay.place}</p>
              {stay.address && <p className="text-sm font-medium text-muted">{stay.address}</p>}
            </div>
          </section>
        )}
      </div>
      {openId && (
        <ItemSheet trip={trip} items={dayItems(trip, day.day)} startId={openId} completes onClose={() => setOpenId(null)} onTick={actions.onTick} onEdit={actions.onEdit} onSwap={actions.onSwap} places={actions.places} />
      )}
    </Screen>
  )
}
