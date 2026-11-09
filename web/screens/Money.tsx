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

function Line({ line, showDay, usd }: { line: CostLine; showDay: boolean; usd: (n: number) => string }) {
  return (
    <li className="flex items-center gap-3 py-2">
      <span className={`size-3 shrink-0 rounded-full border-2 ${line.state === 'todo' ? 'bg-card' : ''}`} style={{ borderColor: COLOURS[line.state], background: line.state === 'todo' ? undefined : COLOURS[line.state] }} />
      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{line.label}</span>{showDay && line.day !== null && <span className="block text-[12px] font-medium text-muted">Day {line.day}</span>}</span>
      <span className="shrink-0 font-semibold tabular-nums">{usd(Math.round(line.home))}</span>
    </li>
  )
}

function Row({ bucket, people, usd, showDay }: { bucket: Bucket; people: number; usd: (n: number) => string; showDay: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <li className="border-b-2 border-dashed border-line last:border-b-0">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="press grid w-full grid-cols-[minmax(0,1fr)] gap-2 px-4 py-3 text-left">
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0"><span className="block font-semibold">{bucket.label}</span>{bucket.hint && <span className="block truncate text-[13px] font-medium text-muted">{bucket.hint}</span>}</span>
          <span className="shrink-0 text-right"><span className="block font-bold tabular-nums">{usd(bucket.total)}</span>{people > 1 && <span className="block text-[12px] font-medium text-muted tabular-nums">{usd(Math.round(bucket.total / people))} each</span>}</span>
        </span>
        <Split parts={bucket} total={bucket.total} height="h-2" />
      </button>
      {open && (
        <ul className="enter mx-4 mb-3 rounded-xl bg-paper px-3">
          {[...bucket.lines].sort((a, b) => b.home - a.home).map((l) => <Line key={l.id} line={l} showDay={showDay} usd={usd} />)}
        </ul>
      )}
    </li>
  )
}

const VIEW_KEY = 'moneyView'

export function Money({ trip, now, onLog, onDelete }: { trip: Trip; now: number; onLog: () => void; onDelete: (e: Expense) => void }) {
  const usd = (n: number) => fmt(n, trip.homeCurrency)
  const { lines, unpriced, optional } = costLines(trip)
  const total = summarise(trip, lines, localDate(now, trip.timeZone))
  const out = spent(trip)
  const even = settle(trip)
  const expenses = [...trip.expenses].reverse()
  const people = Math.max(trip.travellers.length, 1)
  const [view, setView] = useState(() => localStorage.getItem(VIEW_KEY) ?? 'group')
  const [showUnpriced, setShowUnpriced] = useState(false)
  const buckets = view === 'day' ? byDay(trip, lines) : byGroup(lines)
  return (
    <main className="pt-safe scroller h-full">
      <div className="mx-auto grid max-w-5xl gap-5 px-4 pb-28 md:px-6 md:pb-8">
        <header className="pt-4">
          <h1 className="text-[44px] leading-none font-extrabold tracking-tight">Money</h1>
        </header>

        <section aria-label="The plan" className="shadow-card grid gap-3 rounded-card bg-card px-5 py-4">
          <p className="flex items-baseline justify-between gap-3">
            <span><span className="font-display block text-[36px] leading-none font-extrabold tracking-tight">{usd(total.total)}</span><span className="text-sm font-semibold text-muted">{money(trip, total.total, trip.homeCurrency).sub} for the plan</span></span>
            {people > 1 && <span className="text-right"><span className="block text-lg font-bold tabular-nums">{usd(total.perPerson)}</span><span className="text-sm font-semibold text-muted">each</span></span>}
          </p>
          <Split parts={total} total={total.total} />
          <Key parts={total} usd={usd} />
          {(optional > 0 || unpriced.length > 0 || total.booked > 0 || out.total.home > 0) && (
            <div className="grid gap-1.5 border-t-2 border-dashed border-line pt-3 text-sm font-semibold">
              {unpriced.length > 0 && (
                <>
                  <button onClick={() => setShowUnpriced(!showUnpriced)} aria-expanded={showUnpriced} className="press flex items-center gap-2 text-left text-hot"><Icon name="info" size={16} />{unpriced.length === 1 ? '1 thing has no price yet' : `${unpriced.length} things have no price yet`}, so the plan costs more than this</button>
                  {showUnpriced && <ul className="enter ml-6 list-disc pl-4 font-medium text-muted">{unpriced.map((u) => <li key={u.id}>{u.label}</li>)}</ul>}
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
          <div className="w-56"><Choice label="Show by" hideLabel value={view} onChange={(v) => { setView(v); localStorage.setItem(VIEW_KEY, v) }} options={[{ value: 'group', label: 'By group' }, { value: 'day', label: 'By day' }]} /></div>
        </div>
        <ul aria-label="Where it goes" className="shadow-card -mt-3 rounded-card bg-card">
          {buckets.map((b) => <Row key={b.key} bucket={b} people={people} usd={usd} showDay={view === 'group'} />)}
        </ul>

        <button onClick={onLog} className="press min-h-12 w-full rounded-2xl bg-hot font-bold text-white">Log spending</button>

        {expenses.length > 0 && (
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <section aria-label="Even up" className="shadow-card rounded-card bg-card p-4">
              <h2 className="font-hand flex items-center justify-between text-teal">Even up<Info label="How evening up works">Shared costs are split equally between you. Spending logged by each person counts toward what they paid.</Info></h2>
              <p className="mt-1 text-lg font-extrabold">{even.owes ? <>{even.owes.from} owes {even.owes.to} <Amount trip={trip} amount={even.owes.local} /></> : 'You are even'}</p>
              <p className="mt-1 text-sm font-semibold text-muted">{even.paid.map((p) => `${p.name} paid ${money(trip, p.local).main}`).join(', ')}</p>
            </section>
            <section aria-label="Spending">
              <h2 className="font-hand mb-1 px-1 text-teal">Spending</h2>
              <ul className="shadow-card rounded-card bg-card">
                {expenses.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 border-b-2 border-dashed border-line px-4 py-3 last:border-b-0">
                    <div className="min-w-0"><p className="truncate font-semibold">{e.description}</p><p className="text-[13px] font-semibold text-muted">{e.date ? dayLabel(e.date) : ''}, {e.category}{e.paidBy ? `, ${e.paidBy}` : ''}</p></div>
                    <Amount trip={trip} amount={e.amount ?? 0} currency={e.currency} className="ml-auto shrink-0 text-right font-bold" />
                    <button onClick={() => onDelete(e)} aria-label={`Delete ${e.description}`} className="press -mr-2 flex size-10 shrink-0 items-center justify-center text-muted"><Icon name="close" size={16} /></button>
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
