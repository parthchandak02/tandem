// Browser localStorage, or null on the server and when storage is blocked.
export function browserStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : (window.localStorage ?? null)
  } catch {
    return null
  }
}
