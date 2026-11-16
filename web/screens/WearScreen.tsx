// The whole trip's clothes: each day once, with what both travellers wear shown once and only
// the differences called out per person, then a packing list grouped like a suitcase.
// Own picks are filled; suggestions are light, the same as in the day's sheet.
import { useState } from 'react'
import { dayLabel, localDate } from '../../shared/time'
import type { Day, Trip } from '../../shared/trip'
import { kindOf, packGroups, packingList, runs, splitShared, wearing, type WearKind } from '../../shared/wear'
import { Choice } from '../components/Choice'
import { Icon } from '../components/Icon'
import { Info } from '../components/Info'
import { PackTick } from '../components/ItemRow'
import { Progress } from '../components/Progress'
import { Sheet } from '../components/Sheet'
import { HintTag, KIND_ICON, useTripWear } from '../components/Wear'
import { usePacked } from '../lib/packed'

type Row = { who: string; pieces: string[]; picked: boolean }

/** Kinds that set a day apart, so they lead and stand out; everyday clothes sit quieter. */
const STANDOUT: WearKind[] = ['jacket', 'swim', 'smart', 'layer', 'hat']
const byStandout = (pieces: string[]) => [...pieces].sort((a, b) => Number(!STANDOUT.includes(kindOf(a))) - Number(!STANDOUT.includes(kindOf(b))))

