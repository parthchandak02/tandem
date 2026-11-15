// An "i" that opens a short explanation in place. Explanations live here instead of on screen, so
// the screen shows only what you need to act.
import { useId, useState, type ReactNode } from 'react'
import { Icon } from './Icon'

export function Info({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <>
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={id} aria-label={label} className="press -m-1.5 inline-flex size-11 shrink-0 items-center justify-center align-middle text-muted">
        <Icon name="info" size={16} />
      </button>
      {open && <span id={id} role="note" className="enter mt-1 block basis-full rounded-xl bg-paper px-3 py-2 text-[13px] leading-snug font-medium text-muted">{children}</span>}
    </>
  )
}
