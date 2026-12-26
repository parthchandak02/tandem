// Summary of a phone's no-signal readiness, posted by the menu so the other phone can see it.
export const READY_KEYS = ['home', 'trip', 'map', 'files', 'alerts', 'outbox'] as const
export type ReadyKey = (typeof READY_KEYS)[number]
export type ReadyStatus = 'ok' | 'fix'

export interface ReadinessRowSummary {
  key: ReadyKey
  status: ReadyStatus
  detail: string
  label?: string
}

export interface ReadinessSummary {
  who: string
  at: string
  rows: ReadinessRowSummary[]
}
