// The plan, what's booked and what's been spent, and who owes whom. Shared costs split equally.
import { useState } from 'react'
import { computeBudget, settle, spent, type BudgetLine } from '../../shared/budget'
import { ENUMS } from '../../shared/format'
import { dayLabel, localDate } from '../../shared/time'
import type { Expense, Trip } from '../../shared/trip'
import { Icon } from '../components/Icon'
import { Amount } from '../components/Amount'
import { Info } from '../components/Info'
import { money, moneyLine } from '../../shared/money'
const TOP = 4

export type NewExpense = Record<string, string>

const field = 'mt-1 min-h-12 w-full rounded-2xl border-2 border-line bg-paper px-3 text-base font-medium text-ink'

/** The whole budget in one card: what's planned, one bar for how much is booked, and what's spent. */
function Summary({ trip, planned, booked, spentLine }: { trip: Trip; planned: BudgetLine; booked: BudgetLine; spentLine: BudgetLine }) {
  const share = planned.home ? Math.min(booked.home / planned.home, 1) : 0
  return (
    <section aria-label="Budget" className="shadow-card rounded-card bg-card px-5 py-4">
      <p className="flex items-baseline justify-between gap-3">
        <span className="font-display text-[34px] leading-none font-extrabold tracking-tight">{moneyLine(trip, planned).main}</span>
        <span className="text-sm font-semibold text-muted">planned</span>
      </p>
      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-label="Booked of planned" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
        <div className="h-full rounded-full bg-teal transition-[width] duration-500" style={{ width: `${Math.max(share * 100, share ? 2 : 0)}%` }} />
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 text-sm font-semibold">
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-teal" />Booked {moneyLine(trip, booked).main}</span>
        <span className="flex items-center gap-1.5 text-muted"><span className="size-2.5 rounded-full bg-sun" />Spent {moneyLine(trip, spentLine).main}</span>
      </p>
    </section>
  )
}

function AddExpense({ trip, who, now, onAdd }: { trip: Trip; who: string; now: number; onAdd: (e: NewExpense) => void }) {
  const [open, setOpen] = useState(false)
  if (!open) return <button onClick={() => setOpen(true)} className="press min-h-12 w-full rounded-2xl bg-hot font-bold text-white">Log spending</button>
  return (
    <form
      aria-label="Log spending"
      className="shadow-card grid gap-3 rounded-card bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault()
        onAdd(Object.fromEntries(new FormData(e.currentTarget)) as NewExpense)
        setOpen(false)
      }}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-extrabold">Log spending</h2>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="press -mr-2 flex size-11 items-center justify-center"><Icon name="close" size={20} /></button>
      </div>
      <label className="text-sm text-muted">What for<input name="Description" required autoComplete="off" className={field} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm text-muted">Amount<input name="Amount" required type="number" step="any" inputMode="decimal" className={field} /></label>
        <label className="text-sm text-muted">Currency<select name="Currency" defaultValue={trip.localCurrency} className={field}><option>{trip.localCurrency}</option><option>{trip.homeCurrency}</option></select></label>
        <label className="text-sm text-muted">Category<select name="Category" defaultValue="Food" className={field}>{ENUMS.expenseCategory.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="text-sm text-muted">Paid by<select name="Paid by" defaultValue={who} className={field}>{trip.travellers.map((t) => <option key={t}>{t}</option>)}</select></label>
      </div>
      <input type="hidden" name="Date" value={localDate(now, trip.timeZone)} />
      <button className="press min-h-12 rounded-2xl bg-hot font-bold text-white">Save</button>
    </form>
  )
}

export function Money({ trip, who, now, onAdd, onDelete }: { trip: Trip; who: string; now: number; onAdd: (e: NewExpense) => void; onDelete: (e: Expense) => void }) {
  const budget = computeBudget(trip)
  const out = spent(trip)
  const even = settle(trip)
  const lines = [...budget.lines, budget.optional].filter((l) => l.local > 0)
  const expenses = [...trip.expenses].reverse()
  const [allLines, setAllLines] = useState(false)
  return (
    <main className="pt-safe scroller h-full">
      <div className="mx-auto grid max-w-5xl gap-5 px-4 pb-28 md:px-6 md:pb-8">
        <header className="pt-4">
          <h1 className="text-[44px] leading-none font-extrabold tracking-tight">Money</h1>
        </header>
        <Summary trip={trip} planned={budget.total} booked={budget.committed} spentLine={out.total} />
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <section aria-label="Where it goes" className="shadow-card rounded-card bg-card p-4">
            <h2 className="font-hand text-teal">Where it goes</h2>
            <ul className="mt-2 grid gap-3">
              {(allLines ? lines : lines.slice(0, TOP)).map((l) => (
                <li key={l.label}>
                  <p className="flex justify-between gap-3 text-[15px] font-semibold"><span>{l.label}</span><Amount shown={moneyLine(trip, l)} /></p>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-teal" style={{ width: `${Math.max((l.home / (budget.total.home || 1)) * 100, 1)}%` }} /></div>
                </li>
              ))}
            </ul>
            {lines.length > TOP && <button onClick={() => setAllLines(!allLines)} className="press mt-2 min-h-10 text-sm font-bold text-teal">{allLines ? 'Show less' : `Show all ${lines.length}`}</button>}
          </section>
          <div className="grid gap-4">
            <AddExpense trip={trip} who={who} now={now} onAdd={onAdd} />
            <section aria-label="Even up" className="shadow-card rounded-card bg-card p-4">
              <h2 className="font-hand flex items-center justify-between text-teal">Even up<Info label="How evening up works">Shared costs are split equally between you. Spending logged by each person counts toward what they paid.</Info></h2>
              <p className="mt-1 text-lg font-extrabold">{even.owes ? <>{even.owes.from} owes {even.owes.to} <Amount trip={trip} amount={even.owes.local} /></> : 'You are even'}</p>
              <p className="mt-1 text-sm font-semibold text-muted">{even.paid.map((p) => `${p.name} paid ${money(trip, p.local).main}`).join(', ')}</p>
            </section>
            {expenses.length > 0 && (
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
            )}
          </div>
        </div>
      </div>
    </main>
  )
}
