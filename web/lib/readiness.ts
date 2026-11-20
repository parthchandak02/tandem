// Whether this phone is ready to work with no signal: Home Screen app, saved trip copy,
// saved offline map, notifications on, and an empty outbox.
import { agoLabel } from '../../shared/time'
import type { MapState } from './offlineMap'
import type { PushState } from './push'

export type ReadyAction = 'map' | 'alerts'

export interface ReadyRow {
  key: 'home' | 'trip' | 'map' | 'alerts' | 'outbox'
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
