// What the app is waiting on while it opens, so the opening screen can say so instead of sitting
// there (Parth, 20 Dec 2026: "without keeping them in the dark"). One short line, and a way out
// when something fails.

export type BootProblem = 'offline' | 'server' | 'storage' | null

let step = 'Opening your saved copy'
let problem: BootProblem = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export const bootState = () => ({ step, problem })
export const onBoot = (fn: () => void) => {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}
export function bootStep(next: string) {
  if (next === step) return
  step = next
  emit()
}
export function bootProblem(next: BootProblem) {
  if (next === problem) return
  problem = next
  emit()
}

/** Resolves like the promise, or rejects once it has taken longer than ms. */
export function within<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms)
    p.then((v) => { clearTimeout(t); resolve(v) }, (e) => { clearTimeout(t); reject(e) })
  })
}

/** Starts again from the network: drops the saved app files (never the trip or unsent edits). */
export async function reloadFresh() {
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations()) ?? []
    await Promise.all(regs.map((r) => r.unregister()))
    if ('caches' in window) for (const k of await caches.keys()) if (k.startsWith('workbox-precache')) await caches.delete(k)
  } catch { /* reload anyway */ }
  location.reload()
}
