// The one place to add something, from any screen.
import { useState } from 'react'
import { checklistCategories } from '../../shared/checklist'
import { ENUMS } from '../../shared/format'
import { localDate } from '../../shared/time'
import type { Trip } from '../../shared/trip'
import { Icon } from './Icon'
import { Choice, dayOptions } from './Choice'
import { dayLabel } from '../../shared/time'

export type Kind = 'Activity' | 'Spending' | 'Checklist'
const KINDS: Kind[] = ['Activity', 'Spending', 'Checklist']
const field = 'mt-1 min-h-12 w-full rounded-2xl border-2 border-line bg-paper px-3 text-base font-medium text-ink'

export interface AddActions {
  onActivity: (plan: string, day: number, optional: boolean) => void
  onSpending: (cells: Record<string, string>) => void
  onChecklist: (task: string, category: string) => void
}

export function AddSheet({ trip, who, now, actions, onClose, start = 'Activity' }: { trip: Trip; who: string; now: number; actions: AddActions; onClose: () => void; start?: Kind }) {
  const [kind, setKind] = useState<Kind>(start)
  const today = localDate(now, trip.timeZone)
  const startDay = trip.days.find((d) => d.date === today)?.day ?? trip.days[0]?.day ?? 0
  const categories = checklistCategories(trip.checklist.map((c) => c.category))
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
          if (kind === 'Activity') actions.onActivity(data.Plan.trim(), Number(data.Day), data.Where === 'Optional')
          if (kind === 'Spending') actions.onSpending({ ...data, Date: today })
          if (kind === 'Checklist') actions.onChecklist(data.Task.trim(), data.Category || categories[0])
          onClose()
        }}
        className="sheet pb-safe mx-auto grid w-full max-w-xl gap-2.5 rounded-t-sheet bg-card px-4 pt-2.5 pb-4 md:rounded-sheet md:px-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-extrabold tracking-tight">Add</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="press -mr-2 flex size-11 items-center justify-center"><Icon name="close" size={20} /></button>
        </div>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-paper p-1">
          {KINDS.map((k) => <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={k === kind} className={`press min-h-11 rounded-lg text-sm font-bold ${k === kind ? 'bg-teal text-on-teal' : 'text-muted'}`}>{k}</button>)}
        </div>
        {kind === 'Activity' && (
          <>
            <label className="text-sm text-muted">What<input autoFocus name="Plan" required autoComplete="off" className={field} /></label>
            <Choice label="Day" name="Day" defaultValue={String(startDay)} options={dayOptions(trip.days, dayLabel)} />
            <Choice label="Where it goes" name="Where" variant="segment" defaultValue="Timeline" options={[{ value: 'Timeline', label: 'On the timeline' }, { value: 'Optional', label: 'Optional' }]} />
          </>
        )}
        {kind === 'Spending' && (
          <>
            <label className="text-sm text-muted">What for<input autoFocus name="Description" required autoComplete="off" className={field} /></label>
            <div className="grid grid-cols-2 items-end gap-3">
              <label className="text-sm text-muted">Amount<input name="Amount" required type="number" step="any" inputMode="decimal" className={field} /></label>
              <Choice label="Currency" name="Currency" defaultValue={trip.localCurrency} options={[trip.localCurrency, trip.homeCurrency].map((c) => ({ value: c, label: c }))} />
            </div>
            <Choice label="Category" name="Category" defaultValue="Food" options={ENUMS.expenseCategory.map((c) => ({ value: c, label: c }))} />
            <Choice label="Paid by" name="Paid by" defaultValue={who} options={trip.travellers.map((t) => ({ value: t, label: t }))} />
          </>
        )}
        {kind === 'Checklist' && (
          <>
            <label className="text-sm text-muted">Task<input autoFocus name="Task" required autoComplete="off" className={field} /></label>
            {/* Chips keep the whole word visible. Four side-by-side buttons cut "Documents" off on a phone. */}
            <Choice label="Category" name="Category" variant={categories.length <= 4 ? 'chips' : undefined} defaultValue={categories[0]} options={categories.map((c) => ({ value: c, label: c }))} />
          </>
        )}
        <button className="press min-h-12 rounded-2xl bg-hot font-bold text-white">Add</button>
      </form>
    </div>
  )
}
