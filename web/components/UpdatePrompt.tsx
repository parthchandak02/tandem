// A new version of Tandem is ready: say so in the middle of the screen, so it actually gets used.
// Later hides it; the app still moves to the new version by itself after a minute of no use.
import { Icon } from './Icon'

export function UpdatePrompt({ onUpdate, onLater }: { onUpdate: () => void; onLater: () => void }) {
  return (
    <div className="scrim fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-6">
      <div role="alertdialog" aria-modal="true" aria-labelledby="update-title" className="enter shadow-card w-full max-w-sm rounded-sheet bg-card p-5 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-teal text-on-teal"><Icon name="spark" size={24} /></span>
        <h2 id="update-title" className="font-display mt-3 text-2xl font-extrabold">New version ready</h2>
        <p className="mt-1 font-medium text-muted">Takes a second. Your trip stays as it is. If you leave it, it updates by itself in a minute.</p>
        <button autoFocus onClick={onUpdate} className="press mt-4 min-h-12 w-full rounded-xl bg-teal font-bold text-on-teal">Update now</button>
        <button onClick={onLater} className="press mt-1 min-h-11 w-full text-sm font-bold text-muted">Later</button>
      </div>
    </div>
  )
}
