// New versions take over by themselves: the service worker skips waiting, so a phone can never be
// stuck on an old copy because nobody tapped a button (a Safari tab can stay open for weeks). The
// page you're on keeps running until you choose to reload, so an update never lands mid-typing;
// right after opening, with nothing touched yet, it reloads at once since nothing can be lost.
import { VIEW } from './view'
import { useEffect, useState } from 'react'

const CHECK_MS = 10 * 60 * 1000
/** Once a new version is in charge, a minute with no taps, typing or scrolling reloads onto it. */
const IDLE_MS = 60_000
/** Just opened and untouched: an update found now is applied at once. */
const FRESH_MS = 12_000

export function useUpdate(): (() => void) | null {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    // The view-only copy runs without the offline app, unless this phone installed it earlier
    // (signed in, then signed out): that copy still needs updating, or it shows an old site.
    if (!('serviceWorker' in navigator) || import.meta.env.DEV || (VIEW && !navigator.serviceWorker.controller)) return
    const opened = Date.now()
    let touched = false
    const touch = () => { touched = true }
    window.addEventListener('pointerdown', touch, { once: true })
    window.addEventListener('keydown', touch, { once: true })

    // The browser says when a different version takes over this page. A page that had none before
    // is just installing the app for the first time, which needs no reload.
    const sw = navigator.serviceWorker
    let installed = !!sw.controller
    const onChange = () => {
      if (!installed) {
        installed = true
        return
      }
      if (!touched && Date.now() - opened < FRESH_MS) location.reload()
      else setReady(true)
    }
    sw.addEventListener('controllerchange', onChange)
    // A version built before this change waits for a nudge; give it one so it takes over too.
    const nudge = (reg: ServiceWorkerRegistration) => reg.waiting?.postMessage({ type: 'SKIP_WAITING' })

    let timer: ReturnType<typeof setInterval> | undefined
    let reg: ServiceWorkerRegistration | null = null
    const check = () => {
      if (reg && navigator.onLine && document.visibilityState === 'visible') void reg.update().then(() => reg && nudge(reg)).catch(() => {})
    }
    void sw.register('/sw.js', { scope: '/' }).then((r) => {
      reg = r
      nudge(r)
      r.addEventListener('updatefound', () => {
        const next = r.installing
        next?.addEventListener('statechange', () => { if (next.state === 'installed') nudge(r) })
      })
      timer = setInterval(check, CHECK_MS)
    }).catch(() => {})
    // A Home Screen app or a Safari tab can stay open for days, so coming back to it is a reason to look.
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      sw.removeEventListener('controllerchange', onChange)
    }
  }, [])

  // Parth, 26 Nov 2026: an open tab kept showing an old screen for hours. Once the new version is in
  // charge, the page reloads by itself after a minute of no use, or the moment it comes back on
  // screen, but never while someone is typing. Edits made offline are saved first, so none are lost.
  useEffect(() => {
    if (!ready) return
    let last = Date.now()
    const busy = () => { last = Date.now() }
    const typing = () => {
      const el = document.activeElement as HTMLElement | null
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
    }
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const
    for (const e of events) window.addEventListener(e, busy, { passive: true, capture: true })
    const tick = setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - last >= IDLE_MS && !typing()) location.reload()
    }, 5_000)
    const back = () => { if (document.visibilityState === 'visible' && !typing()) location.reload() }
    document.addEventListener('visibilitychange', back)
    return () => {
      clearInterval(tick)
      document.removeEventListener('visibilitychange', back)
      for (const e of events) window.removeEventListener(e, busy, { capture: true })
    }
  }, [ready])

  // The new version is already in charge, so a plain reload lands on it.
  return ready ? () => location.reload() : null
}
