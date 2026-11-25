// Plan or Trip, for the whole app: which tabs show, and what the map and Today focus on.
// It sits in the top bar on every screen, so it's never only on the map. Drawn 38 px tall so the
// bar fits inside the 44 px title row; tap-44 keeps each button's tap area 44 px.
import type { Mode } from '../../shared/map'

export function ModeSwitch({ mode, onMode }: { mode: Mode; onMode: (m: Mode) => void }) {
  return (
    <div role="group" aria-label="Mode" className="glass-crisp shadow-card flex h-(--bar-control) items-center rounded-full p-[3px] text-[13px] font-bold">
      {(['plan', 'trip'] as const).map((m) => (
        <button key={m} onClick={() => onMode(m)} aria-pressed={m === mode} className={`press tap-44 h-full rounded-full px-3.5 ${m === mode ? 'bg-teal text-on-teal' : 'text-muted'}`}>
          {m === 'plan' ? 'Plan' : 'Trip'}
        </button>
      ))}
    </div>
  )
}
