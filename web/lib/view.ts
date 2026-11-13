// The view-only copy at /view: the same app, with nothing that changes the trip. The server
// answers only reads there and takes private details out first, so this flag is for looks; it is
// not what keeps the trip safe.
export const VIEW = typeof location !== 'undefined' && /^\/view(\/|$)/.test(location.pathname)

/** An API address, under /view when viewing, where only the read-only routes exist. */
export const api = (path: string) => (VIEW ? `/view${path}` : path)

// Edit controls carry data-edit and disappear in view-only (see .view-only in styles.css).
if (VIEW && typeof document !== 'undefined') document.documentElement.classList.add('view-only')
