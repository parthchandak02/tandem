// A day's essentials as one quiet list inside its header card (Parth, 16 Dec 2026): the weather, what
// to wear, the meals and how the hours are spent, each a row with one icon. Everything reads at a
// glance; only the clothes row opens, to change what each traveller wears.
import type { ReactNode } from 'react'
import { ENUMS } from '../../shared/format'
import { hours, type DayBalance } from '../../shared/balance'
import type { Day, Trip } from '../../shared/trip'
import { look, mainReading, temp } from '../../shared/weather'
import { kindOf, wearing } from '../../shared/wear'
import { useTripWeather } from '../lib/weather'
import { MIX_COLOR, mixInk } from './Balance'
import { Icon } from './Icon'
import { SkyIcon } from './Weather'
import { useDayWear } from './Wear'

const DAY_SCALE = 12 * 60

function Row({ icon, label, children, onOpen, full }: { icon: ReactNode; label: string; children: ReactNode; onOpen?: () => void; full?: boolean }) {
  const body = (
    <>
      <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center text-quiet">{icon}</span>
      <span className="min-w-0 flex-1 text-[14px] leading-5">{children}</span>
      {onOpen && <span aria-hidden className="flex h-5 shrink-0 items-center text-quiet"><span className="-rotate-90"><Icon name="chevron" size={14} /></span></span>}
    </>
  )
  const cls = 'flex w-full items-start gap-2.5 py-1.5 text-left'
  return (
    <li data-full={full || undefined}>
      {onOpen ? <button onClick={onOpen} aria-label={label} className={`press ${cls} min-h-11`}>{body}</button> : <div className={cls}>{body}</div>}
    </li>
  )
}

function WeatherRow({ day }: { day: Day }) {
  const { weather, loading, unit } = useTripWeather()
  const r = mainReading(weather, day.date)
  if (!r && !loading && !day.weather) return null
  const sky = r ? look(r) : null
  return (
    <Row icon={sky ? <SkyIcon kind={sky.look} size={18} /> : <Icon name="today" size={16} />} label="Weather">
      {r ? (
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-semibold tabular-nums">{temp(r.high, unit)} / {temp(r.low, unit)}</span>
          <span className="text-muted">{sky!.label}{r.kind === 'typical' ? ', typical' : ''}</span>
        </span>
      ) : loading ? <span className="shimmer inline-block h-4 w-28 rounded-full opacity-60" /> : <span className="text-muted">{day.weather}</span>}
    </Row>
  )
}

function WearRow({ trip, day, onOpen }: { trip: Trip; day: Day; onOpen: () => void }) {
  const wear = useDayWear(trip, day).map(({ who, s }) => ({ who, pieces: wearing(trip.outfits, day.day, who, s.pieces).pieces }))
  if (!wear.some((w) => w.pieces.length)) return null
  // One line for both: pieces of the same kind merge into the shortest name, so a shared rain
  // jacket shows once. Each person's exact list is one tap away.
  const byKind = new Map<string, string>()
  for (const p of wear.flatMap((w) => w.pieces)) {
    const k = kindOf(p)
    const had = byKind.get(k)
    if (!had || p.length < had.length) byKind.set(k, p)
  }
  const line = [...byKind.values()].map((x, i) => (i ? x.charAt(0).toLowerCase() + x.slice(1) : x)).join(', ')
  return (
    <Row icon={<Icon name="shirt" size={16} />} label={`What to wear on Day ${day.day}: ${line}`} onOpen={onOpen} full>
      {line}
    </Row>
  )
}

function MealRow({ b }: { b: DayBalance }) {
  const meal = (name: string, note: string) => (note ? <span><span className="text-muted">{name}</span> {note}</span> : <span className="text-muted">No {name.toLowerCase()} yet</span>)
  return (
    <Row icon={<Icon name="meal" size={16} />} label={`${b.meals || 'No'} meal${b.meals === 1 ? '' : 's'} planned`}>
      <span className="flex flex-wrap gap-x-3">{meal('Lunch', b.lunchNote)}{meal('Dinner', b.dinnerNote)}</span>
    </Row>
  )
}

function HoursRow({ b }: { b: DayBalance }) {
  const parts = ENUMS.mix.filter((m) => b.minutes[m] > 0)
  if (!parts.length) return null
  return (
    <Row icon={<Icon name="plan" size={16} />} label={parts.map((m) => `${hours(b.minutes[m])} ${m.toLowerCase()}`).join(', ')}>
      <span className="flex flex-wrap gap-x-2 font-semibold tabular-nums">
        {b.estimated && <span className="font-normal text-muted">About</span>}
        {parts.map((m) => <span key={m} style={{ color: mixInk(m) }}>{hours(b.minutes[m])} {m.toLowerCase()}</span>)}
      </span>
      <span aria-hidden className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-line">
        {parts.map((m) => <span key={m} style={{ width: `${Math.min(100, (100 * b.minutes[m]) / DAY_SCALE)}%`, background: MIX_COLOR[m] }} />)}
      </span>
    </Row>
  )
}

/** The list under a day's title. */
export function DayFacts({ trip, day, b, onWear }: { trip: Trip; day: Day; b: DayBalance; onWear: (day: number) => void }) {
  return (
    <ul aria-label={`Day ${day.day} essentials`} className="mx-3 border-t border-line py-1">
      <WeatherRow day={day} />
      <WearRow trip={trip} day={day} onOpen={() => onWear(day.day)} />
      <MealRow b={b} />
      <HoursRow b={b} />
    </ul>
  )
}
