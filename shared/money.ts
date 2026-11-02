// Every amount reads the same way: the travellers' home currency first, then the amount as it was
// paid or priced (or the local equivalent) in smaller type underneath.
import type { BudgetLine } from './budget'
import { toHome, type Trip } from './trip'

export interface Shown {
  main: string
  sub: string
}

export function fmt(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount)
  } catch {
    // A code the browser doesn't know still shows, just without a symbol.
    return `${Math.round(amount).toLocaleString('en-US')} ${currency}`
  }
}

export function money(trip: Trip, amount: number, currency = trip.localCurrency): Shown {
  const main = fmt(toHome(trip, amount, currency), trip.homeCurrency)
  if (currency !== trip.homeCurrency) return { main, sub: fmt(amount, currency) }
  if (trip.localCurrency && trip.localCurrency !== trip.homeCurrency) return { main, sub: fmt(amount / (trip.fxRate || 1), trip.localCurrency) }
  return { main, sub: '' }
}

export const moneyLine = (trip: Trip, line: BudgetLine): Shown => ({
  main: fmt(line.home, trip.homeCurrency),
  sub: trip.localCurrency !== trip.homeCurrency ? fmt(line.local, trip.localCurrency) : '',
})
