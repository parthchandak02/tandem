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

declare const __BUILT__: string

/**
 * The version a reload would open, when it isn't the one on screen. The saved copy answers when the
 * offline app is in charge, the server when it isn't. Each version is reported once per tab, so a
 * reload that somehow lands on the same page can't repeat itself.
 */
export async function otherVersion(): Promise<string | null> {
  try {
    const res = await fetch('/version.json', { cache: 'no-store', credentials: 'same-origin' })
    if (!res.ok) return null
    const { built } = (await res.json()) as { built?: unknown }
    if (typeof built !== 'string' || !built || built === __BUILT__) return null
    if (sessionStorage.getItem('tandemUpdateTo') === built) return null
    sessionStorage.setItem('tandemUpdateTo', built)
    return built
  } catch {
    return null
  }
}

export function useUpdate(): (() => void) | null {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (import.meta.env.DEV) return
    const opened = Date.now()
    let touched = false
    const touch = () => { touched = true }
    window.addEventListener('pointerdown', touch, { once: true })
    window.addEventListener('keydown', touch, { once: true })

    const onNew = () => {
      if (!touched && Date.now() - opened < FRESH_MS) location.reload()
      else setReady(true)
    }
    // The browser says once when a new version takes over, and a page that was still starting or
    // asleep misses it and would stay old with no prompt (Parth, 25 Dec 2026). So the page also
    // compares versions itself: on opening, half a minute later (a version found on opening has
    // downloaded by then), on coming back, and every 10 minutes.
    const compare = () => {
      if (document.visibilityState === 'visible') void otherVersion().then((v) => { if (v) onNew() })
    }
    compare()
    const soon = setTimeout(compare, 30_000)
    const compareTimer = setInterval(compare, CHECK_MS)
    document.addEventListener('visibilitychange', compare)
    window.addEventListener('pageshow', compare)
    const stopComparing = () => {
      clearTimeout(soon)
      clearInterval(compareTimer)
      document.removeEventListener('visibilitychange', compare)
      window.removeEventListener('pageshow', compare)
    }

    // The view-only copy runs without the offline app, unless this phone installed it earlier
    // (signed in, then signed out): that copy still needs updating, or it shows an old site.
    if (!('serviceWorker' in navigator) || (VIEW && !navigator.serviceWorker.controller)) return stopComparing

    // The browser says when a different version takes over this page. A page that had none before
    // is just installing the app for the first time, which needs no reload.
    const sw = navigator.serviceWorker
    let installed = !!sw.controller
    const onChange = () => {
      if (!installed) {
        installed = true
        return
      }
      onNew()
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
      stopComparing()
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
