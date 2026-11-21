// The plan, what's booked and what's been spent, and who owes whom. Shared costs split equally.
import { useState } from 'react'
import { settle, spent } from '../../shared/budget'
import { dayLabel } from '../../shared/time'
import type { Expense, Trip } from '../../shared/trip'
import { Icon } from '../components/Icon'
import { Amount } from '../components/Amount'
import { Info } from '../components/Info'
import { fmt, money } from '../../shared/money'
import { byDay, byGroup, costLines, summarise, type Bucket, type CostLine } from '../../shared/spend'
import { localDate } from '../../shared/time'
import { Choice } from '../components/Choice'
import { browserStorage } from '../lib/storage'

export type NewExpense = Record<string, string>


const COLOURS = { booked: 'var(--c-booked)', todo: 'var(--c-todo)', daily: 'var(--c-daily)' } as const
const WORDS = { booked: 'Booked', todo: 'To book', daily: 'Day to day' } as const
type Part = keyof typeof COLOURS

/** One bar split into booked, to book and day to day, each in its own colour. */
function Split({ parts, total, height = 'h-2.5' }: { parts: Record<Part, number>; total: number; height?: string }) {
  return (
    <div className={`flex ${height} gap-0.5 overflow-hidden rounded-full bg-line`} role="img" aria-label={(Object.keys(COLOURS) as Part[]).filter((k) => parts[k]).map((k) => `${WORDS[k]} ${Math.round((parts[k] / (total || 1)) * 100)}%`).join(', ')}>
      {(Object.keys(COLOURS) as Part[]).map((k) => parts[k] > 0 && <div key={k} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${(parts[k] / (total || 1)) * 100}%`, background: COLOURS[k] }} />)}
    </div>
  )
}

function Key({ parts, usd }: { parts: Record<Part, number>; usd: (n: number) => string }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
      {(Object.keys(COLOURS) as Part[]).filter((k) => parts[k] > 0).map((k) => (
        <span key={k} className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: COLOURS[k] }} />{WORDS[k]} {usd(parts[k])}</span>
      ))}
    </p>
  )
}

export type OpenRef = (ref: CostLine['ref']) => void

/** One cost: what it's for, its price, and a tap to open the plan, stay or booking it pays for. */
function Line({ line, sub, usd, onOpen }: { line: CostLine; sub: string; usd: (n: number) => string; onOpen: OpenRef }) {
  const opens = line.ref.type !== 'extra'
  const body = (
    <>
      <span className={`size-3 shrink-0 rounded-full border-2 ${line.state === 'todo' ? 'bg-card' : ''}`} style={{ borderColor: COLOURS[line.state], background: line.state === 'todo' ? undefined : COLOURS[line.state] }} />
      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{line.label}</span>{sub && <span className="block truncate text-[12px] font-medium text-muted">{sub}</span>}</span>
      <span className="shrink-0 font-semibold tabular-nums">{usd(Math.round(line.home))}</span>
    </>
  )
  return (
    <li className="flex items-center border-b border-line/60 last:border-b-0">
      {opens ? (
        <button onClick={() => onOpen(line.ref)} aria-label={`${line.label}, ${usd(Math.round(line.home))}, ${WORDS[line.state].toLowerCase()}. Open`} className="press flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2 pr-1 text-left">{body}</button>
      ) : (
        <div className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2 pr-1">{body}</div>
      )}
      {line.link ? (
        <a href={line.link} target="_blank" rel="noreferrer" aria-label={`Open the booking site for ${line.label}`} className="press -mr-1 flex size-11 shrink-0 items-center justify-center text-teal"><Icon name="link" size={17} /></a>
      ) : <span className="w-2 shrink-0" />}
    </li>
  )
}

function Row({ bucket, people, usd, view, onOpen }: { bucket: Bucket; people: number; usd: (n: number) => string; view: string; onOpen: OpenRef }) {
  // Items show from the start: the point of this page is seeing what each dollar is for.
  const [open, setOpen] = useState(true)
  const sub = (l: CostLine) => view === 'group' ? (l.day === null ? 'Before the trip' : `Day ${l.day}`) : l.group
  return (
    <li className="border-b-2 border-dashed border-line last:border-b-0">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`${bucket.label}, ${usd(bucket.total)}. ${open ? 'Hide' : 'Show'} items`} className="press grid w-full grid-cols-[minmax(0,1fr)] gap-1.5 px-3.5 py-2.5 text-left">
        <span className="flex items-baseline justify-between gap-3">
          <span className="flex min-w-0 items-center gap-1.5"><span className={`shrink-0 text-muted transition-transform ${open ? '' : '-rotate-90'}`}><Icon name="chevron" size={18} /></span><span className="min-w-0"><span className="block font-semibold">{bucket.label}</span>{bucket.hint && <span className="block truncate text-[13px] font-medium text-muted">{bucket.hint}</span>}</span></span>
          <span className="shrink-0 text-right"><span className="block font-bold tabular-nums">{usd(bucket.total)}</span>{people > 1 && <span className="block text-[12px] font-medium text-muted tabular-nums">{usd(Math.round(bucket.total / people))} each</span>}</span>
        </span>
        <Split parts={bucket} total={bucket.total} height="h-2" />
      </button>
      {open && (
        <ul className="mx-3.5 mb-2.5 rounded-xl bg-paper px-3">
          {[...bucket.lines].sort((a, b) => (a.day ?? -1) - (b.day ?? -1) || b.home - a.home).map((l) => <Line key={l.id} line={l} sub={sub(l)} usd={usd} onOpen={onOpen} />)}
        </ul>
      )}
    </li>
  )
}

const VIEW_KEY = 'moneyView'

export function Money({ trip, now, onLog, onDelete, onOpen }: { trip: Trip; now: number; onLog: () => void; onDelete: (e: Expense) => void; onOpen: OpenRef }) {
  const usd = (n: number) => fmt(n, trip.homeCurrency)
  const { lines, unpriced, optional } = costLines(trip)
  const total = summarise(trip, lines, localDate(now, trip.timeZone))
  const out = spent(trip)
  const even = settle(trip)
  const expenses = [...trip.expenses].reverse()
  const people = Math.max(trip.travellers.length, 1)
  const [view, setView] = useState(() => browserStorage()?.getItem(VIEW_KEY) ?? 'group')
  const [showUnpriced, setShowUnpriced] = useState(false)
  const buckets = view === 'day' ? byDay(trip, lines) : byGroup(lines)
  return (
    <main className="pt-safe scroller h-full">
      <div className="grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-3.5 px-(--gutter) pb-36 md:pb-8">
        <header className="pt-3">
          <h1 className="text-[30px] leading-tight font-extrabold tracking-tight">Money</h1>
        </header>

        <section aria-label="The plan" className="shadow-card grid gap-2.5 rounded-card bg-card px-4 py-3">
          <p className="flex items-baseline justify-between gap-3">
            <span><span className="font-display block text-[30px] leading-none font-extrabold tracking-tight">{usd(total.total)}</span><span className="text-sm font-semibold text-muted">{money(trip, total.total, trip.homeCurrency).sub} for the plan</span></span>
            {people > 1 && <span className="text-right"><span className="block text-lg font-bold tabular-nums">{usd(total.perPerson)}</span><span className="text-sm font-semibold text-muted">each</span></span>}
          </p>
          <Split parts={total} total={total.total} />
          <Key parts={total} usd={usd} />
          {(optional > 0 || unpriced.length > 0 || total.booked > 0 || out.total.home > 0) && (
            <div className="grid gap-1.5 border-t-2 border-dashed border-line pt-2.5 text-sm font-semibold">
              {unpriced.length > 0 && (
                <>
                  <button onClick={() => setShowUnpriced(!showUnpriced)} aria-expanded={showUnpriced} className="press flex items-center gap-2 text-left text-hot"><Icon name="info" size={16} />{unpriced.length === 1 ? '1 thing has no price yet' : `${unpriced.length} things have no price yet`}, so the plan costs more than this</button>
                  {showUnpriced && <ul className="enter ml-6 grid gap-0.5">{unpriced.map((u) => <li key={u.id}><button onClick={() => onOpen(u.ref)} className="press flex min-h-11 items-center gap-1.5 text-left font-semibold text-teal">{u.label}<Icon name="arrow" size={14} /></button></li>)}</ul>}
                </>
              )}
              {optional > 0 && <p className="text-muted">+{usd(optional)} if you add the optional plans</p>}
              {total.booked > 0 && (
                <p className="flex items-center gap-1">{usd(total.refundable)} of {usd(total.booked)} booked is refundable today<Info label="About refunds">Counts bookings whose free-cancellation date hasn't passed. Bookings with no free-cancel date saved count as not refundable; add the date when you book.</Info></p>
              )}
              {out.total.home > 0 && <p className="text-muted">Spent so far {usd(Math.round(out.total.home))}</p>}
            </div>
          )}
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-hand px-1 text-teal">Where it goes</h2>
          <div className="w-56"><Choice label="Show by" hideLabel value={view} onChange={(v) => { setView(v); browserStorage()?.setItem(VIEW_KEY, v) }} options={[{ value: 'group', label: 'By group' }, { value: 'day', label: 'By day' }]} /></div>
        </div>
        <ul aria-label="Where it goes" className="shadow-card -mt-2 rounded-card bg-card">
          {buckets.map((b) => <Row key={`${view}-${b.key}`} bucket={b} people={people} usd={usd} view={view} onOpen={onOpen} />)}
        </ul>

        <button onClick={onLog} className="press min-h-11 w-full rounded-xl bg-hot font-bold text-white md:max-w-xs">Log spending</button>

        {expenses.length > 0 && (
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3.5 lg:grid-cols-2">
            <section aria-label="Even up" className="shadow-card rounded-card bg-card px-4 py-3">
              <h2 className="font-hand flex items-center justify-between text-teal">Even up<Info label="How evening up works">Shared costs are split equally between you. Spending logged by each person counts toward what they paid.</Info></h2>
              <p className="mt-1 text-lg font-extrabold">{even.owes ? <>{even.owes.from} owes {even.owes.to} <Amount trip={trip} amount={even.owes.local} /></> : 'You are even'}</p>
              <p className="mt-1 text-sm font-semibold text-muted">{even.paid.map((p) => `${p.name} paid ${money(trip, p.local).main}`).join(', ')}</p>
            </section>
            <section aria-label="Spending">
              <h2 className="font-hand mb-1 px-1 text-teal">Spending</h2>
              <ul className="shadow-card rounded-card bg-card">
                {expenses.map((e) => (
                  <li key={e.id} data-row={e.id} className="flex items-center justify-between gap-3 border-b-2 border-dashed border-line px-3.5 py-1.5 last:border-b-0">
                    <div className="min-w-0"><p className="truncate font-semibold">{e.description}</p><p className="text-[13px] font-semibold text-muted">{e.date ? dayLabel(e.date) : ''}, {e.category}{e.paidBy ? `, ${e.paidBy}` : ''}</p></div>
                    <Amount trip={trip} amount={e.amount ?? 0} currency={e.currency} className="ml-auto shrink-0 text-right font-bold" />
                    <button onClick={() => onDelete(e)} aria-label={`Delete ${e.description}`} className="press -mr-2 flex size-11 shrink-0 items-center justify-center text-muted"><Icon name="close" size={16} /></button>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </div>
    </main>
  )
}
