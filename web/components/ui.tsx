// The shared look of everything you read and tap (docs/DESIGN.md, "One set of controls"). A screen
// picks from these; it never draws its own button, field, list box or heading.
import type { ReactNode } from 'react'
import { stayOnSavedMap } from '../../shared/map'

const control = 'press inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-[15px] font-bold disabled:opacity-40'
export const ui = {
  /** The one main action on a screen or sheet. */
  primary: `${control} bg-teal text-on-teal`,
  /** Everything else you can do there. */
  secondary: `${control} border border-line bg-card text-ink`,
  /** A quiet action in words. */
  quiet: 'press inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-bold text-muted',
  /** A square secondary button with only an icon. */
  icon: 'press inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-line bg-card text-ink',
  field: 'min-h-11 w-full rounded-xl border border-line bg-card px-3 text-base font-medium text-ink placeholder:text-muted',
  card: 'shadow-card rounded-card bg-card',
  /** One row in a list box. */
  row: 'border-b border-line last:border-b-0',
  /** Groups of lists: one column on a phone, two that pack closely on a wide screen. */
  columns: 'grid gap-5 lg:block lg:columns-2 lg:gap-5 lg:[&>*]:mb-5 lg:[&>*]:break-inside-avoid',
  /** A label over a list. */
  label: 'font-hand px-1 text-muted',
}

/** Side-by-side choices: a soft track, with the chosen one raised. The same for pages and settings. */
export const segBox = 'grid gap-0.5 rounded-xl bg-ink/[0.07] p-0.5'
export const segItem = (on: boolean) => `press flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-[10px] px-2 text-sm font-bold ${on ? 'bg-(--raised) text-ink shadow-[0_1px_3px_rgb(0_0_0/.16)]' : 'text-muted'}`

export interface Part { label: string; href: string; on: boolean; count?: number }

/** The parts of a screen, as links, so each has its own address. */
export function Parts({ label, parts }: { label: string; parts: Part[] }) {
  return (
    <nav aria-label={label} className={`${segBox} w-full max-w-md`} style={{ gridTemplateColumns: `repeat(${parts.length}, minmax(0, 1fr))` }}>
      {parts.map((p) => (
        <a key={p.label} href={p.href} aria-current={p.on ? 'page' : undefined} className={segItem(p.on)}>
          <span className="truncate">{p.label}</span>{!!p.count && <span className="font-semibold text-muted tabular-nums">{p.count}</span>}
        </a>
      ))}
    </nav>
  )
}

/** Every screen but the Plan: a title in the top row and its parts, which stay put, then its content. */
export function Page({ title, parts, back, children }: { title: string; parts?: ReactNode; back?: ReactNode; children: ReactNode }) {
  return (
    <main className="pt-safe flex h-full flex-col">
      <header className="shrink-0 px-(--gutter)">
        <h1 className="flex h-11 items-center gap-1 truncate pr-[calc(var(--bar-w,9rem)+8px)] text-[28px] leading-none font-extrabold tracking-tight">{back}{title}</h1>
        {parts && <div className="py-2">{parts}</div>}
      </header>
      <div className="scroller min-h-0 flex-1 px-(--gutter) pt-2 pb-24 md:pb-8">
        <div className="grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-4">{children}</div>
      </div>
    </main>
  )
}

/** Online this opens the maps app. Offline it stays here and shows the place on the saved map. */
export function Directions({ href, className, children, onStay }: { href: string; className: string; children: ReactNode; onStay?: () => void }) {
  return (
    <a data-full href={href} target="_blank" rel="noreferrer" className={className} onClick={(e) => {
      if (!stayOnSavedMap(navigator.onLine)) return
      e.preventDefault()
      onStay?.()
    }}>{children}</a>
  )
}
