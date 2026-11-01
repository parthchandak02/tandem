import { useState } from 'react'
import { countdown, dayItems, dayLabel, itemEnd, todayView, whenLabel } from '../../shared/time'
import type { Item, Trip } from '../../shared/trip'
import { ItemRow } from '../components/ItemRow'
import { ItemSheet, type Edit } from '../components/ItemSheet'

function Card({ label, item, note, onOpen, primary }: { label: string; item: Item; note: string; onOpen: () => void; primary?: boolean }) {
  return (
    <button
      onClick={onOpen}
      className={`w-full rounded-2xl p-4 text-left ${primary ? 'bg-accent text-on-accent' : 'border border-line bg-card'}`}
    >
      <span className="flex justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span>{note}</span>
      </span>
      <span className="mt-1 block font-serif text-[22px] leading-tight">{item.plan}</span>
      <span className={`mt-1 block text-sm ${primary ? '' : 'text-muted'}`}>
        {whenLabel(item)}
        {item.where ? `, ${item.where}` : ''}
      </span>
    </button>
  )
}

export function Today({ trip, now, onTick, onEdit }: { trip: Trip; now: number; onTick: (item: Item) => void; onEdit: Edit }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const view = todayView(trip, now)

  if (view.phase !== 'during' || !view.day) {
    const first = trip.days[0]
    return (
      <main className="px-5 pt-6">
        <h1 className="font-serif text-3xl leading-tight">{trip.name}</h1>
        <p className="mt-2 text-muted">
          {view.phase === 'before' && first ? `Starts ${dayLabel(first.date)}` : 'Trip finished'}
        </p>
      </main>
    )
  }

  const day = view.day
  const stay = trip.stays.find((s) => s.id === day.nightAt)
  const minsLeft = view.now ? (itemEnd(trip, view.now) ?? now) - now : 0

  return (
    <main className="space-y-4 px-5 pt-4 pb-6">
      <header>
        <p className="text-sm text-muted">
          Day {day.day}, {dayLabel(day.date)}
          {day.weather ? `, ${day.weather}` : ''}
        </p>
        <h1 className="mt-0.5 font-serif text-[32px] leading-tight">{day.title}</h1>
      </header>

      {view.now && <Card primary label="Now" item={view.now} note={`ends ${countdown(minsLeft)}`} onOpen={() => setOpenId(view.now!.id)} />}
      {view.next && (
        <Card
          primary={!view.now}
          label="Next"
          item={view.next}
          note={view.nextAt ? countdown(view.nextAt - now) : ''}
          onOpen={() => setOpenId(view.next!.id)}
        />
      )}

      {view.rest.length > 0 && (
        <section>
          <h2 className="mb-1 text-sm font-medium text-muted">Rest of the day</h2>
          <ul className="rounded-2xl border border-line bg-card">
            {view.rest.map((i) => (
              <ItemRow key={i.id} item={i} onOpen={() => setOpenId(i.id)} onTick={() => onTick(i)} />
            ))}
          </ul>
        </section>
      )}

      {stay && (
        <section className="rounded-2xl border border-line bg-card p-4">
          <h2 className="text-sm font-medium text-muted">Tonight</h2>
          <p className="mt-0.5 font-serif text-lg">{stay.place}</p>
          {stay.address && <p className="text-sm text-muted">{stay.address}</p>}
        </section>
      )}

      {openId && (
        <ItemSheet trip={trip} items={dayItems(trip, day.day)} startId={openId} onClose={() => setOpenId(null)} onTick={onTick} onEdit={onEdit} />
      )}
    </main>
  )
}
