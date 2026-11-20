import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApi } from '../server/app'
import { PushService } from '../server/push'
import { Store } from '../server/store'
import { buildDoc } from '../shared/doc'
import { sampleRaw } from '../sample/sample-trip'

const ENDPOINT = 'https://web.push.apple.com/sub-1'
// 65-byte uncompressed P-256 key encoded as base64url (87 chars, exercises '-'/'_' and '=' padding).
const VAPID_BYTES = Uint8Array.from({ length: 65 }, (_, i) => (i === 0 ? 4 : (i * 17 + 251) & 0xff))
const VAPID_PUBLIC = Buffer.from(VAPID_BYTES).toString('base64url')

interface FakeSub {
  endpoint: string
  toJSON: () => { endpoint: string; keys: { p256dh: string; auth: string } }
  unsubscribe: ReturnType<typeof vi.fn<() => Promise<boolean>>>
}

function makeSub(endpoint = ENDPOINT): FakeSub {
  return {
    endpoint,
    toJSON: () => ({ endpoint, keys: { p256dh: 'p256dh-key', auth: 'auth-key' } }),
    unsubscribe: vi.fn(async () => true),
  }
}

interface PhoneOpts {
  pathname?: string
  userAgent?: string
  platform?: string
  maxTouchPoints?: number
  standalone?: boolean
  navigatorStandalone?: boolean
  hasSw?: boolean
  hasPush?: boolean
  hasNotification?: boolean
  permission?: NotificationPermission
  requestPermission?: () => Promise<NotificationPermission>
  subscription?: FakeSub | null
  subscribeResult?: FakeSub
}

function installPhone(opts: PhoneOpts = {}) {
  const sub = opts.subscription ?? null
  const subscribe = vi.fn(async () => opts.subscribeResult ?? makeSub())
  const getSubscription = vi.fn(async () => sub)
  const reg = { pushManager: { getSubscription, subscribe } }

  vi.stubGlobal('location', { pathname: opts.pathname ?? '/' })
  const win: Record<string, unknown> = {
    matchMedia: (q: string) => ({ matches: q === '(display-mode: standalone)' && !!opts.standalone }),
  }
  if (opts.hasPush !== false) win.PushManager = class {}
  if (opts.hasNotification !== false) {
    const notif = {
      permission: opts.permission ?? 'default',
      requestPermission: vi.fn(opts.requestPermission ?? (async () => 'granted')),
    }
    win.Notification = notif
    vi.stubGlobal('Notification', notif)
  }
  vi.stubGlobal('window', win)

  const nav: Record<string, unknown> = {
    userAgent: opts.userAgent ?? 'Mozilla/5.0 (Linux; Android 15)',
    platform: opts.platform ?? 'Linux',
    maxTouchPoints: opts.maxTouchPoints ?? 0,
  }
  if (opts.navigatorStandalone !== undefined) nav.standalone = opts.navigatorStandalone
  if (opts.hasSw !== false) {
    nav.serviceWorker = {
      getRegistration: vi.fn(async () => reg),
      ready: Promise.resolve(reg),
    }
  }
  vi.stubGlobal('navigator', nav)
  return { reg, subscribe, getSubscription }
}

