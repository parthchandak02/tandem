// One address for everyone (Parth, 7 Dec 2026): signed out is always the simple view-only site,
// signed in is always the full app. The page learns which from the server's answers, reloads at
// most once to match, and never opens the password page by itself.
import { afterEach, describe, expect, it, vi } from 'vitest'

interface Setup {
  path?: string
  stored?: string | null
  viewMeta?: boolean
}

async function load({ path = '/', stored = null, viewMeta = false }: Setup = {}) {
  vi.resetModules()
  const store = new Map<string, string>()
  if (stored) store.set('tandemMode', stored)
  const reload = vi.fn()
  const assign = vi.fn()
  vi.stubGlobal('location', { pathname: path, reload, assign })
  // Each load is a new page: its own session store, so the once-a-minute reload guard starts clear.
  const session = new Map<string, string>()
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => session.get(k) ?? null, setItem: (k: string, v: string) => session.set(k, v) })
  vi.stubGlobal('window', { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } })
  const classes = new Set<string>()
  vi.stubGlobal('document', {
    querySelector: (q: string) => (viewMeta && q.includes('tandem-view') ? {} : null),
    documentElement: { classList: { add: (c: string) => classes.add(c) } },
  })
  const mod = await import('../web/lib/view')
  return { mod, store, reload, assign, classes }
}

const answer = (viewer: boolean, status = 200) => new Response(status === 200 ? '{}' : null, { status, headers: viewer ? { 'X-Tandem-View': '1' } : {} })

afterEach(() => vi.unstubAllGlobals())

describe('edit or view on the main address', () => {
  it('opens a first visit from the view server as view-only and keeps it', async () => {
    const { mod, store, reload, classes } = await load({ viewMeta: true })
    expect(mod.VIEW).toBe(true)
    expect(classes.has('view-only')).toBe(true)
    expect(mod.api('/api/trips')).toBe('/api/trips')
    expect(mod.noteAnswer(answer(true))).toBe('ok')
    expect(store.get('tandemMode')).toBe('view')
    expect(reload).not.toHaveBeenCalled()
  })

  it('a viewer who signs in gets the full app after one reload', async () => {
    const first = await load({ stored: 'view' })
    expect(first.mod.VIEW).toBe(true)
    expect(first.mod.noteAnswer(answer(false))).toBe('switching')
    expect(first.store.get('tandemMode')).toBe('edit')
    expect(first.reload).toHaveBeenCalledOnce()
    const after = await load({ stored: 'edit' })
    expect(after.mod.VIEW).toBe(false)
    expect(after.mod.noteAnswer(answer(false))).toBe('ok')
    expect(after.reload).not.toHaveBeenCalled()
  })

  it('signing out, or a sign-in running out, turns the full app view-only after one reload', async () => {
    for (const res of [answer(true), answer(false, 401)]) {
      const { mod, store, reload, assign } = await load({ stored: 'edit' })
      expect(mod.noteAnswer(res)).toBe('switching')
      expect(store.get('tandemMode')).toBe('view')
      expect(reload).toHaveBeenCalledOnce()
      expect(assign).not.toHaveBeenCalled()
      const after = await load({ stored: 'view' })
      expect(after.mod.VIEW).toBe(true)
      expect(after.mod.noteAnswer(answer(true))).toBe('ok')
      expect(after.reload).not.toHaveBeenCalled()
    }
  })

  it('a brand new browser that opened as the full app switches to view-only once', async () => {
    const { mod, store, reload } = await load()
    expect(mod.VIEW).toBe(false)
    expect(mod.noteAnswer(answer(true))).toBe('switching')
    expect(store.get('tandemMode')).toBe('view')
    expect(reload).toHaveBeenCalledOnce()
  })

  it('the /view address is always view-only, uses its own API and never changes the mode', async () => {
    const { mod, store, reload } = await load({ path: '/view', stored: 'edit' })
    expect(mod.VIEW).toBe(true)
    expect(mod.api('/api/trips')).toBe('/view/api/trips')
    expect(mod.noteAnswer(answer(true))).toBe('ok')
    expect(mod.noteAnswer(answer(false))).toBe('ok')
    expect(store.get('tandemMode')).toBe('edit')
    expect(reload).not.toHaveBeenCalled()
  })

  it('has one way in and one way out', async () => {
    const { mod } = await load()
    expect(mod.SIGN_IN).toBe('/__gate/login?next=/')
    expect(mod.SIGN_OUT).toBe('/__gate/logout')
  })
})
