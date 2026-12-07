// View-only Tandem. Parth, 7 Dec 2026: one address for everyone. Without the site password the
// gate hands every read to the view-only server (server/view.ts), which strips private details and
// answers only reads; with it, the full app. The page itself is the same either way, so it learns
// which one it has from the server's answers (an X-Tandem-View header) and remembers that here.
// This flag is for looks only: the gate and the view server are what keep the trip safe.
// The old /view address still opens the view-only copy, whoever is signed in.
import { browserStorage } from './storage'

const KEY = 'tandemMode'
type Mode = 'edit' | 'view'

const hasWindow = typeof location !== 'undefined'
/** The /view address: always view-only, its API under /view/api, and it never changes the mode. */
export const PATH_VIEW = hasWindow && /^\/view(\/|$)/.test(location.pathname)

const stored = (): Mode | null => {
  const m = browserStorage()?.getItem(KEY)
  return m === 'edit' || m === 'view' ? m : null
}

/** A phone that already runs the full app: it has the offline copy or has picked who it is. */
function usedForEditing(): boolean {
  try {
    if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) return true
    return browserStorage()?.getItem('seenIntro') === 'true'
  } catch {
    return false
  }
}

/** The view server marks the page it sends, so a first visit without the password opens view-only straight away. */
const viewPage = () => typeof document !== 'undefined' && !!document.querySelector('meta[name="tandem-view"]')

function startMode(): Mode {
  if (PATH_VIEW) return 'view'
  return stored() ?? (viewPage() && !usedForEditing() ? 'view' : 'edit')
}

export const VIEW = hasWindow && startMode() === 'view'

/** An API address. Only /view keeps its own prefix; on the main address the gate decides who answers. */
export const api = (path: string) => (PATH_VIEW ? `/view${path}` : path)

/** Where the password goes. The gate's own page, since / would reopen this app from its cache. */
export const SIGN_IN = '/__gate/login?next=/'

export type Answer = 'ok' | 'signed-out' | 'switching'

/**
 * Reads which server answered and keeps the mode in step. A phone used for editing never turns into
 * a viewer on its own: a view answer there means its sign-in ran out, so it keeps its own copy and
 * asks for the password. Returns 'signed-out' when the answer must not be used, and
 * 'switching' when the page is reloading into the other mode.
 */
export function noteAnswer(res: Response): Answer {
  if (PATH_VIEW || !hasWindow) return 'ok'
  const viewer = res.headers.get('X-Tandem-View') === '1'
  const was = stored()
  if (viewer) {
    if (VIEW) {
      if (was !== 'view') browserStorage()?.setItem(KEY, 'view')
      return 'ok'
    }
    if (was === 'edit' || usedForEditing()) {
      browserStorage()?.setItem(KEY, 'edit')
      return 'signed-out'
    }
    // A first visit that opened as the full app: switch to view-only.
    browserStorage()?.setItem(KEY, 'view')
    location.reload()
    return 'switching'
  }
  // The full app answered, so this phone is signed in.
  if (was !== 'edit') browserStorage()?.setItem(KEY, 'edit')
  if (VIEW) {
    location.reload()
    return 'switching'
  }
  return 'ok'
}

// Edit controls carry data-edit and disappear in view-only (see .view-only in styles.css).
if (VIEW && typeof document !== 'undefined') document.documentElement.classList.add('view-only')