async function loadPush() {
  vi.resetModules()
  return import('../web/lib/push')
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('pushState', () => {
  it('reports unsupported in view-only mode', async () => {
    installPhone({ pathname: '/view' })
    const { pushState } = await loadPush()
    expect(await pushState()).toBe('unsupported')
  })

  it('asks iPhone and iPadOS Safari users to add to Home Screen before subscribing', async () => {
    installPhone({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', hasPush: false })
    expect(await (await loadPush()).pushState()).toBe('needs-home-screen')

    installPhone({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 5, hasNotification: false })
    expect(await (await loadPush()).pushState()).toBe('needs-home-screen')

    installPhone({ userAgent: 'Mozilla/5.0 (iPhone)', navigatorStandalone: true, hasPush: false })
    expect(await (await loadPush()).pushState()).toBe('unsupported')

    installPhone({ userAgent: 'Mozilla/5.0 (Windows NT 10.0)', hasPush: false })
    expect(await (await loadPush()).pushState()).toBe('unsupported')
  })

  it('distinguishes blocked, off, and on from permission and subscription', async () => {
    installPhone({ permission: 'denied', subscription: makeSub() })
    expect(await (await loadPush()).pushState()).toBe('blocked')

    installPhone({ permission: 'granted', subscription: null })
    expect(await (await loadPush()).pushState()).toBe('off')

    installPhone({ permission: 'default', subscription: makeSub() })
    expect(await (await loadPush()).pushState()).toBe('off')

    installPhone({ permission: 'granted', subscription: makeSub() })
    expect(await (await loadPush()).pushState()).toBe('on')
  })
})

describe('turnOn, sendTest, turnOff, and refreshSubscription', () => {
  function apiFetch(vapidPublic: string | undefined, tested: string[] = []) {
    const store = new Store(':memory:')
    const d = buildDoc('sample', '', sampleRaw(), '2027-01-01T00:00:00Z')
    store.putTrip('sample', d.settings, d.tabs, '2027-01-01T00:00:00Z')
    const push = {
      test: async (endpoint: string) => {
        tested.push(endpoint)
        return store.pushSubs().some((s) => s.endpoint === endpoint)
      },
    } as unknown as PushService
    const api = createApi(store, undefined, { push, vapidPublic })
    const fetchStub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input).replace(/^\/api/, '')
      return api.request(url, init)
    })
    vi.stubGlobal('fetch', fetchStub)
    return { store, fetchStub }
  }

  it('subscribes with decoded VAPID bytes, sends test push, refreshes zone, and unsubscribes', async () => {
    const sub = makeSub()
    const { subscribe } = installPhone({ permission: 'default', subscribeResult: sub })
    const tested: string[] = []
    const { store, fetchStub } = apiFetch(VAPID_PUBLIC, tested)
    try {
      const mod = await loadPush()
      expect(await mod.turnOn('Alex')).toBeNull()
      expect(subscribe).toHaveBeenCalledTimes(1)
      const subscribeArg = (subscribe.mock.calls[0] as unknown as [{ userVisibleOnly: boolean; applicationServerKey: Uint8Array }])[0]
      expect(subscribeArg.userVisibleOnly).toBe(true)
      expect(subscribeArg.applicationServerKey).toEqual(VAPID_BYTES)
      expect(store.pushSubs()).toEqual([
        {
          endpoint: ENDPOINT,
          who: 'Alex',
          zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          sub: { endpoint: ENDPOINT, keys: { p256dh: 'p256dh-key', auth: 'auth-key' } },
        },
      ])

      installPhone({ permission: 'granted', subscription: sub })
      expect(await mod.sendTest()).toBe(true)
      expect(tested).toEqual([ENDPOINT])

      const callsBefore = fetchStub.mock.calls.length
      await mod.refreshSubscription('Sam')
      expect(fetchStub.mock.calls.length).toBe(callsBefore + 1)
      expect(store.pushSubs()[0].who).toBe('Sam')

      await mod.turnOff()
      expect(sub.unsubscribe).toHaveBeenCalledTimes(1)
      expect(store.pushSubs()).toHaveLength(0)
    } finally {
      store.close()
    }
  })

  it('reuses an existing subscription in turnOn without calling subscribe again', async () => {
    const existing = makeSub()
    const { subscribe } = installPhone({ permission: 'granted', subscription: existing })
    const { store } = apiFetch(VAPID_PUBLIC)
    try {
      const { turnOn } = await loadPush()
      expect(await turnOn('Sam')).toBeNull()
      expect(subscribe).not.toHaveBeenCalled()
      expect(store.pushSubs()).toHaveLength(1)
    } finally {
      store.close()
    }
  })

  it('reports clear messages when permission is denied, VAPID is off, save fails, or offline', async () => {
    installPhone({ requestPermission: async () => 'denied' })
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    const mod = await loadPush()
    expect(await mod.turnOn('Alex')).toContain('not allowed')
    expect(fetchSpy).not.toHaveBeenCalled()

    installPhone({ requestPermission: async () => 'granted' })
    const { store } = apiFetch(undefined)
    try {
      expect(await mod.turnOn('Alex')).toContain('not set up')
    } finally {
      store.close()
    }

    installPhone({ requestPermission: async () => 'granted' })
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (
      url.endsWith('/key')
        ? new Response(JSON.stringify({ key: VAPID_PUBLIC }), { status: 200 })
        : new Response('bad', { status: 500 })
    )))
    expect(await mod.turnOn('Alex')).toContain('Could not save')

    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('offline')
    }))
    expect(await mod.turnOn('Alex')).toContain('Could not turn on notifications')
  })

  it('handles offline unsubscribe, missing subscription in sendTest, and non-on refreshSubscription', async () => {
    const sub = makeSub()
    installPhone({ permission: 'granted', subscription: sub })
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('offline')
    }))
    const mod = await loadPush()
    await expect(mod.refreshSubscription('Alex')).resolves.toBeUndefined()
    await mod.turnOff()
    expect(sub.unsubscribe).toHaveBeenCalledTimes(1)
    expect(await mod.sendTest()).toBe(false)

    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    installPhone({ permission: 'granted', subscription: null })
    expect(await mod.sendTest()).toBe(false)
    await mod.refreshSubscription('Alex')
    await mod.turnOff()
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
