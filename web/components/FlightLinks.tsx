// Three places to price the same ticket, one tap each.
import type { FlightSearch } from '../../shared/links'
import { Icon } from './Icon'

export function FlightLinks({ search }: { search: FlightSearch }) {
  const link = 'press flex min-h-11 items-center justify-center gap-1 rounded-xl border-2 border-line px-2 text-sm font-bold'
  return (
    <div>
      <p className="text-sm text-muted">Compare prices</p>
      <div className="mt-1 grid grid-cols-3 gap-2">
        <a href={search.google} target="_blank" rel="noreferrer" className={link}><Icon name="link" size={14} />Google</a>
        <a href={search.kayak} target="_blank" rel="noreferrer" className={link}><Icon name="link" size={14} />Kayak</a>
        <a href={search.skyscanner} target="_blank" rel="noreferrer" className={link}><Icon name="link" size={14} />Skyscanner</a>
      </div>
    </div>
  )
}
