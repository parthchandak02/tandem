// Which reminders each person wants. Kept apart from the alerts themselves so a person's
// details can carry their choices without pulling in the whole alerts engine.

export const ALERT_KINDS = {
  book: 'Bookings coming due',
  cancel: 'Free cancellation ending',
  checklist: 'Checklist due dates',
  daily: 'Today and Tomorrow, on the trip',
  start: 'An hour before booked plans',
  weather: 'Rough weather on an outdoor day',
  partner: 'When your partner books something',
} as const
export type AlertKind = keyof typeof ALERT_KINDS
export type AlertPrefs = Record<AlertKind, boolean>
export const DEFAULT_PREFS: AlertPrefs = { book: true, cancel: true, checklist: true, daily: true, start: true, weather: true, partner: true }

export function cleanPrefs(raw: unknown): AlertPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return Object.fromEntries(Object.keys(DEFAULT_PREFS).map((k) => [k, typeof r[k] === 'boolean' ? r[k] : DEFAULT_PREFS[k as AlertKind]])) as AlertPrefs
}
