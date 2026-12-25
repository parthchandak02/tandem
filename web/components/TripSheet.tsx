// Trip mode: the map, and one sheet that holds a day. Collapsed it says what's now or next, with
// directions; pulled up it has the whole day, the maybes and tonight's bed. Swipe sideways for
// another day. Everything you reach for on the road is one tap from here: Wallet and Spend.
import { useState, type ReactNode } from 'react'
import { docsFor } from '../../shared/documents'
import { directionsUrl, pinForDirections, stayOnSavedMap } from '../../shared/map'
import { countdown, dayItems, dayLabel, optionalItems, todayView, whenLabel } from '../../shared/time'
import type { Day, Item, Trip, TripDocument } from '../../shared/trip'
import { WeatherWarning } from '../screens/Today'
import { useDocCache } from '../lib/docCache'
import { VIEW } from '../lib/view'
import { DocLinks } from './Documents'
import { Icon } from './Icon'
import { DoneFold, ItemRow, NightRow, nightHash } from './ItemRow'
import { OptionalList } from './OptionalList'
import { DayKit } from './Wear'
import { DayWeather } from './Weather'

export interface TripSheetActions {
  onOpen: (item: Item) => void
  onTick: (item: Item) => void
  onPlanIn: (item: Item) => void
  onWallet: () => void
  onSpend: () => void
  onRate: (item: Item, stars: number) => void
  onWear: (day: number) => void
  /** Opens a confirmation or other linked file. */
  onDoc?: (d: TripDocument) => void
  /** Opens Book next at a booking. */
  onBookFlow?: (bookingId?: string) => void
  /** Offline Directions: focus this pin, or the day's map when there is none. */
  onShow?: (placeId: string | null, day: number) => void
}

/** Online this opens the maps app. Offline it stays here and shows the place on the saved map. */
function Directions({ href, className, children, onStay }: { href: string; className: string; children: ReactNode; onStay?: () => void }) {
  return (
    <a data-full href={href} target="_blank" rel="noreferrer" className={className} onClick={(e) => {
      if (!stayOnSavedMap(navigator.onLine)) return
      e.preventDefault()
      onStay?.()
    }}>{children}</a>
  )
}

/** Right after something is done, one tap to say how it was. It goes once rated or waved away. */
function RateLast({ items, onRate }: { items: Item[]; onRate: (item: Item, stars: number) => void }) {
  const [skipped, setSkipped] = useState<string[]>([])
  const last = [...items].reverse().find((i) => i.done && !i.rating && !skipped.includes(i.id))
  if (!last || VIEW) return null
  return (
    <div className="mt-2 rounded-xl bg-card pt-2 pl-3">
      <p className="truncate pr-3 text-sm font-semibold">How was {last.plan}?</p>
      <div className="-ml-2 flex items-center">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} onClick={() => onRate(last, n)} aria-label={`${n} star${n > 1 ? 's' : ''} for ${last.plan}`} className="press flex size-11 items-center justify-center text-sun"><Icon name="star" size={22} /></button>
        ))}
        <button onClick={() => setSkipped([...skipped, last.id])} className="press ml-auto min-h-11 px-3 text-sm font-bold text-muted">Not now</button>
      </div>
    </div>
  )
}

/** The day the sheet opens on: today during the trip, the first day before it, the last after. */
export function tripStartDay(trip: Trip, now: number): number {
  const view = todayView(trip, now)
  if (view.day) return view.day.day
  return (view.phase === 'after' ? trip.days.at(-1) : trip.days[0])?.day ?? 0
}

const pill = 'press flex min-h-11 items-center justify-center gap-1.5 rounded-xl border-2 border-line px-3 text-sm font-bold'

/** The confirmation code on a booked plan, or empty when there isn't one. */
function confirmation(trip: Trip, item: Item): string {
  return trip.bookings.find((b) => b.booked && (b.id === item.bookingId || b.itemIds.includes(item.id)))?.confirmation?.trim() ?? ''
}

/** The code to give at the desk. A tap copies it, and the word changes only after the phone accepts it. */
function ConfirmChip({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    void navigator.clipboard?.writeText(code)?.then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }, () => {})
  }
  return (
    <button onClick={copy} aria-label={`Copy confirmation ${code}`} className={`${pill} mt-2 w-full`}>
      <span className="min-w-0 truncate font-mono">{code}</span>
      <Icon name={copied ? 'check' : 'copy'} size={16} />
      <span className="text-teal">{copied ? 'Copied' : 'Copy'}</span>
    </button>
  )
}

