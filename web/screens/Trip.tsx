// Day strip on top, one page per day below. Swipe between days; the strip follows.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { dayItems, dayLabel, todayView } from '../../shared/time'
import type { Day, Item, Trip as TripData } from '../../shared/trip'
import { ItemRow } from '../components/ItemRow'
import { ItemSheet, type Edit } from '../components/ItemSheet'

const ENERGY_RANK = ['Easy', 'Moderate', 'Hard']
const ENERGY_DOT: Record<string, string> = { Easy: '#3f9a6b', Moderate: '#d9a21b', Hard: '#d3473a' }

const dayEnergy = (trip: TripData, day: number) =>
  trip.items
    .filter((i) => i.day === day && i.status !== 'Skip' && i.status !== 'Optional' && i.kind !== 'Alternative')
    .reduce((top, i) => (ENERGY_RANK.indexOf(i.energy) > ENERGY_RANK.indexOf(top) ? i.energy : top), '')

function AddItem({ day, onAdd }: { day: Day; onAdd: (day: Day, plan: string) => void }) {
  const [text, setText] = useState('')
  const submit = () => {
    if (text.trim()) onAdd(day, text.trim())
    setText('')
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
      className="mt-3 flex gap-2"
    >
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Add something to this day"
        aria-label={`Add something to Day ${day.day}`}
        className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-card px-3 text-base text-ink placeholder:text-muted"
      />
      {text.trim() && <button className="min-h-11 rounded-xl bg-accent px-4 font-medium text-on-accent">Add</button>}
    </form>
  )
}

function DayPage({ trip, day, onOpen, onTick, onAdd }: {
  trip: TripData
  day: Day
  onOpen: (id: string, day: number) => void
  onTick: (item: Item) => void
  onAdd: (day: Day, plan: string) => void
}) {
  const items = dayItems(trip, day.day)
  const stay = trip.stays.find((s) => s.id === day.nightAt)
  return (
    <section className="w-full shrink-0 snap-center snap-always overflow-y-auto px-5 pb-6" aria-label={`Day ${day.day}`}>
      <p className="text-sm text-muted">
        Day {day.day}, {dayLabel(day.date)}
        {day.weather ? `, ${day.weather}` : ''}
      </p>
      <h1 className="mt-0.5 mb-3 font-serif text-[28px] leading-tight">{day.title}</h1>
      {items.length > 0 ? (
        <ul className="rounded-2xl border border-line bg-card">
          {items.map((i) => (
            <ItemRow key={i.id} item={i} showStatus onOpen={() => onOpen(i.id, day.day)} onTick={() => onTick(i)} />
          ))}
        </ul>
      ) : (
        <p className="text-muted">Nothing planned yet.</p>
      )}
      <AddItem day={day} onAdd={onAdd} />
      {stay && <p className="mt-4 text-sm text-muted">Night at {stay.place}</p>}
    </section>
  )
}

export function Trip({ trip, now, onTick, onEdit, onAdd }: {
  trip: TripData
  now: number
  onTick: (item: Item) => void
  onEdit: Edit
  onAdd: (day: Day, plan: string) => void
}) {
  const startIndex = Math.max(trip.days.findIndex((d) => d.day === todayView(trip, now).day?.day), 0)
  const [index, setIndex] = useState(startIndex)
  const [open, setOpen] = useState<{ id: string; day: number } | null>(null)
  const pager = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (pager.current) pager.current.scrollLeft = pager.current.clientWidth * startIndex
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    strip.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
  }, [index])

  const go = (i: number) => {
    const el = pager.current
    if (el) el.scrollTo({ left: el.clientWidth * i, behavior: 'smooth' })
  }

  return (
    <main>
      <div ref={strip} className="flex gap-1 overflow-x-auto px-4 pb-3 [scrollbar-width:none]">
        {trip.days.map((d, i) => {
          const energy = dayEnergy(trip, d.day)
          return (
            <button
              key={d.id}
              onClick={() => go(i)}
              aria-current={i === index ? 'true' : undefined}
              aria-label={`Day ${d.day}, ${dayLabel(d.date)}${energy ? `, ${energy}` : ''}`}
              className={`flex min-h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl text-xs ${
                i === index ? 'bg-accent text-on-accent' : 'text-muted'
              }`}
            >
              <span className="text-base font-semibold">{d.day}</span>
              <span>{dayLabel(d.date).split(' ').slice(1).join(' ')}</span>
              <span className="mt-0.5 size-1.5 rounded-full" style={{ background: energy ? ENERGY_DOT[energy] : 'transparent' }} />
            </button>
          )
        })}
      </div>
      <div
        ref={pager}
        onScroll={(e) => {
          const el = e.currentTarget
          setIndex(Math.round(el.scrollLeft / el.clientWidth))
        }}
        className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
      >
        {trip.days.map((d) => (
          <DayPage key={d.id} trip={trip} day={d} onOpen={(id, day) => setOpen({ id, day })} onTick={onTick} onAdd={onAdd} />
        ))}
      </div>
      {open && (
        <ItemSheet trip={trip} items={dayItems(trip, open.day)} startId={open.id} onClose={() => setOpen(null)} onTick={onTick} onEdit={onEdit} />
      )}
    </main>
  )
}
