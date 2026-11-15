// Plan or Trip, for the whole app: which tabs show, and what the map and Today focus on.
// It sits in the top bar on every screen, so it's never only on the map.
import type { Mode } from '../../shared/map'

export function ModeSwitch({ mode, onMode }: { mode: Mode; onMode: (m: Mode) => void }) {
  return (
    <div role="group" aria-label="Mode" className="glass-crisp shadow-card flex min-h-11 items-center rounded-full p-0.5 text-[13px] font-bold">
      {(['plan', 'trip'] as const).map((m) => (
        <button key={m} onClick={() => onMode(m)} aria-pressed={m === mode} className={`press min-h-11 rounded-full px-3.5 ${m === mode ? 'bg-teal text-on-teal' : 'text-muted'}`}>
          {m === 'plan' ? 'Plan' : 'Trip'}
        </button>
      ))}
    </div>
  )
}
