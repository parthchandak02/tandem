// Choosing one of several things, in Tandem's own style instead of the browser's dropdown.
// Two to four short options sit side by side; a handful of short words become chips; a long list
// (like the days of a trip) opens as a panel of big rows. Works in forms through a hidden input.
import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'
import { Sheet } from './Sheet'
import { segBox, segItem } from './ui'

export interface Option {
  value: string
  label: string
  /** A second, quieter line in the list panel, like a day's title. */
  hint?: string
}

type Variant = 'segment' | 'chips' | 'list'

const pick = (options: Option[]): Variant =>
  options.length <= 4 && options.every((o) => o.label.length <= 12) ? 'segment' : options.length <= 8 && options.every((o) => o.label.length <= 14) ? 'chips' : 'list'

export function Choice({ label, name, value, defaultValue, options, onChange, variant, placeholder, hideLabel = false }: {
  label: string
  name?: string
  value?: string
  defaultValue?: string
  options: Option[]
  onChange?: (value: string) => void
  variant?: Variant
  /** Shown on the list button before anything is chosen, like "Add to a day". */
  placeholder?: string
  hideLabel?: boolean
}) {
  const [own, setOwn] = useState(defaultValue ?? options[0]?.value ?? '')
  const current = value ?? own
  const [open, setOpen] = useState(false)
  const id = useId()
  const kind = variant ?? pick(options)
  const choose = (v: string) => {
    if (value === undefined) setOwn(v)
    onChange?.(v)
  }
  const chosen = options.find((o) => o.value === current)
  const heading = !hideLabel && <span id={id} className="mb-1 block text-sm text-muted">{label}</span>

  if (kind === 'segment') {
    return (
      <div>
        {heading}
        <div role="radiogroup" aria-label={label} className={segBox} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
          {options.map((o) => (
            <button key={o.value} type="button" role="radio" aria-checked={o.value === current} onClick={() => choose(o.value)} className={segItem(o.value === current)}><span className="truncate">{o.label}</span></button>
          ))}
        </div>
        {name && <input type="hidden" name={name} value={current} />}
      </div>
    )
  }

  if (kind === 'chips') {
    return (
      <div>
        {heading}
        <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
          {options.map((o) => (
            <button key={o.value} type="button" role="radio" aria-checked={o.value === current} onClick={() => choose(o.value)} className={`press min-h-11 rounded-xl border px-3 text-sm font-bold ${o.value === current ? 'border-teal bg-card text-ink shadow-[inset_0_0_0_1px_var(--teal)]' : 'border-line text-muted'}`}>{o.label}</button>
          ))}
        </div>
        {name && <input type="hidden" name={name} value={current} />}
      </div>
    )
  }

  return (
    <div>
      {heading}
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`${label}: ${chosen?.label ?? placeholder ?? 'choose'}`} className="press flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-line bg-card px-3 text-left text-[15px] font-semibold text-ink">
        <span className={`min-w-0 truncate ${chosen ? '' : 'text-muted'}`}>{chosen ? chosen.label : placeholder ?? 'Choose'}{chosen?.hint ? <span className="font-medium text-muted">, {chosen.hint}</span> : null}</span>
        <span className="shrink-0 text-muted"><Icon name="chevron" size={16} /></span>
      </button>
      {name && <input type="hidden" name={name} value={current} />}
      {open && createPortal(
        // React passes events up through a portal, so taps here stop before they reach the panel underneath.
        <div onClick={(e) => e.stopPropagation()}>
        <Sheet title={label} onClose={() => setOpen(false)}>
          <ul role="listbox" aria-label={label} className="shadow-card rounded-card bg-card">
            {options.map((o) => (
              <li key={o.value} className="border-b border-line last:border-b-0">
                <button type="button" role="option" aria-selected={o.value === current} onClick={() => { choose(o.value); setOpen(false) }} className="press flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left">
                  <span className="min-w-0 flex-1"><span className="block font-semibold">{o.label}</span>{o.hint && <span className="block truncate text-[13px] font-medium text-muted">{o.hint}</span>}</span>
                  {o.value === current && <span className="text-teal"><Icon name="check" size={20} /></span>}
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
        </div>,
        document.body,
      )}
    </div>
  )
}

/** The trip's days as options, with each day's title as the quieter line. */
export const dayOptions = (days: { day: number; title: string; date: string }[], dayLabel: (iso: string) => string): Option[] =>
  days.map((d) => ({ value: String(d.day), label: `Day ${d.day}, ${dayLabel(d.date)}`, hint: d.title }))
