// What to wear: a slim card at the top of each day with its weather and clothes, and a sheet with
// each traveller's clothes for that day: suggestions from its plans and weather, and their own picks.
import { useEffect, useRef, useState } from 'react'
import { DEFAULT_WEAR, type Person } from '../../shared/people'
import type { Day, Trip } from '../../shared/trip'
import { tempsIn, type TripWeather } from '../../shared/weather'
import { chipKinds, kindOf, suggestWear, wearing, type DaySuggestion, type WearKind } from '../../shared/wear'
import { usePeople } from '../lib/people'
import { useTripWeather } from '../lib/weather'
import { VIEW } from '../lib/view'
import { Icon } from './Icon'
import { WeatherPanel, WeatherRows } from './Weather'

export type SetOutfit = (day: number, who: string, pieces: string[]) => void

/** Each traveller's suggestion for a day, using their own cut and style. */
export function dayWear(trip: Trip, day: Day, people: Person[], weather: TripWeather | null): { who: string; s: DaySuggestion }[] {
  const readings = weather?.days[day.date] ?? []
  return trip.travellers.map((who) => ({ who, s: suggestWear(trip, day, people.find((p) => p.name === who)?.wear ?? DEFAULT_WEAR, readings) }))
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

/** The top of a day: its weather, then the kinds of clothes it calls for in a word each. One tap
 * opens both in full. Signed out it is only the weather. */
export function DayKit({ trip, day, onOpen }: { trip: Trip; day: Day; onOpen: (day: number) => void }) {
  const { weather, loading } = useTripWeather()
  const wear = useDayWear(trip, day)
  const kinds = chipKinds(wear.flatMap(({ who, s }) => wearing(trip.outfits, day.day, who, s.pieces).pieces), 4)
  const box = 'shadow-card mb-2 w-full rounded-card bg-card px-3 py-1.5 text-left'
  const sky = <WeatherRows date={day.date} note={day.weather} />
  if (VIEW) return weather?.days[day.date]?.length || loading || day.weather ? <div className={box}>{sky}</div> : null
  return (
    <button type="button" onClick={() => onOpen(day.day)} aria-label={`What to wear on Day ${day.day}: ${kinds.map((k) => KIND_WORDS[k]).join(', ')}`} className={`press block ${box}`}>
      {sky}
      <span className="flex min-h-8 items-center gap-3 text-[13px] font-semibold">
        {kinds.map((k) => <span key={k} className="inline-flex items-center gap-1 whitespace-nowrap"><span className="text-teal"><Icon name={KIND_ICON[k]} size={16} /></span>{KIND_WORDS[k]}</span>)}
        <span className="ml-auto shrink-0 -rotate-90 text-muted"><Icon name="chevron" size={16} /></span>
      </span>
    </button>
  )
}

/** The icon and the words for each kind of clothing. */
export const KIND_ICON: Record<WearKind, string> = { jacket: 'jacket', layer: 'layer', shoe: 'shoe', swim: 'swim', hat: 'hat', smart: 'smart', bottom: 'trousers', top: 'shirt' }
const KIND_WORDS: Record<WearKind, string> = { jacket: 'Jacket', layer: 'Layers', shoe: 'Good shoes', swim: 'Swim', hat: 'Hat', smart: 'Smart', bottom: 'Trousers', top: 'Everyday clothes' }

function PersonWear({ trip, day, who, s, onSet }: { trip: Trip; day: Day; who: string; s: DaySuggestion; onSet: SetOutfit }) {
  const own = trip.outfits.find((o) => o.day === day.day && o.who === who)
  const picks = own?.pieces ?? []
  const [text, setText] = useState('')
  const [adding, setAdding] = useState(false)
  // Once someone has picked their clothes, the suggestions step back until asked for.
  const [ideas, setIdeas] = useState(!picks.length)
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
        <span className="font-sans text-[12px] font-semibold text-muted">{now.picked ? 'Own picks' : 'Suggested'}</span>
      </h3>
      {picks.length > 0 && (
        <ul className="grid">
          {picks.map((p) => (
            <li key={p} className="flex min-h-11 items-center gap-2 text-[15px] leading-snug font-semibold">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-teal text-on-teal"><Icon name={KIND_ICON[kindOf(p)]} size={16} /></span>
              <span className="min-w-0 flex-1">{p}</span>
              {!VIEW && <button onClick={() => set(picks.filter((x) => x !== p))} aria-label={`Remove ${p}`} className="press flex size-11 shrink-0 items-center justify-center text-muted"><Icon name="close" size={15} /></button>}
            </li>
          ))}
        </ul>
      )}
      {!ideas && <button data-edit onClick={() => setIdeas(true)} className="press flex min-h-10 items-center gap-1.5 self-start text-sm font-bold text-quiet"><Icon name="spark" size={15} />Suggestions</button>}
      {ideas && <ul className="grid gap-1">
        {s.pieces.filter((p) => !picks.includes(p.piece)).map((p) => (
          <li key={p.piece} className="flex items-center gap-2">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-paper text-teal"><Icon name={KIND_ICON[kindOf(p.piece)]} size={16} /></span>
            <span className="min-w-0 flex-1"><span className="block text-[15px] leading-snug font-semibold">{p.piece}</span><span className="block truncate text-[12px] text-muted">{p.why}</span></span>
            {!VIEW && <button data-edit onClick={() => addPiece(p.piece)} aria-label={`Add ${p.piece} to ${who}'s picks`} className="press flex size-11 shrink-0 items-center justify-center text-teal"><span className="flex size-7 items-center justify-center rounded-full border-2 border-teal"><Icon name="plus" size={14} /></span></button>}
          </li>
        ))}
      </ul>}
      {/* Adding your own piece is the rarer step, so it stays a small button until it's wanted. */}
      {adding ? (
        <form data-edit onSubmit={(e) => { e.preventDefault(); addPiece(text); setText(''); setAdding(false) }} className="flex gap-2">
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setAdding(false))} placeholder="Like navy linen shirt" aria-label={`Add a piece for ${who}`} autoComplete="off" className="min-h-10 min-w-0 flex-1 rounded-xl border border-line bg-paper px-3 text-sm font-medium text-ink" />
          <button disabled={!text.trim()} className="press min-h-10 rounded-xl bg-hot px-3 text-sm font-bold text-white disabled:opacity-40">Add</button>
        </form>
      ) : (
        <button data-edit onClick={() => setAdding(true)} className="press flex min-h-10 items-center gap-1.5 self-start text-sm font-bold text-quiet"><Icon name="plus" size={15} />Add your own</button>
      )}
    </section>
  )
}

