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

/** The view server marks the page it sends, so a first visit without the password opens view-only straight away. */
const viewPage = () => typeof document !== 'undefined' && !!document.querySelector('meta[name="tandem-view"]')

function startMode(): Mode {
  if (PATH_VIEW) return 'view'
  return stored() ?? (viewPage() ? 'view' : 'edit')
}

export const VIEW = hasWindow && startMode() === 'view'

/** An API address. Only /view keeps its own prefix; on the main address the gate decides who answers. */
export const api = (path: string) => (PATH_VIEW ? `/view${path}` : path)

/** Where the password goes: the gate's own page, since / would reopen this app from its cache.
 *  Only the Sign in button goes here (Parth, 7 Dec 2026): nothing opens it by itself. */
export const SIGN_IN = '/__gate/login?next=/'
/** Ends the sign-in on this browser; the page comes back view-only. */
export const SIGN_OUT = '/__gate/logout'

export type Answer = 'ok' | 'switching'

/**
 * Reads which server answered and keeps the mode in step (Parth, 7 Dec 2026): signed out is always
 * the simple view-only site, signed in is always the full app. A 401 is the gate refusing a change
 * because the sign-in ran out, which also means view-only. Edits still waiting stay in the full
 * app's own store and go out after the next sign-in. Returns 'switching' when the page is
 * reloading into the other mode, so the answer must not be used.
 */
export function noteAnswer(res: Response): Answer {
  if (PATH_VIEW || !hasWindow) return 'ok'
  const viewer = res.status === 401 || res.headers.get('X-Tandem-View') === '1'
  const want: Mode = viewer ? 'view' : 'edit'
  if (stored() !== want) browserStorage()?.setItem(KEY, want)
  if (VIEW === viewer) return 'ok'
  // If the mode can't be saved (storage blocked), reloading would land in the same mode again and
  // loop on the opening screen; one reload a minute at most, then carry on in this mode.
  try {
    const last = Number(sessionStorage.getItem('tandemSwitchAt') ?? 0)
    if (Date.now() - last < 60_000) return 'ok'
    sessionStorage.setItem('tandemSwitchAt', String(Date.now()))
  } catch { /* no session store: reload as before */ }
  location.reload()
  return 'switching'
}

// Edit controls carry data-edit and disappear in view-only (see .view-only in styles.css).
if (VIEW && typeof document !== 'undefined') document.documentElement.classList.add('view-only')
