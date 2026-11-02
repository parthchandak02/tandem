// The one place to add something, from any screen.
import { useState } from 'react'
import { ENUMS } from '../../shared/format'
import { localDate } from '../../shared/time'
import type { Trip } from '../../shared/trip'
import { Icon } from './Icon'

type Kind = 'Activity' | 'Spending' | 'Checklist'
const KINDS: Kind[] = ['Activity', 'Spending', 'Checklist']
const field = 'mt-1 min-h-12 w-full rounded-2xl border-2 border-line bg-paper px-3 text-base font-medium text-ink'

export interface AddActions {
  onActivity: (plan: string, day: number) => void
  onSpending: (cells: Record<string, string>) => void
  onChecklist: (task: string, category: string) => void
}

export function AddSheet({ trip, who, now, actions, onClose }: { trip: Trip; who: string; now: number; actions: AddActions; onClose: () => void }) {
  const [kind, setKind] = useState<Kind>('Activity')
  const today = localDate(now, trip.timeZone)
  const startDay = trip.days.find((d) => d.date === today)?.day ?? trip.days[0]?.day ?? 0
  const categories = [...new Set(trip.checklist.map((c) => c.category))]
  return (
    <div className="scrim fixed inset-0 z-40 flex flex-col justify-end bg-black/50 md:justify-center" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Add"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
          if (kind === 'Activity') actions.onActivity(data.Plan.trim(), Number(data.Day))
          if (kind === 'Spending') actions.onSpending({ ...data, Date: today })
          if (kind === 'Checklist') actions.onChecklist(data.Task.trim(), data.Category)
          onClose()
        }}
        className="sheet pb-safe mx-auto grid w-full max-w-xl gap-3 rounded-t-sheet bg-card px-5 pt-4 pb-5 md:rounded-sheet"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-extrabold tracking-tight">Add</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="press -mr-2 flex size-11 items-center justify-center"><Icon name="close" size={20} /></button>
        </div>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-paper p-1">
          {KINDS.map((k) => <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={k === kind} className={`press min-h-10 rounded-lg text-sm font-bold ${k === kind ? 'bg-teal text-on-teal' : 'text-muted'}`}>{k}</button>)}
        </div>
        {kind === 'Activity' && (
          <>
            <label className="text-sm text-muted">What<input autoFocus name="Plan" required autoComplete="off" className={field} /></label>
            <label className="text-sm text-muted">Day<select name="Day" defaultValue={startDay} className={field}>{trip.days.map((d) => <option key={d.id} value={d.day}>Day {d.day}, {d.title}</option>)}</select></label>
          </>
        )}
        {kind === 'Spending' && (
          <>
            <label className="text-sm text-muted">What for<input autoFocus name="Description" required autoComplete="off" className={field} /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm text-muted">Amount<input name="Amount" required type="number" step="any" inputMode="decimal" className={field} /></label>
              <label className="text-sm text-muted">Currency<select name="Currency" defaultValue={trip.localCurrency} className={field}><option>{trip.localCurrency}</option><option>{trip.homeCurrency}</option></select></label>
              <label className="text-sm text-muted">Category<select name="Category" defaultValue="Food" className={field}>{ENUMS.expenseCategory.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label className="text-sm text-muted">Paid by<select name="Paid by" defaultValue={who} className={field}>{trip.travellers.map((t) => <option key={t}>{t}</option>)}</select></label>
            </div>
          </>
        )}
        {kind === 'Checklist' && (
          <>
            <label className="text-sm text-muted">Task<input autoFocus name="Task" required autoComplete="off" className={field} /></label>
            <label className="text-sm text-muted">Category<select name="Category" className={field}>{categories.map((c) => <option key={c}>{c}</option>)}</select></label>
          </>
        )}
        <button className="press min-h-12 rounded-2xl bg-hot font-bold text-white">Add</button>
      </form>
    </div>
  )
}