/** The day's clothes for everyone on the trip. */
export function WearSheet({ trip, day, onSet, onClose }: { trip: Trip; day: Day; onSet: SetOutfit; onClose: () => void }) {
  const wear = useDayWear(trip, day)
  // Focus the sheet itself once when it opens, so no box starts highlighted.
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => box.current?.focus({ preventScroll: true }), [])
  const { weather, unit } = useTripWeather()
  const why = [...new Set(trip.outfits.filter((o) => o.day === day.day && o.pieces.length && o.notes).map((o) => o.notes))]
  return (
    <div className="scrim fixed inset-0 z-40 flex flex-col justify-end bg-black/50 md:justify-center" onClick={onClose}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`What to wear on Day ${day.day}`} onClick={(e) => e.stopPropagation()} className="sheet outline-none pb-safe scroller mx-auto max-h-[88dvh] w-full max-w-xl rounded-t-sheet bg-card px-4 pt-3 pb-4 md:max-w-2xl md:rounded-sheet md:px-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-muted">Day {day.day} · {day.title}</p>
            <h2 className="flex items-center gap-2 text-xl font-extrabold"><Icon name="shirt" size={20} />What to wear</h2>
          </div>
          <button onClick={onClose} aria-label="Close" className="press -mr-2 flex size-11 shrink-0 items-center justify-center"><Icon name="close" size={20} /></button>
        </div>
        {weather && <div className="mt-3 rounded-card bg-paper px-3 py-2.5 empty:hidden"><WeatherPanel readings={weather.days[day.date] ?? []} unit={unit} typicalYears={weather.typicalYears} /></div>}
        {why.map((w) => <p key={w} className="mt-3 text-[15px] leading-snug font-medium">{tempsIn(w, unit)}</p>)}
        <div className="mt-4 grid gap-5 md:grid-cols-2">
          {wear.map(({ who, s }) => <PersonWear key={who} trip={trip} day={day} who={who} s={s} onSet={onSet} />)}
        </div>
      </div>
    </div>
  )
}
