// An amount in the home currency, with the local amount in quieter type after it.
import { money, type Shown } from '../../shared/money'
import type { Trip } from '../../shared/trip'

export function Amount({ shown, trip, amount, currency, className = '' }: { shown?: Shown; trip?: Trip; amount?: number; currency?: string; className?: string }) {
  const s = shown ?? money(trip!, amount ?? 0, currency)
  return (
    <span className={className}>
      {s.main}
      {s.sub && <span className="ml-1 text-[0.8em] font-medium opacity-70">{s.sub}</span>}
    </span>
  )
}
