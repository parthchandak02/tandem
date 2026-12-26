// Whether this phone is ready to work with no signal: Home Screen app, saved trip copy,
// saved offline map, booking files saved, notifications on, and an empty outbox.
import { agoLabel } from '../../shared/time'
import type { ReadyKey, ReadinessRowSummary, ReadinessSummary } from '../../shared/readiness'
import type { MapState } from './offlineMap'
import type { PushState } from './push'

export type { ReadyKey, ReadinessRowSummary, ReadinessSummary }

export type ReadyAction = 'map' | 'files' | 'alerts'

export interface ReadyRow {
  key: ReadyKey
  label: string
  detail: string
  status: 'ok' | 'fix'
  action?: ReadyAction
  actionLabel?: string
}

export interface ReadinessInput {
  standalone: boolean
  synced: string | null
  now: number
  map: MapState | null
  push: PushState | null
  queued: number
  /** Uploaded document files on the trip, and how many of them are in this phone's cache. */
  files: number
  filesSaved: number
}

export const isStandalone = (): boolean =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as { standalone?: boolean }).standalone === true)

export function phoneReadiness(input: ReadinessInput): ReadyRow[] {
  const tripSaved = !!input.synced && Number.isFinite(Date.parse(input.synced))
  const mapSaved = !!input.map?.saved
  const mapDetail = mapSaved
    ? `Saved, ${Math.max(1, Math.round((input.map?.bytes ?? 0) / 1_000_000))} MB`
    : 'Towns and main roads only'
  const alertsOk = input.push === 'on'
  const alertsDetail = alertsOk
    ? 'Notifications on'
    : input.push === 'blocked'
      ? 'Blocked in phone Settings'
      : input.push === 'needs-home-screen'
        ? 'Add to Home Screen first'
        : input.push === 'unsupported'
          ? 'Not available in this browser'
          : 'Off on this phone'
  return [
    {
      key: 'home',
      label: input.standalone ? 'On Home Screen' : 'Add to Home Screen',
      detail: input.standalone ? 'Opened from Home Screen' : 'Safari: Share, then Add to Home Screen',
      status: input.standalone ? 'ok' : 'fix',
    },
    {
      key: 'trip',
      label: tripSaved ? 'Trip saved on this phone' : 'Trip not saved yet',
      detail: tripSaved ? agoLabel(input.synced, input.now) : 'Not synced yet',
      status: tripSaved ? 'ok' : 'fix',
    },
    {
      key: 'map',
      label: mapSaved ? 'Offline map saved' : 'Save the offline map',
      detail: mapDetail,
      status: mapSaved ? 'ok' : 'fix',
      ...(mapSaved ? {} : { action: 'map' as const, actionLabel: 'Save map' }),
    },
    ...(input.files > 0
      ? [
          input.filesSaved >= input.files
            ? { key: 'files' as const, label: 'Files saved on this phone', detail: `${input.files} of ${input.files}`, status: 'ok' as const }
            : {
                key: 'files' as const,
                label: 'Save files',
                detail: `${input.filesSaved} of ${input.files} saved`,
                status: 'fix' as const,
                action: 'files' as const,
                actionLabel: 'Save files',
              },
        ]
      : []),
    {
      key: 'alerts',
      label: alertsOk ? 'Alerts on' : 'Turn on alerts',
      detail: alertsDetail,
      status: alertsOk ? 'ok' : 'fix',
      ...(alertsOk ? {} : { action: 'alerts' as const, actionLabel: 'Alerts' }),
    },
    {
      key: 'outbox',
      label: input.queued === 0 ? 'Nothing waiting to sync' : `${input.queued} waiting to sync`,
      detail: input.queued === 0 ? 'All edits sent' : 'Connect to send your edits',
      status: input.queued === 0 ? 'ok' : 'fix',
    },
  ]
}

const STALE_MS = 3 * 86_400_000

const FIX_LABELS: Record<ReadyKey, string> = {
  home: 'Add to Home Screen',
  trip: 'Trip not saved yet',
  map: 'Save the offline map',
  files: 'Save files',
  alerts: 'Turn on alerts',
  outbox: 'Edits waiting to sync',
}

export interface OtherPhoneStatus {
  state: 'ready' | 'fix' | 'missing'
  line: string
  checked: string
  fixes: { key: ReadyKey; label: string; detail: string }[]
}

/** Summarises another traveller's phone readiness for the menu: ready, N to fix, or Not seen yet. */
export function otherPhoneReadiness(name: string, summary: ReadinessSummary | null | undefined, now: number): OtherPhoneStatus {
  const at = summary?.at ? Date.parse(summary.at) : NaN
  if (!summary || !Number.isFinite(at) || now - at > STALE_MS) {
    return { state: 'missing', line: `${name}'s phone: Not seen yet`, checked: '', fixes: [] }
  }
  const checked = `checked ${agoLabel(summary.at, now).replace(/^Synced /, '')}`
  const fixes = summary.rows
    .filter((r) => r.status === 'fix')
    .map((r) => ({ key: r.key, label: r.label || FIX_LABELS[r.key] || r.key, detail: r.detail }))
  if (fixes.length === 0) {
    return { state: 'ready', line: `${name}'s phone: ready`, checked, fixes: [] }
  }
  return { state: 'fix', line: `${name}'s phone: ${fixes.length} to fix`, checked, fixes }
}