function Chip({ piece, picked }: { piece: string; picked: boolean }) {
  const kind = kindOf(piece)
  const standout = STANDOUT.includes(kind)
  return (
    <li className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] leading-tight font-semibold ${picked ? 'bg-teal text-on-teal' : standout ? 'bg-paper text-ink' : 'bg-paper text-ink/75'}`}>
      <span className={`shrink-0 ${picked ? '' : standout ? 'text-teal' : ''}`}><Icon name={KIND_ICON[kind]} size={15} /></span>
      {piece}
    </li>
  )
}

/** Who a line is for, in a word: Both, or a name. */
function Who({ names }: { names: string[] }) {
  return <span className="flex min-h-8 items-center truncate text-[13px] font-bold">{names.length > 1 ? 'Both' : names[0]}</span>
}

function Line({ names, pieces, picked }: { names: string[]; pieces: string[]; picked: boolean }) {
  return (
    <span className="grid grid-cols-[3rem_minmax(0,1fr)] items-start gap-1.5">
      <Who names={names} />
      <ul className="flex flex-wrap gap-1.5">{byStandout(pieces).map((p) => <Chip key={p} piece={p} picked={picked} />)}</ul>
    </span>
  )
}

type DayWear = { day: Day; hint: string; rows: Row[] }

function DayCard({ run, today, onOpen }: { run: DayWear[]; today: boolean; onOpen: (day: number) => void }) {
  const [pick, setPick] = useState(false)
  const { day, hint, rows } = run[0]
  const end = run[run.length - 1].day
  const many = run.length > 1
  const { shared, own } = splitShared(rows)
  const everyone = rows.map((r) => r.who)
  const empty = rows.every((r) => !r.pieces.length)
  return (
    <li data-day={day.day}>
      <button onClick={() => many ? setPick(true) : onOpen(day.day)} aria-label={many ? `Days ${day.day} to ${end.day}: what to wear` : `Day ${day.day}, ${day.title}: what to wear`} className={`press shadow-card grid w-full gap-3 rounded-card bg-card p-4 text-left ${today ? 'border-2 border-teal' : 'card-edge'}`}>
        <span className="flex items-center gap-3">
          <span className="font-display flex min-w-9 shrink-0 items-baseline justify-center gap-1 leading-none font-bold tabular-nums">
            <span className="text-[30px]">{day.day}</span>
            {many && <span className="text-[18px] text-muted">to {end.day}</span>}
          </span>
          <span className="min-w-0 flex-1">
            <span className={`block truncate leading-snug font-bold ${today ? 'text-[18px]' : 'text-[16px]'}`}>{many ? run.map((d) => d.day.title).join(', ') : day.title}</span>
            <span className="flex items-center gap-1.5 text-[13px] font-semibold text-muted">
              {many ? `${dayLabel(day.date)} to ${dayLabel(end.date)}` : dayLabel(day.date)}
            </span>
          </span>
          <HintTag hint={hint} />
        </span>
        {empty ? (
          <span className="text-sm font-semibold text-muted">Nothing yet</span>
        ) : (
          <span className="grid gap-2.5">
            {shared.length > 0 && <Line names={everyone} pieces={shared} picked={rows.every((r) => r.picked)} />}
            {own.filter((o) => o.pieces.length).map((o) => <Line key={o.who} names={[o.who]} pieces={o.pieces} picked={rows.find((r) => r.who === o.who)!.picked} />)}
          </span>
        )}
      </button>
      {pick && (
        <Sheet title="Which day?" onClose={() => setPick(false)}>
          <ul className="grid gap-1">
            {run.map((d) => (
              <li key={d.day.id}>
                <button type="button" onClick={() => { setPick(false); onOpen(d.day.day) }} className="press flex min-h-11 w-full items-center gap-3 rounded-2xl px-2 text-left">
                  <span className="font-display w-8 shrink-0 text-center text-[22px] leading-none font-bold tabular-nums">{d.day.day}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold">{d.day.title}</span>
                    <span className="block text-[13px] font-semibold text-muted">{dayLabel(d.day.date)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </li>
  )
}

type Pack = { packFor: string; setPackFor: (who: string) => void; packed: string[]; toggle: (piece: string) => void; list: { piece: string; days: number }[]; done: number }

function usePacking(trip: Trip, all: { rows: Row[] }[]): Pack {
  const [packFor, setPackFor] = useState(trip.travellers[0] ?? '')
  const [packed, toggle] = usePacked(trip.id, packFor)
  const list = packingList(all.map((d) => ({ pieces: d.rows.find((r) => r.who === packFor)?.pieces ?? [] })))
  return { packFor, setPackFor, packed, toggle, list, done: list.filter((p) => packed.includes(p.piece)).length }
}

function Packing({ trip, all, pack }: { trip: Trip; all: unknown[]; pack: Pack }) {
  const { packFor, setPackFor, packed, toggle, list, done } = pack
  return (
    <section id="packing" aria-label="Packing list" className="scroll-mt-4 shadow-card grid gap-3 rounded-card bg-card p-4 md:sticky md:top-3">
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <Icon name="shirt" size={19} />Packing list
        <Info label="About the packing list">Everything each of you wears on the trip, from the days above. Ticks stay on this phone.</Info>
      </h2>
      {trip.travellers.length > 1 && <Choice label="Whose list" hideLabel value={packFor} onChange={setPackFor} options={trip.travellers.map((t) => ({ value: t, label: t }))} />}
      <Progress done={done} total={list.length} label={done === list.length && list.length ? 'All packed' : `${done} of ${list.length} packed`} />
      {packGroups(list).map((g) => (
        <div key={g.label} className="grid gap-0.5">
          <h3 className="font-hand flex items-center gap-1.5 text-muted">
            <Icon name={KIND_ICON[g.kind]} size={15} />{g.label}<span className="tabular-nums">{g.items.length}</span>
          </h3>
          <ul>
            {g.items.map((p) => {
              const on = packed.includes(p.piece)
              return (
                <li key={p.piece} className="-ml-3 flex min-h-11 items-stretch">
                  <PackTick packed={on} label={p.piece} onTick={() => toggle(p.piece)} />
                  <span className={`min-w-0 flex-1 self-center text-[15px] leading-snug font-semibold ${on ? 'text-muted line-through decoration-2' : ''}`}>{p.piece}</span>
                  <span className="shrink-0 self-center pl-2 text-[13px] font-semibold text-muted tabular-nums">{p.days === all.length ? 'All days' : `${p.days} day${p.days > 1 ? 's' : ''}`}</span>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </section>
  )
}

export function WearScreen({ trip, now, onOpen, mapLink = false }: { trip: Trip; now: number; onOpen: (day: number) => void; mapLink?: boolean }) {
  const all = useTripWear(trip).map(({ day, wear }) => ({
    day,
    hint: wear[0]?.s.hint ?? '',
    rows: wear.map(({ who, s }): Row => ({ who, ...wearing(trip.outfits, day.day, who, s.pieces) })),
  }))
  const todayDate = localDate(now, trip.timeZone)
  const today = all.find((d) => d.day.date === todayDate)
  const pack = usePacking(trip, all)
  const card = (run: DayWear[], isToday = false) => <DayCard key={run[0].day.id} run={run} today={isToday} onOpen={onOpen} />
  return (
    <main className="pt-safe scroller h-full">
      <div className="grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-4 px-(--gutter) pb-36 md:grid-cols-[minmax(0,1fr)_22rem] md:items-start md:pb-8">
        <header className="grid gap-3 pt-3 md:col-span-2">
          <h1 className="text-[30px] leading-tight font-extrabold tracking-tight">Wear</h1>
          {/* Nothing floats over the days here: the way back to the map sits in the header. */}
          {(pack.list.length > 0 || mapLink) && (
            <div className="flex gap-2 md:hidden">
              {pack.list.length > 0 && (
                <button onClick={() => document.getElementById('packing')?.scrollIntoView({ behavior: 'smooth' })} className="press flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-full border-2 border-line bg-card px-4 text-sm font-bold">
                  <Icon name="shirt" size={17} />Packing list
                  <span className="ml-auto truncate font-semibold text-muted tabular-nums">{pack.done} of {pack.list.length} packed</span>
                  <Icon name="chevron" size={16} />
                </button>
              )}
              {mapLink && <a href="#Map" aria-label="Back to map" className="press flex size-11 shrink-0 items-center justify-center rounded-full border-2 border-line bg-card"><Icon name="map" size={18} /></a>}
            </div>
          )}
          {mapLink && <a href="#Map" className="press hidden min-h-11 items-center gap-1.5 self-start rounded-full border-2 border-line bg-card px-4 text-sm font-bold md:flex"><Icon name="map" size={17} />Back to map</a>}
        </header>
        <div className="grid gap-4">
          {today && (
            <section aria-label="Today" className="grid gap-1.5">
              <h2 className="font-hand px-1 text-teal">Today</h2>
              <ul>{card([today], true)}</ul>
            </section>
          )}
          <section aria-label="Days" className="grid gap-1.5">
            <h2 className="font-hand flex items-center gap-1 px-1 text-teal">{today ? 'Other days' : 'Days'}<Info label="About the days">Suggestions come from each day's plans and weather. Light chips are suggestions, filled chips are your own picks. Tap a day to change it.</Info></h2>
            <ul className="grid gap-3 xl:block xl:columns-2 xl:gap-3 xl:[&>li]:mb-3 xl:[&>li]:break-inside-avoid">{runs(all.filter((d) => d !== today)).map((r) => card(r))}</ul>
          </section>
        </div>
        <Packing trip={trip} all={all} pack={pack} />
      </div>
    </main>
  )
}
