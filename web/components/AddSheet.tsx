// The one place to add something, from any screen.
import { useState } from 'react'
import { checklistCategories } from '../../shared/checklist'
import { ENUMS } from '../../shared/format'
import { localDate } from '../../shared/time'
import type { Trip } from '../../shared/trip'
import { Sheet } from './Sheet'
import { ui } from './ui'
import { Choice, dayOptions } from './Choice'
import { dayLabel } from '../../shared/time'

export type Kind = 'Activity' | 'Spending' | 'Checklist'
const KINDS: [Kind, string][] = [['Activity', 'Plan'], ['Checklist', 'To do'], ['Spending', 'Spending']]
const field = `mt-1 ${ui.field}`

export interface AddActions {
  onActivity: (plan: string, day: number, optional: boolean) => void
  onSpending: (cells: Record<string, string>) => void
  onChecklist: (task: string, category: string) => void
}

export function AddSheet({ trip, who, now, actions, onClose, start = 'Activity', day }: { trip: Trip; who: string; now: number; actions: AddActions; onClose: () => void; start?: Kind; /** The day you were looking at, which it starts on. */ day?: number | null }) {
  const [kind, setKind] = useState<Kind>(start)
  const today = localDate(now, trip.timeZone)
  const startDay = day ?? trip.days.find((d) => d.date === today)?.day ?? trip.days[0]?.day ?? 0
  const categories = checklistCategories(trip.checklist.map((c) => c.category))
  return (
    <Sheet title="Add" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
          if (kind === 'Activity') actions.onActivity(data.Plan.trim(), Number(data.Day), data.Where === 'Optional')
          if (kind === 'Spending') actions.onSpending({ ...data, Date: today })
          if (kind === 'Checklist') actions.onChecklist(data.Task.trim(), data.Category || categories[0])
          onClose()
        }}
        className="grid gap-3"
      >
        <Choice label="What to add" hideLabel value={kind} onChange={(k) => setKind(k as Kind)} options={KINDS.map(([value, label]) => ({ value, label }))} />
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
        <button className={`${ui.primary} min-h-12`}>Add</button>
      </form>
    </Sheet>
  )
}
