// The whole trip's clothes: what each traveller packs, then each day with what they wear.
// Own picks show solid; suggestions show muted, so it's clear what's still just a suggestion.
import { useState } from 'react'
import { dayLabel } from '../../shared/time'
import type { Day, Trip } from '../../shared/trip'
import { packingList, wearing } from '../../shared/wear'
import { Icon } from '../components/Icon'
import { useTripWear } from '../components/Wear'

type Row = { who: string; pieces: string[]; picked: boolean }
/** Pieces shown per person in the list; the rest are one tap away in the day's sheet. */
const SHOWN = 4

function DayRow({ day, hint, rows, onOpen }: { day: Day; hint: string; rows: Row[]; onOpen: (day: number) => void }) {
  return (
    <li className="border-b-2 border-dashed border-line last:border-b-0">
      <button onClick={() => onOpen(day.day)} className="press grid w-full gap-1.5 px-4 py-3 text-left">
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate font-bold">Day {day.day} · {day.title}</span>
          <span className="shrink-0 text-[12px] font-semibold text-muted">{dayLabel(day.date)} · {hint}</span>
        </span>
        <span className="grid gap-1 md:grid-cols-2 md:gap-4">
          {rows.map((r) => (
            <span key={r.who} className="text-sm leading-snug">
              <span className="font-bold">{r.who}: </span>
              <span className={r.picked ? 'font-semibold' : 'text-muted'}>{r.pieces.slice(0, SHOWN).join(', ') || 'Nothing yet'}</span>
              {r.pieces.length > SHOWN && <span className="text-[12px] font-bold text-teal"> +{r.pieces.length - SHOWN}</span>}
            </span>
          ))}
        </span>
      </button>
    </li>
  )
}

export function WearScreen({ trip, onOpen }: { trip: Trip; onOpen: (day: number) => void }) {
  const all = useTripWear(trip).map(({ day, wear }) => ({
    day,
    hint: wear[0]?.s.hint ?? '',
    rows: wear.map(({ who, s }): Row => ({ who, ...wearing(trip.outfits, day.day, who, s.pieces) })),
  }))
  const [packFor, setPackFor] = useState(trip.travellers[0] ?? '')
  const days = (
    <ul className="shadow-card rounded-card bg-card">
      {all.map((d) => <DayRow key={d.day.id} day={d.day} hint={d.hint} rows={d.rows} onOpen={onOpen} />)}
    </ul>
  )
  const pack = packingList(all.map((d) => ({ pieces: d.rows.find((r) => r.who === packFor)?.pieces ?? [] })))
  return (
    <main className="pt-safe scroller h-full">
      <div className="grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-3.5 px-(--gutter) pb-36 md:grid-cols-[minmax(0,1fr)_20rem] md:items-start md:pb-8">
        <header className="pt-3 md:col-span-2">
          <h1 className="text-[30px] leading-tight font-extrabold tracking-tight">Wear</h1>
        </header>
        <section aria-label="Every day" className="grid gap-1">
          <h2 className="font-hand px-1 text-teal">Every day</h2>
          {days}
        </section>
        <section aria-label="Packing list" className="shadow-card grid gap-2 rounded-card bg-card px-4 py-3 md:sticky md:top-3">
          <h2 className="flex items-center gap-2 font-bold"><Icon name="shirt" size={18} />Packing list</h2>
          <div role="radiogroup" aria-label="Whose list" className="grid gap-1 rounded-xl bg-paper p-1" style={{ gridTemplateColumns: `repeat(${trip.travellers.length}, minmax(0, 1fr))` }}>
            {trip.travellers.map((t) => <button key={t} role="radio" aria-checked={t === packFor} onClick={() => setPackFor(t)} className={`press min-h-10 rounded-lg text-sm font-bold ${t === packFor ? 'bg-teal text-on-teal' : 'text-muted'}`}>{t}</button>)}
          </div>
          <ul className="grid gap-1">
            {pack.map((p) => (
              <li key={p.piece} className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-semibold">{p.piece}</span>
                <span className="shrink-0 text-[12px] font-semibold text-muted tabular-nums">{p.days} day{p.days > 1 ? 's' : ''}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  )
}
