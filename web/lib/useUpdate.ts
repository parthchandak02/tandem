// Tells the app when a newer version is ready, and leaves the moment to reload to the person using
// it, so an update never lands in the middle of typing or at a counter.
import { useEffect, useRef, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'

const CHECK_MS = 30 * 60 * 1000
const RELOAD_WAIT_MS = 1500

export function useUpdate(): (() => void) | null {
  const [ready, setReady] = useState(false)
  const apply = useRef<(reload?: boolean) => Promise<void>>(async () => {})

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined
    let check = () => {}
    apply.current = registerSW({
      onNeedRefresh: () => setReady(true),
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

  const reload = () => {
    // The new version takes over first, so the reload can't land back on the old one. The timer
    // covers a phone where that takeover is never announced.
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
    void apply.current(true)
    setTimeout(() => location.reload(), RELOAD_WAIT_MS)
  }
  return ready ? reload : null
}
