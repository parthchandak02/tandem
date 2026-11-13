// Tells the app when a newer version is ready, and leaves the moment to reload to the person using
// it, so an update never lands in the middle of typing or at a counter.
import { VIEW } from './view'
import { useEffect, useRef, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'

const CHECK_MS = 30 * 60 * 1000
const RELOAD_WAIT_MS = 1500
/** Just opened and untouched: an update found now is applied at once, since nothing can be lost. */
const FRESH_MS = 12_000

export function useUpdate(): (() => void) | null {
  const [ready, setReady] = useState(false)
  const apply = useRef<(reload?: boolean) => Promise<void>>(async () => {})

  useEffect(() => {
    // The view-only copy runs without the offline app, so there is nothing to update.
    if (VIEW) return
    let timer: ReturnType<typeof setInterval> | undefined
    let check = () => {}
    const opened = Date.now()
    let touched = false
    const touch = () => { touched = true }
    window.addEventListener('pointerdown', touch, { once: true })
    window.addEventListener('keydown', touch, { once: true })
    apply.current = registerSW({
      onNeedRefresh: () => {
        if (!touched && Date.now() - opened < FRESH_MS) return void reloadNow(apply.current)
        setReady(true)
      },
      onRegisteredSW: (_url, registration) => {
        if (!registration) return
        check = () => {
          if (navigator.onLine && document.visibilityState === 'visible') void registration.update().catch(() => {})
        }
        timer = setInterval(check, CHECK_MS)
      },
    })
    // A Home Screen app can stay open for days, so coming back to it counts as a reason to look.
    const onShow = () => check()
    document.addEventListener('visibilitychange', onShow)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [])

  return ready ? () => reloadNow(apply.current) : null
}

function reloadNow(apply: (reload?: boolean) => Promise<void>) {
  // The new version takes over first, so the reload can't land back on the old one. The timer
  // covers a phone where that takeover is never announced.
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
  void apply(true)
  setTimeout(() => location.reload(), RELOAD_WAIT_MS)
}
