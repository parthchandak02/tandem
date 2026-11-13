// A new version of Tandem is ready: say so in the middle of the screen, so it actually gets used.
// Later hides it until the app is next opened.
import { Icon } from './Icon'

export function UpdatePrompt({ onUpdate, onLater }: { onUpdate: () => void; onLater: () => void }) {
  return (
    <div className="scrim fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-6">
      <div role="alertdialog" aria-modal="true" aria-labelledby="update-title" className="enter shadow-card w-full max-w-sm rounded-sheet bg-card p-5 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-teal text-on-teal"><Icon name="spark" size={24} /></span>
        <h2 id="update-title" className="font-display mt-3 text-2xl font-extrabold">New version ready</h2>
        <p className="mt-1 font-medium text-muted">Takes a second. Your trip stays as it is.</p>
        <button autoFocus onClick={onUpdate} className="press mt-4 min-h-12 w-full rounded-2xl bg-hot font-bold text-white">Update now</button>
        <button onClick={onLater} className="press mt-1 min-h-11 w-full text-sm font-bold text-muted">Later</button>
      </div>
    </div>
  )
}
