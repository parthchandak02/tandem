// One bar, one line of words: how far along a list is.
export function Progress({ done, total, label }: { done: number; total: number; label: string }) {
  return (
    <div className="grid gap-1.5 px-0.5" role="group" aria-label={label}>
      <p className="text-sm font-semibold text-muted">{label}</p>
      <div className="h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
        <div className="h-full rounded-full bg-gradient-to-r from-teal to-sun transition-[width] duration-500" style={{ width: `${total ? Math.max((done / total) * 100, done ? 2 : 0) : 0}%` }} />
      </div>
    </div>
  )
}
