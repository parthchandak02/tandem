// A short welcome, shown once per device: how Tandem works, and the one setting worth turning on.
import { Icon } from './Icon'
import { Sheet } from './Sheet'

const POINTS: [string, string, string][] = [
  ['plan', 'Before the trip', 'The map, the days and a To do list. Book next walks you through bookings one at a time, and shows the other person what you\'re booking.'],
  ['today', 'On the trip', 'Tandem opens on Today: the weather, what\'s next, and tomorrow at a glance. Everything works with no signal.'],
  ['spark', 'Claude helps', 'Connect Tandem in Claude to plan days, fix links, file confirmations and book things with you. The address is in your profile.'],
  ['bell', 'Reminders', 'The bell lists what needs you. Turn on notifications and the same reminders reach your phone.'],
]

export function Intro({ who, onAlerts, onClose }: { who: string; onAlerts: () => void; onClose: () => void }) {
  return (
    <Sheet
      title={`Welcome, ${who}`}
      onClose={onClose}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onClose} className="press min-h-12 rounded-2xl border-2 border-line font-bold">Got it</button>
          <button onClick={onAlerts} className="press min-h-12 rounded-2xl bg-hot font-bold text-white">Set up reminders</button>
        </div>
      }
    >
      <ul className="grid gap-4">
        {POINTS.map(([icon, title, text]) => (
          <li key={title} className="flex gap-3">
            <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-card text-teal"><Icon name={icon} size={20} /></span>
            <span><span className="block font-extrabold">{title}</span><span className="block leading-snug text-muted">{text}</span></span>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}
