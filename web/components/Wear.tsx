// What to wear: a shirt with a one-word hint on each day, and a sheet with each traveller's
// clothes for that day: suggestions from the day's plans and weather, and their own picks.
import { useState } from 'react'
import { DEFAULT_WEAR, type Person } from '../../shared/people'
import type { Day, Trip } from '../../shared/trip'
import { mainReading, type TripWeather } from '../../shared/weather'
import { suggestWear, wearing, type DaySuggestion } from '../../shared/wear'
import { usePeople } from '../lib/people'
import { useTripWeather } from '../lib/weather'
import { VIEW } from '../lib/view'
import { Icon } from './Icon'

export type SetOutfit = (day: number, who: string, pieces: string[]) => void

/** Each traveller's suggestion for a day, using their own cut and style. */
export function dayWear(trip: Trip, day: Day, people: Person[], weather: TripWeather | null): { who: string; s: DaySuggestion }[] {
  const reading = mainReading(weather, day.date) ?? undefined
  return trip.travellers.map((who) => ({ who, s: suggestWear(trip, day, people.find((p) => p.name === who)?.wear ?? DEFAULT_WEAR, reading) }))
}

/** The same, from the trip's weather and the travellers' profiles. */
export function useDayWear(trip: Trip, day: Day) {
  const { weather } = useTripWeather()
  const [people] = usePeople()
  return dayWear(trip, day, people, weather)
}

/** Every day at once, for the Wear tab and its packing list. */
export function useTripWear(trip: Trip) {
  const { weather } = useTripWeather()
  const [people] = usePeople()
  return trip.days.map((day) => ({ day, wear: dayWear(trip, day, people, weather) }))
}

/** The shirt beside the meal count: tap for the day's clothes. */
export function WearChip({ trip, day, onOpen }: { trip: Trip; day: Day; onOpen: (day: number) => void }) {
  const wear = useDayWear(trip, day)
  const hint = wear[0]?.s.hint ?? ''
  const picked = trip.outfits.some((o) => o.day === day.day && o.pieces.length)
  return (
    <button onClick={() => onOpen(day.day)} aria-label={`What to wear on Day ${day.day}: ${hint}`} className="press -my-2 flex min-h-11 shrink-0 items-center gap-1 pl-1 text-[12px] font-bold text-teal">
      <span className={`flex size-6 items-center justify-center rounded-full border-2 ${picked ? 'border-teal bg-teal text-on-teal' : 'border-teal'}`}><Icon name="shirt" size={13} /></span>
      {hint}
    </button>
  )
}

function PersonWear({ trip, day, who, s, onSet }: { trip: Trip; day: Day; who: string; s: DaySuggestion; onSet: SetOutfit }) {
  const own = trip.outfits.find((o) => o.day === day.day && o.who === who)
  const picks = own?.pieces ?? []
  const [text, setText] = useState('')
  const set = (next: string[]) => onSet(day.day, who, next)
  const addPiece = (piece: string) => {
    const p = piece.trim()
    if (p && !picks.includes(p)) set([...picks, p])
  }
  const now = wearing(trip.outfits, day.day, who, s.pieces)
  return (
    <section aria-label={`${who}'s clothes`} className="grid gap-2">
      <h3 className="flex items-baseline justify-between gap-2">
        <span className="text-lg font-extrabold">{who}</span>
        <span className="text-[12px] font-semibold text-muted">{now.picked ? 'Own picks' : 'Suggested'}</span>
      </h3>
      {picks.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {picks.map((p) => (
            <li key={p} className="flex min-h-9 items-center gap-1 rounded-full bg-teal pr-1 pl-3 text-sm font-semibold text-on-teal">
              {p}
              {!VIEW && <button onClick={() => set(picks.filter((x) => x !== p))} aria-label={`Remove ${p}`} className="press flex size-8 items-center justify-center"><Icon name="close" size={13} /></button>}
            </li>
          ))}
        </ul>
      )}
      <ul className="grid gap-1">
        {s.pieces.filter((p) => !picks.includes(p.piece)).map((p) => (
          <li key={p.piece} className="flex items-center gap-2">
            <span className="min-w-0 flex-1"><span className="block text-[15px] leading-snug font-semibold">{p.piece}</span><span className="block truncate text-[12px] text-muted">{p.why}</span></span>
            {!VIEW && <button data-edit onClick={() => addPiece(p.piece)} aria-label={`Add ${p.piece} to ${who}'s picks`} className="press flex size-11 shrink-0 items-center justify-center text-teal"><span className="flex size-7 items-center justify-center rounded-full border-2 border-teal"><Icon name="plus" size={14} /></span></button>}
          </li>
        ))}
      </ul>
      <form data-edit onSubmit={(e) => { e.preventDefault(); addPiece(text); setText('') }} className="flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add your own, like navy linen shirt" aria-label={`Add a piece for ${who}`} autoComplete="off" className="min-h-11 min-w-0 flex-1 rounded-xl border-2 border-line bg-paper px-3 text-sm font-medium text-ink" />
        {text.trim() && <button className="press min-h-11 rounded-xl bg-hot px-3 text-sm font-bold text-white">Add</button>}
      </form>
    </section>
  )
}

/** The day's clothes for everyone on the trip. */
export function WearSheet({ trip, day, onSet, onClose }: { trip: Trip; day: Day; onSet: SetOutfit; onClose: () => void }) {
  const wear = useDayWear(trip, day)
  const typical = wear.some((w) => w.s.typical)
  return (
    <div className="scrim fixed inset-0 z-40 flex flex-col justify-end bg-black/50 md:justify-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`What to wear on Day ${day.day}`} onClick={(e) => e.stopPropagation()} className="sheet pb-safe scroller mx-auto max-h-[88dvh] w-full max-w-xl rounded-t-sheet bg-card px-4 pt-3 pb-4 md:max-w-2xl md:rounded-sheet md:px-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-muted">Day {day.day} · {day.title}</p>
            <h2 className="flex items-center gap-2 text-xl font-extrabold"><Icon name="shirt" size={20} />What to wear</h2>
            {typical && <p className="text-[12px] font-semibold text-muted">From typical weather for the date, not a forecast</p>}
          </div>
          <button onClick={onClose} aria-label="Close" className="press -mr-2 flex size-11 shrink-0 items-center justify-center"><Icon name="close" size={20} /></button>
        </div>
        <div className="mt-3 grid gap-5 md:grid-cols-2">
          {wear.map(({ who, s }) => <PersonWear key={who} trip={trip} day={day} who={who} s={s} onSet={onSet} />)}
        </div>
      </div>
    </div>
  )
}
