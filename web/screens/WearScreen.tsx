// The whole trip's clothes. Days: each day's weather, what to wear in it and why, with what both
// travellers wear shown once. Packing: each bag, grouped like a suitcase. A phone shows one at a
// time; a wide screen shows them side by side.
import { useEffect, useState } from 'react'
import { dayLabel, localDate } from '../../shared/time'
import type { Day, Trip } from '../../shared/trip'
import { tempsIn } from '../../shared/weather'
import type { Wear } from '../../shared/people'
import { kindOf, splitShared, typeOf, wearing, type WearKind } from '../../shared/wear'
import { Choice } from '../components/Choice'
import { ClothesIcon, Icon } from '../components/Icon'
import { Info } from '../components/Info'
import { Packing, type PackActions } from '../components/Packing'
import { useTripWear } from '../components/Wear'
import { WeatherRows } from '../components/Weather'
import { usePeople } from '../lib/people'
import { useTripWeather } from '../lib/weather'

type Row = { who: string; pieces: string[]; picked: boolean }

/** Kinds that set a day apart, so they lead and stand out; everyday clothes sit quieter. */
const STANDOUT: WearKind[] = ['jacket', 'swim', 'smart', 'layer', 'hat']
const byStandout = (pieces: string[]) => [...pieces].sort((a, b) => Number(!STANDOUT.includes(kindOf(a))) - Number(!STANDOUT.includes(kindOf(b))))

function Piece({ piece, cut }: { piece: string; cut?: Wear['cut'] }) {
  const kind = kindOf(piece)
  const standout = STANDOUT.includes(kind)
  return (
    <li className={`inline-flex min-h-8 items-center gap-1.5 rounded-full bg-paper px-2.5 py-1 text-[13px] leading-tight font-semibold ${standout ? 'text-ink' : 'text-ink/75'}`}>
      <span className={`shrink-0 ${standout ? 'text-teal' : ''}`}><ClothesIcon type={typeOf(piece, cut) ?? 'tee'} /></span>
      {piece}
    </li>
  )
}

function Line({ name, pieces, cut }: { name: string; pieces: string[]; cut?: Wear['cut'] }) {
  return (
    <span className="grid grid-cols-[3rem_minmax(0,1fr)] items-start gap-1.5">
      <span className="flex min-h-8 items-center truncate text-[13px] font-bold">{name}</span>
      <ul className="flex flex-wrap gap-1.5">{byStandout(pieces).map((p) => <Piece key={p} piece={p} cut={cut} />)}</ul>
    </span>
  )
}

type DayWear = { day: Day; rows: Row[]; why: string[] }

function DayCard({ day, rows, why, today, onOpen }: DayWear & { today: boolean; onOpen: (day: number) => void }) {
  const { shared, own } = splitShared(rows)
  const { unit } = useTripWeather()
  const [people] = usePeople()
  const suggested = rows.every((r) => !r.picked)
  return (
    <li data-day={day.day}>
      <button onClick={() => onOpen(day.day)} aria-label={`Day ${day.day}, ${day.title}: what to wear`} className={`press shadow-card grid w-full gap-2.5 rounded-card bg-card p-4 text-left ${today ? 'border-2 border-teal' : 'card-edge'}`}>
        <span className="flex items-center gap-3">
          <span className="font-display min-w-9 shrink-0 text-center text-[30px] leading-none font-bold tabular-nums">{day.day}</span>
          <span className="min-w-0 flex-1">
            <span className={`block truncate leading-snug font-bold ${today ? 'text-[18px]' : 'text-[16px]'}`}>{day.title}</span>
            <span className="block text-[13px] font-semibold text-muted">{dayLabel(day.date)}{suggested && ' · Suggested'}</span>
          </span>
          <span className="shrink-0 -rotate-90 text-muted"><Icon name="chevron" size={16} /></span>
        </span>
        <WeatherRows date={day.date} />
        {why.map((w) => <span key={w} className="block text-[14px] leading-snug font-medium">{tempsIn(w, unit)}</span>)}
        {rows.every((r) => !r.pieces.length) ? (
          <span className="text-sm font-semibold text-muted">Nothing yet</span>
        ) : (
          <span className="grid gap-2">
            {shared.length > 0 && <Line name="Both" pieces={shared} />}
            {own.filter((o) => o.pieces.length).map((o) => <Line key={o.who} name={o.who} pieces={o.pieces} cut={people.find((p) => p.name === o.who)?.wear.cut} />)}
          </span>
        )}
      </button>
    </li>
  )
}

const PACK_HASH = 'Wear/Packing'
type Part = 'Days' | 'Packing'
const partFromHash = (): Part => (location.hash.slice(1) === PACK_HASH ? 'Packing' : 'Days')

export function WearScreen({ trip, who, now, onOpen, pack }: { trip: Trip; who: string; now: number; onOpen: (day: number) => void; pack: PackActions }) {
  const [part, setPart] = useState<Part>(partFromHash)
  // The part lives in the address, so a link from To do or search opens the packing list.
  useEffect(() => {
    const go = () => { if (location.hash.slice(1).split('/')[0] === 'Wear') setPart(partFromHash()) }
    addEventListener('hashchange', go)
    return () => removeEventListener('hashchange', go)
  }, [])
  const all = useTripWear(trip).map(({ day, wear }): DayWear => ({
    day,
    rows: wear.map(({ who: name, s }): Row => ({ who: name, ...wearing(trip.outfits, day.day, name, s.pieces) })),
    why: [...new Set(trip.outfits.filter((o) => o.day === day.day && o.pieces.length && o.notes).map((o) => o.notes))],
  }))
  const todayDate = localDate(now, trip.timeZone)
  const today = all.find((d) => d.day.date === todayDate)
  return (
    <main className="pt-safe scroller h-full">
      <div className="grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-4 px-(--gutter) pb-36 md:grid-cols-[minmax(0,1fr)_24rem] md:items-start md:pb-8">
        <header className="grid gap-3 pt-3 md:col-span-2">
          <h1 className="text-[30px] leading-tight font-extrabold tracking-tight">Wear</h1>
          <div className="md:hidden"><Choice label="Show" hideLabel value={part} onChange={(p) => { location.hash = p === 'Packing' ? PACK_HASH : 'Wear' }} options={[{ value: 'Days', label: 'Day by day' }, { value: 'Packing', label: 'Packing' }]} /></div>
        </header>
        <div className={`gap-4 md:grid ${part === 'Days' ? 'grid' : 'hidden'}`}>
          {today && (
            <section aria-label="Today" className="grid gap-1.5">
              <h2 className="font-hand px-1 text-teal">Today</h2>
              <ul><DayCard {...today} today onOpen={onOpen} /></ul>
            </section>
          )}
          <section aria-label="Days" className="grid gap-1.5">
            <h2 className="font-hand flex items-center gap-1 px-1 text-teal">{today ? 'Other days' : 'Days'}<Info label="About the days">Days marked Suggested are worked out from the plans and the weather. The rest are your own picks. Tap a day to change it.</Info></h2>
            <ul className="grid gap-3 xl:block xl:columns-2 xl:gap-3 xl:[&>li]:mb-3 xl:[&>li]:break-inside-avoid">{all.filter((d) => d !== today).map((d) => <DayCard key={d.day.id} {...d} today={false} onOpen={onOpen} />)}</ul>
          </section>
        </div>
        <div className={`md:block ${part === 'Packing' ? '' : 'hidden'}`}><Packing trip={trip} who={who} days={all.map((d) => d.rows)} actions={pack} /></div>
      </div>
    </main>
  )
}
