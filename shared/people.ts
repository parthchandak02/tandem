// Each traveller's standing details, kept across trips: who they rent cars with and the discount
// codes and memberships to use when booking. Never passport or card numbers.

import { cleanPrefs, DEFAULT_PREFS, type AlertPrefs } from './notify'

export interface Code {
  id: string
  label: string
  code: string
  notes: string
}

export interface Person {
  name: string
  rentalCar: string
  codes: Code[]
  /** Which reminders they get on their phones. */
  alerts: AlertPrefs
  updatedAt: string
}

export const DEFAULT_RENTAL = 'Avis'
const MAX_CODES = 30
const MAX_TEXT = 200

export const blankPerson = (name: string): Person => ({ name, rentalCar: DEFAULT_RENTAL, codes: [], alerts: { ...DEFAULT_PREFS }, updatedAt: '' })

const text = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, MAX_TEXT) : '')

/** Accepts only the fields Tandem knows, trimmed to sensible sizes. */
export function cleanPerson(name: string, raw: unknown): Person {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const codes = Array.isArray(r.codes) ? r.codes : []
  return {
    name,
    rentalCar: text(r.rentalCar) || DEFAULT_RENTAL,
    codes: codes.slice(0, MAX_CODES).map((c, i) => {
      const o = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>
      return { id: text(o.id) || `code-${i}`, label: text(o.label), code: text(o.code), notes: text(o.notes) }
    }).filter((c) => c.code),
    alerts: cleanPrefs(r.alerts),
    updatedAt: text(r.updatedAt),
  }
}

const CAR = /\b(rental car|car rental|car hire|rent a car)\b/i

/** The codes worth showing on a booking: anything naming the booking's company, and the rental car codes for a car. */
export function codesFor(people: Person[], what: string): { person: string; code: Code }[] {
  const text = what.toLowerCase()
  return people.flatMap((p) => p.codes.filter((c) => {
    const label = c.label.toLowerCase()
    const company = label.split(/\s+/)[0]
    return (company.length > 2 && text.includes(company)) || (CAR.test(what) && label.includes(p.rentalCar.toLowerCase()))
  }).map((code) => ({ person: p.name, code })))
}