/** The IDs whose linked documents belong to a hero plan: the item itself and its booking(s). */
function heroDocIds(trip: Trip, item: Item): string[] {
  return [
    item.id,
    ...(item.bookingId ? [item.bookingId] : []),
    ...trip.bookings.filter((b) => b.itemIds.includes(item.id)).map((b) => b.id),
  ]
}

/** What the collapsed sheet shows: the day, and the one thing to do next. */
export function TripHeader({ trip, day, now, cachedFiles, actions, onDay }: { trip: Trip; day: Day; now: number; cachedFiles?: ReadonlySet<string> | null; actions: TripSheetActions; onDay: (day: number) => void }) {
  const saved = useDocCache(trip.documents, cachedFiles)
  const view = todayView(trip, now)
  const isToday = view.day?.day === day.day
  const at = trip.days.findIndex((d) => d.day === day.day)
  const prev = trip.days[at - 1]
  const next = trip.days[at + 1]
  const items = dayItems(trip, day.day).filter((i) => i.kind !== 'Alternative')
  // Today it's what's on now or next; another day it's the first thing that day.
  const hero = isToday ? (view.now ?? view.next) : items.find((i) => !i.done) ?? null
  const heroDay = hero && hero.day === day.day
  const code = isToday && hero && heroDay ? confirmation(trip, hero) : ''
  const docs = isToday && hero && heroDay ? docsFor(trip, ...heroDocIds(trip, hero)) : []
  const label = !hero ? '' : isToday ? (view.now ? 'Now' : `Next${view.nextAt ? `, ${countdown(view.nextAt - now)}` : ''}`) : 'First up'
  return (
    <div className="px-4">
      <div className="flex items-center gap-1">
        <button onClick={() => prev && onDay(prev.day)} disabled={!prev} aria-label="Previous day" className="press -ml-2 flex size-10 items-center justify-center text-muted disabled:opacity-30"><span className="rotate-90"><Icon name="chevron" size={20} /></span></button>
        <div className="min-w-0 flex-1 text-center">
          <p className="truncate text-[15px] font-bold">Day {day.day} · {dayLabel(day.date)}</p>
          <div className="flex items-center justify-center gap-1.5 text-[13px] font-semibold text-muted"><span className="min-w-0 truncate">{[day.area, day.title].filter(Boolean).join(' · ')}</span><span className="shrink-0"><DayWeather date={day.date} note={day.weather} /></span></div>
        </div>
        <button onClick={() => next && onDay(next.day)} disabled={!next} aria-label="Next day" className="press -mr-2 flex size-10 items-center justify-center text-muted disabled:opacity-30"><span className="-rotate-90"><Icon name="chevron" size={20} /></span></button>
      </div>
      {!isToday && view.day && (
        <div className="-mt-0.5 flex justify-center"><button onClick={() => onDay(view.day!.day)} className="press min-h-11 rounded-full bg-teal px-3.5 text-[13px] font-bold text-on-teal">Back to today</button></div>
      )}
      {isToday && <RateLast items={items} onRate={actions.onRate} />}
      {hero && heroDay ? (
        <div className="mt-2">
          <button data-hero data-open onClick={() => actions.onOpen(hero)} className="press block w-full text-left">
            <span className="block text-sm font-bold text-hot">{label}</span>
            <span className="block truncate text-[22px] leading-tight font-extrabold tracking-tight">{hero.plan}</span>
            <span className="block truncate text-sm font-medium text-muted">{whenLabel(hero, trip.timeZone)}{hero.where ? ` · ${hero.where}` : ''}</span>
          </button>
          {code && <ConfirmChip code={code} />}
          {actions.onDoc && docs.length > 0 && <div className="mt-2"><DocLinks docs={docs} onOpen={actions.onDoc} cachedFiles={saved} surface="card" /></div>}
          <div className="mt-2 grid grid-cols-[1fr_auto_auto_auto] gap-2">
            <Directions href={directionsUrl(trip, hero)} className="press flex min-h-11 items-center justify-center gap-2 rounded-xl bg-hot text-sm font-bold text-white" onStay={() => actions.onShow?.(pinForDirections(trip, hero.placeId), day.day)}><Icon name="directions" size={18} />Directions</Directions>
            {isToday && <button data-edit onClick={() => actions.onTick(hero)} aria-label={`Done: ${hero.plan}`} className={pill}><Icon name="check" size={18} />Done</button>}
            <button data-full onClick={actions.onWallet} aria-label="Wallet" className={`${pill} w-11 px-0`}><Icon name="wallet" size={19} /></button>
            <button data-edit onClick={actions.onSpend} aria-label="Log spending" className={`${pill} w-11 px-0`}><Icon name="money" size={19} /></button>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-[17px] font-bold">{items.length ? 'All done for the day' : 'Nothing planned'}</p>
          <button data-full onClick={actions.onWallet} aria-label="Wallet" className={`${pill} w-11 px-0`}><Icon name="wallet" size={19} /></button>
          <button data-edit onClick={actions.onSpend} aria-label="Log spending" className={`${pill} w-11 px-0`}><Icon name="money" size={19} /></button>
        </div>
      )}
    </div>
  )
}

