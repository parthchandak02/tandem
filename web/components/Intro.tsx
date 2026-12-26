// A short welcome, shown once per device: how Tandem works, and the one setting worth turning on.
import { Icon } from './Icon'
import { Sheet } from './Sheet'
import { ui } from './ui'

const POINTS: [string, string, string][] = [
  ['plan', 'Plan', 'Every day as a list or on the map. On the trip it opens on what\'s next.'],
  ['ticket', 'Bookings', 'What\'s left to book, one at a time, and the codes for everything booked. Works with no signal.'],
  ['spark', 'Claude helps', 'Connect Tandem in Claude to plan days, file confirmations and book things with you.'],
  ['bell', 'Reminders', 'Your initial at the top shows how many things need you. Notifications send the same to your phone.'],
]

export function Intro({ who, onAlerts, onClose }: { who: string; onAlerts: () => void; onClose: () => void }) {
  return (
    <Sheet
      title={`Welcome, ${who}`}
      onClose={onClose}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <button onClick={onClose} className={ui.secondary}>Got it</button>
          <button onClick={onAlerts} className={ui.primary}>Set up reminders</button>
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
