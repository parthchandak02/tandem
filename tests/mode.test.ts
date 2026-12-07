// One address for everyone (Parth, 7 Dec 2026): the page learns from the server's answers whether
// it is the full app or the view-only copy. A phone used for editing must never turn into a viewer
// by itself, and nothing may reload in a loop.
import { afterEach, describe, expect, it, vi } from 'vitest'

interface Setup {
  path?: string
  stored?: string | null
  viewMeta?: boolean
  serviceWorker?: boolean
  seenIntro?: boolean
}

async function load({ path = '/', stored = null, viewMeta = false, serviceWorker = false, seenIntro = false }: Setup = {}) {
  vi.resetModules()
  const store = new Map<string, string>()
  if (stored) store.set('tandemMode', stored)
  if (seenIntro) store.set('seenIntro', 'true')
  const reload = vi.fn()
  vi.stubGlobal('location', { pathname: path, reload })
  vi.stubGlobal('window', { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } })
  vi.stubGlobal('navigator', { serviceWorker: serviceWorker ? { controller: {} } : undefined })
  const classes = new Set<string>()
  vi.stubGlobal('document', {
    querySelector: (q: string) => (viewMeta && q.includes('tandem-view') ? {} : null),
    documentElement: { classList: { add: (c: string) => classes.add(c) } },
  })
  const mod = await import('../web/lib/view')
  return { mod, store, reload, classes }
}

const answer = (viewer: boolean) => new Response('{}', { headers: viewer ? { 'X-Tandem-View': '1' } : {} })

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

  it('an editor whose sign-in ran out stays the full app and is asked for the password', async () => {
    const { mod, store, reload } = await load({ stored: 'edit' })
    expect(mod.VIEW).toBe(false)
    expect(mod.noteAnswer(answer(true))).toBe('signed-out')
    expect(store.get('tandemMode')).toBe('edit')
    expect(reload).not.toHaveBeenCalled()
  })

  it('phones already set up before this change count as editors, even when signed out', async () => {
    for (const setup of [{ serviceWorker: true }, { seenIntro: true }, { serviceWorker: true, viewMeta: true }]) {
      const { mod, store, reload } = await load(setup)
      expect(mod.VIEW).toBe(false)
      expect(mod.noteAnswer(answer(true))).toBe('signed-out')
      expect(store.get('tandemMode')).toBe('edit')
      expect(reload).not.toHaveBeenCalled()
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
})