/** Where the night is: the place, its address, the code to give at the desk, and the way there. */
export function Tonight({ trip, day, cachedFiles, actions }: { trip: Trip; day: Day; cachedFiles?: ReadonlySet<string> | null; actions?: Pick<TripSheetActions, 'onDoc' | 'onBookFlow' | 'onShow'> }) {
  const [copied, setCopied] = useState(false)
  const saved = useDocCache(trip.documents, cachedFiles)
  const stay = trip.stays.find((s) => s.id === day.nightAt)
  if (!stay) return null
  const booking = trip.bookings.find((b) => b.id === stay.bookingId)
  const place = trip.places.find((p) => p.id === stay.placeId)
  const where = place ? `https://maps.apple.com/?ll=${place.lat},${place.lng}&q=${encodeURIComponent(stay.place)}` : `https://maps.apple.com/?q=${encodeURIComponent(stay.address || `${stay.place} ${stay.base}`)}`
  const code = booking?.confirmation
  const unbooked = booking && !booking.booked && !code
  const docs = docsFor(trip, ...[stay.bookingId, stay.id].filter((x): x is string => Boolean(x)))
  return (
    <section aria-label="Tonight" className="shadow-card rounded-card bg-card px-4 py-3">
      <p className="flex items-center gap-1.5 text-[13px] font-semibold text-muted">
        <Icon name="moon" size={15} />{stay.checkIn === day.date ? 'Check in tonight' : 'Tonight'}
        {booking && (unbooked
          ? <span className="ml-auto inline-flex h-6 items-center rounded-full border-2 border-hot px-2.5 text-[12px] font-bold text-hot">Not booked yet</span>
          : <span className="ml-auto inline-flex h-6 items-center gap-1 rounded-full bg-teal px-2.5 text-[12px] font-bold text-on-teal"><Icon name="check" size={12} />Booked</span>)}
      </p>
      <p className="mt-0.5 text-[17px] leading-tight font-extrabold">{stay.place}</p>
      {stay.address && <p className="text-sm font-medium text-muted">{stay.address}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {unbooked && actions?.onBookFlow && <button data-edit onClick={() => actions.onBookFlow!(booking.id)} className="press flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-hot px-4 text-sm font-bold text-white"><Icon name="ticket" size={17} />Book</button>}
        <Directions href={where} className={pill} onStay={() => actions?.onShow?.(pinForDirections(trip, stay.placeId), day.day)}><Icon name="directions" size={17} />Directions</Directions>
        {code && (
          <button onClick={() => { void navigator.clipboard?.writeText(code).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1500) }} className={pill} aria-label={`Copy confirmation ${code}`}>
            <span className="font-mono">{code}</span><span className="text-teal">{copied ? 'Copied' : 'Copy'}</span>
          </button>
        )}
      </div>
      {actions?.onDoc && docs.length > 0 && <div className="mt-2"><DocLinks docs={docs} onOpen={actions.onDoc} cachedFiles={saved} /></div>}
    </section>
  )
}

/** The rest of the day, once the sheet is pulled up. */
export function TripBody({ trip, day, actions }: { trip: Trip; day: Day; actions: TripSheetActions }) {
  const items = dayItems(trip, day.day)
  const done = items.filter((i) => i.done)
  const left = items.filter((i) => !i.done)
  return (
    <div className="grid gap-3">
      <DayKit trip={trip} day={day} onOpen={actions.onWear} />
      <WeatherWarning trip={trip} day={day} />
      {items.length > 0 && (
        <ul aria-label={`Day ${day.day} plan`} className="shadow-card rounded-card bg-card">
          <DoneFold trip={trip} items={done} zone={trip.timeZone} onOpen={actions.onOpen} onTick={actions.onTick} />
          {left.map((i) => <ItemRow trip={trip} zone={trip.timeZone} key={i.id} item={i} onOpen={() => actions.onOpen(i)} onTick={() => actions.onTick(i)} />)}
          <NightRow trip={trip} day={day} onOpen={() => { location.hash = nightHash(day) }} />
        </ul>
      )}
      <OptionalList items={optionalItems(trip, day.day)} onOpen={actions.onOpen} onPlanIn={actions.onPlanIn} />
      <Tonight trip={trip} day={day} actions={actions} />
    </div>
  )
}
