// Notifications on this phone. On an iPhone they only work once Tandem is added to the Home
// Screen and opened from there, so the app says so instead of showing a button that can't work.

import { api, VIEW } from './view'

export type PushState = 'on' | 'off' | 'blocked' | 'needs-home-screen' | 'unsupported'

const standalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

export async function pushState(): Promise<PushState> {
  if (VIEW) return 'unsupported'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return isIos() && !standalone() ? 'needs-home-screen' : 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  return sub && Notification.permission === 'granted' ? 'on' : 'off'
}

const keyBytes = (base64url: string) => {
  const s = atob(base64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64url.length / 4) * 4, '='))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}

const post = (path: string, body: unknown) => fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' })

/** Asks permission, subscribes and tells the Mac mini. Must run from a tap. Returns an error, or null. */
export async function turnOn(who: string): Promise<string | null> {
  try {
    if ((await Notification.requestPermission()) !== 'granted') return 'Notifications were not allowed. You can allow them in Settings.'
    const res = await fetch(api('/api/push/key'), { credentials: 'same-origin' })
    if (!res.ok) return 'Notifications are not set up on the server yet.'
    const { key } = (await res.json()) as { key: string }
    const reg = await navigator.serviceWorker.ready
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }))
    const saved = await post(api('/api/push/subscribe'), { who, zone: zone(), sub: sub.toJSON() })
    return saved.ok ? null : 'Could not save. Try again with signal.'
  } catch {
    return 'Could not turn on notifications. Try again with signal.'
  }
}

export async function turnOff(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return
  await post(api('/api/push/unsubscribe'), { endpoint: sub.endpoint }).catch(() => null)
  await sub.unsubscribe()
}

export async function sendTest(): Promise<boolean> {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return false
  return (await post(api('/api/push/test'), { endpoint: sub.endpoint }).catch(() => null))?.ok ?? false
}

/** Each time the app opens, the phone re-sends its zone: abroad, morning reminders follow the local clock. */
export async function refreshSubscription(who: string): Promise<void> {
  if ((await pushState()) !== 'on') return
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (sub) await post(api('/api/push/subscribe'), { who, zone: zone(), sub: sub.toJSON() }).catch(() => null)
}
