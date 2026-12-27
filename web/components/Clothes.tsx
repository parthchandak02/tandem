// The whole trip's clothes, one slim row a day: the date, the weather and what the day calls for. Tap
// a day for the reasons and each traveller's clothes, and to change them.
import { dateParts, localDate } from '../../shared/time'
import type { Day, Trip } from '../../shared/trip'
import { look, mainReading, temp } from '../../shared/weather'
import { dayChips, wearing } from '../../shared/wear'
import { useTripWeather } from '../lib/weather'
import { ClothesIcon, Icon } from './Icon'
import { useTripWear } from './Wear'
import { SkyIcon } from './Weather'
import { ui } from './ui'

export type DayWear = { day: Day; rows: { who: string; pieces: string[]; picked: boolean }[] }

function DayRow({ day, rows, today, onOpen }: DayWear & { today: boolean; onOpen: (day: number) => void }) {
  const { weather, unit } = useTripWeather()
  const sky = mainReading(weather, day.date)
  const chips = dayChips(rows.map((r) => r.pieces))
  const { weekday, date } = dateParts(day.date)
  return (
    <li data-day={day.day} className={ui.row}>
      <button onClick={() => onOpen(day.day)} aria-label={`Day ${day.day}, ${day.title}: ${chips.map((c) => c.word).join(', ')}`} className="press flex min-h-16 w-full items-center gap-2 py-2 pr-3 pl-2 text-left">
        {/* The same tile as the date bar, with the same ring for today. */}
        <span className={`grid size-11 shrink-0 content-center justify-items-center rounded-card text-[11px] leading-tight font-bold text-muted ${today ? 'bg-sun/25 ring-(length:--ring-w) ring-teal ring-inset' : ''}`}>
          <span>{today ? 'Today' : weekday.slice(0, 2)}</span>
          <span className="font-display text-[15px] leading-none font-semibold text-ink">{date}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-3">
            <span className="min-w-0 truncate text-[15px] leading-snug font-semibold">{day.title}</span>
            {sky && (
              <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-bold tabular-nums">
                <SkyIcon kind={look(sky).look} size={18} />{temp(sky.high, unit)}<span className="font-medium text-muted">/ {temp(sky.low, unit)}</span>
              </span>
            )}
          </span>
          {/* One line: what doesn't fit wraps out of sight whole, never cut in half. */}
          <span className="mt-0.5 flex h-6 flex-wrap gap-x-3 overflow-hidden text-[13px] font-medium text-muted">
            {chips.map((c) => <span key={c.type} className="inline-flex h-6 items-center gap-1 whitespace-nowrap"><span className="text-teal"><ClothesIcon type={c.type} /></span>{c.word}</span>)}
          </span>
        </span>
        <span className="shrink-0 -rotate-90 text-muted"><Icon name="chevron" size={16} /></span>
      </button>
    </li>
  )
}

/** What everyone wears each day, picked or suggested. The packing list can start from it. */
export function useClothes(trip: Trip): DayWear[] {
  return useTripWear(trip).map(({ day, wear }) => ({
    day,
    rows: wear.map(({ who: name, s }) => ({ who: name, ...wearing(trip.outfits, day.day, name, s.pieces) })),
  }))
}

export function Clothes({ trip, days, now, onOpen }: { trip: Trip; days: DayWear[]; now: number; onOpen: (day: number) => void }) {
  const { weather } = useTripWeather()
  const today = localDate(now, trip.timeZone)
  // Forecasts reach about two weeks ahead, then typical weather takes over. A label over each stretch
  // says which it is, so no row has to.
  const kind = (d: DayWear) => mainReading(weather, d.day.date)?.kind
  const from = days.findIndex((d) => kind(d) === 'typical')
  const split = from > 0 && days.slice(0, from).some((d) => kind(d) === 'forecast') ? from : 0
  const parts = [
    { label: split ? 'Forecast' : '', days: days.slice(0, split) },
    { label: from >= 0 ? 'Typical weather, not a forecast' : '', days: days.slice(split) },
  ].filter((p) => p.days.length)
  return (
    <section aria-label="Clothes" className="grid max-w-3xl gap-4">
      {parts.map((p) => (
        <div key={p.label} className="grid gap-1.5">
          {p.label && <h2 className={ui.label}>{p.label}</h2>}
          <ul className={ui.card}>
            {p.days.map((d) => <DayRow key={d.day.id} {...d} today={d.day.date === today} onOpen={onOpen} />)}
          </ul>
        </div>
      ))}
    </section>
  )
}
