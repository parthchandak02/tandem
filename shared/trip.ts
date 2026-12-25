// TripDoc -> typed Trip used by screens, budget and validation.

import { parseList } from './changes'
import { canonical, toBool, toIsoDate, toNumber, toTime, type Row, type TripDoc } from './doc'
import type { DataTab } from './format'
import { readPlacePhotos, type Photo } from './placePhotos'

export interface Audit {
  updatedAt: string
  updatedBy: string
}
export interface Day extends Audit {
  id: string
  day: number
  date: string
  /** Where the day happens, a few words like "Kaikōura" or "Wānaka to Haast Pass". */
  area: string
  title: string
  /** The day's picture: one of the built-in drawings (shared/drawings.ts) or a link to an image. */
  drawing: string
  nightAt: string
  weather: string
  /** The day's own photo: used when it is pinned, or when none of its plans' places has one. */
  photo: string
  photoCredit: string
  /** Keep the day's own photo even when its plans change. */
  photoPinned?: boolean
  /** A note when lunch or dinner is included somewhere, like "Included on the canyon trip". */
  lunch: string
  dinner: string
}
export interface Item extends Audit {
  id: string
  day: number
  date: string
  start: string
  end: string
  slot: string
  timeZone: string
  kind: string
  plan: string
  where: string
  mapsUrl: string
  status: string
  energy: string
  costPerPerson: number | null
  costTotal: number | null
  currency: string
  bookingId: string
  link: string
  notes: string
  planB: string
  done: boolean
  placeId: string
  /** Set when someone drags the day. It places plans with no time; the clock places the rest. */
  order: number | null
  /** Travel, Adventure, Explore or Relax, as set; empty means work it out from the kind. */
  mix: string
  /** Lunch or Dinner on a meal plan; empty means work it out from the time. */
  meal: string
  /** How it was, 1 to 5, once done; null until someone rates it. */
  rating: number | null
  /** A line about how it was, in the travellers' words. */
  review: string
}
export interface Booking extends Audit {
  id: string
  priority: string
  bookBy: string
  what: string
  forWhen: string
  itemIds: string[]
  booked: boolean
  confirmation: string
  costTotal: number | null
  currency: string
  terms: string
  cancelBy: string
  /** Where it was booked, like "Chase Travel" or "Air NZ". */
  bookedVia?: string
  /** What the price covers, short: "1 carry-on 7 kg + 1 checked 23 kg each". */
  includes?: string
  link: string
  bookedBy: string
  /** Someone said they're booking this now, so the other person doesn't book it twice. */
  startedBy: string
  startedAt: string
  kind: string
  why: string
  rating: string
  research: Research
}
/** What helps choose between options. Pros and cons are short phrases; reviews is one sentence. */
export interface Research {
  photos: string[]
  photoCredit: string
  pros: string[]
  cons: string[]
  reviewCount: number | null
  reviews: string
}
export interface Stay extends Audit {
  id: string
  base: string
  checkIn: string
  checkOut: string
  place: string
  type: string
  pick: string
  pricePerNight: number | null
  total: number | null
  currency: string
  why: string
  tip: string
  rating: string
  address: string
  link: string
  bookingId: string
  placeId: string
  votes: string[]
  kind: string
  amenities: string[]
  cancelBy: string
  /** True or false when known; null when nobody has checked. */
  refundable: boolean | null
  research: Research
}
export interface Flight extends Audit {
  id: string
  flightNumber: string
  airline: string
  from: string
  to: string
  depart: string
  arrive: string
  seat: string
  confirmation: string
  bookingId: string
}
export interface Expense extends Audit {
  id: string
  date: string
  description: string
  category: string
  amount: number | null
  currency: string
  paidBy: string
  itemId: string
}
export interface ChecklistItem extends Audit {
  id: string
  category: string
  due: string
  task: string
  done: boolean
  notes: string
  /** Where to do it: an official form, a shop, a booking page. */
  link: string
  /** Packing only: whose bag it goes in, or blank for a shared thing. */
  forWho: string
  /** Packing only: how many to take. */
  count: number
  /** Packing only: its part of the suitcase, like Water or Shoes. */
  group: string
  /** Packing only: nobody owns it yet. */
  toBuy: boolean
}
export interface Wish extends Audit {
  id: string
  wish: string
  priority: string
  inPlan: string
  itemIds: string[]
  whereWhy: string
}
export interface Place extends Audit {
  id: string
  name: string
  lat: number
  lng: number
  kind: string
  source: string
  checked: boolean
  /** One real photo of the place; a day shows its main plan's place photo. */
  photo?: string
  photoCredit?: string
  /** Every photo of the place, the main one first, each with its own credit. */
  photos?: Photo[]
}

export interface TripDocument extends Audit {
  id: string
  title: string
  kind: string
  /** Whose it is, or blank for both. */
  forWho: string
  link: string
  /** Path of an uploaded copy on the Mac mini, like /files/nz/ab12cd.pdf. */
  file: string
  fileName: string
  linkedTo: string[]
  notes: string
}

/** What one traveller picked to wear on one day. */
export interface Outfit extends Audit {
  id: string
  day: number
  who: string
  pieces: string[]
  notes: string
}

export interface DeletedRow {
  tab: Exclude<DataTab, 'Days'>
  id: string
  label: string
  from: string
}

export interface Trip {
  id: string
  sheetId: string
  name: string
  travellers: string[]
  startDate: string
  endDate: string
  homeCurrency: string
  localCurrency: string
  fxRate: number
  timeZone: string
  formatVersion: string
  coverPhoto: string
  plannedExtras: { label: string; amount: number }[]
  days: Day[]
  items: Item[]
  bookings: Booking[]
  stays: Stay[]
  flights: Flight[]
  expenses: Expense[]
  checklist: ChecklistItem[]
  wishlist: Wish[]
  places: Place[]
  documents: TripDocument[]
  outfits: Outfit[]
  /** Set aside, not gone: every screen and rule ignores these until someone restores them. */
  deleted: DeletedRow[]
  doc: TripDoc
}

const gone = (r: Row) => toBool(r.Deleted)
/** A rating from 1 to 5, or null for anything else. */
const stars = (s: string | undefined) => {
  const n = toNumber(s ?? '')
  return n !== null && n >= 1 && n <= 5 ? Math.round(n) : null
}
const live = (r: Row) => !gone(r)
const phrases = (s: string | undefined) => (s ?? '').split('|').map((x) => x.trim()).filter(Boolean)
const research = (r: Row): Research => ({
  photos: (r.Photos ?? '').split(/[\s,]+/).map((x) => x.trim()).filter(Boolean),
  photoCredit: r['Photo credit'] ?? '',
  pros: phrases(r.Pros),
  cons: phrases(r.Cons),
  reviewCount: toNumber(r['Review count']),
  reviews: r.Reviews ?? '',
})
const audit = (r: Row): Audit => ({ updatedAt: r['Updated at'] ?? '', updatedBy: r['Updated by'] ?? '' })
const list = (s: string | undefined) => (s ?? '').split(/[,\s]+/).map((x) => x.trim()).filter(Boolean)
const dayNum = (s: string | undefined) => {
  const m = (s ?? '').match(/-?\d+/)
  return m ? Number(m[0]) : NaN
}

export function parseTrip(doc: TripDoc): Trip {
  const s = doc.settings
  const local = s['local currency'] ?? ''
  const t = doc.tabs

  const plannedExtras = Object.entries(s)
    .filter(([k]) => k.startsWith('planned '))
    .map(([k, v]) => ({ label: k.slice(8).replace(/^./, (c) => c.toUpperCase()), amount: toNumber(v) ?? 0 }))

  return {
    id: doc.tripId,
    sheetId: doc.sheetId,
    name: s['name'] ?? 'Untitled trip',
    travellers: (s['travellers'] ?? '').split(/,| and /).map((x) => x.trim()).filter(Boolean),
    startDate: toIsoDate(s['start date'] ?? ''),
    endDate: toIsoDate(s['end date'] ?? ''),
    homeCurrency: s['home currency'] ?? 'USD',
    localCurrency: local,
    fxRate: toNumber(s['fx rate'] ?? '') ?? 1,
    timeZone: s['time zone'] ?? 'UTC',
    formatVersion: s['format version'] ?? '',
    coverPhoto: s['cover photo'] ?? '',
    plannedExtras,
    // A day outside the trip dates is set aside, so changing the dates back restores it as it was.
    days: t.Days.filter(live).map((r) => ({
      ...audit(r),
      id: r.ID,
      day: dayNum(r.Day),
      date: toIsoDate(r.Date),
      area: r.Area ?? '',
      title: r.Title ?? '',
      drawing: r.Drawing ?? '',
      nightAt: r['Night at'] ?? '',
      weather: r['Weather note'] ?? '',
      photo: r.Photo ?? '',
      photoCredit: r['Photo credit'] ?? '',
      photoPinned: toBool(r['Photo pinned']),
      lunch: r.Lunch ?? '',
      dinner: r.Dinner ?? '',
    })).sort((a, b) => a.day - b.day),
    items: t.Itinerary.filter(live).map((r) => ({
      ...audit(r),
      id: r.ID,
      day: dayNum(r.Day),
      date: toIsoDate(r.Date),
      start: toTime(r.Start),
      end: toTime(r.End),
      slot: r.Slot ?? '',
      timeZone: r['Time zone'] ?? '',
      kind: r.Kind ?? '',
      plan: r.Plan ?? '',
      where: r.Where ?? '',
      mapsUrl: r['Maps URL'] ?? '',
      status: r.Status ?? '',
      energy: r.Energy ?? '',
      costPerPerson: toNumber(r['Cost per person']),
      costTotal: toNumber(r['Cost total']),
      currency: r.Currency || local,
      bookingId: r['Booking ID'] ?? '',
      link: r.Link ?? '',
      notes: r.Notes ?? '',
      planB: r['Plan B'] ?? '',
      done: toBool(r.Done),
      placeId: r['Place ID'] ?? '',
      order: toNumber(r.Order),
      mix: r.Mix ?? '',
      meal: r.Meal ?? '',
      rating: stars(r.Rating),
      review: r.Review ?? '',
    })),
    bookings: t.Bookings.filter(live).map((r) => ({
      ...audit(r),
      id: r.ID,
      priority: r.Priority ?? '',
      bookBy: toIsoDate(r['Book by']),
      what: r.What ?? '',
      forWhen: r.For ?? '',
      itemIds: list(r['Item IDs']),
      booked: toBool(r.Booked),
      confirmation: r.Confirmation ?? '',
      costTotal: toNumber(r['Cost total']),
      currency: r.Currency || local,
      terms: r.Terms ?? '',
      cancelBy: toIsoDate(r['Cancel by']),
      bookedVia: r['Booked via'] ?? '',
      includes: r.Includes ?? '',
      link: r.Link ?? '',
      bookedBy: r['Booked by'] ?? '',
      startedBy: r['Started by'] ?? '',
      startedAt: r['Started at'] ?? '',
      kind: r.Kind ?? '',
      why: r.Why ?? '',
      rating: r.Rating ?? '',
      research: research(r),
    })),
    stays: t.Stays.filter(live).map((r) => ({
      ...audit(r),
      id: r.ID,
      base: r.Base ?? '',
      checkIn: toIsoDate(r['Check-in']),
      checkOut: toIsoDate(r['Check-out']),
      place: r.Place ?? '',
      type: r.Type ?? '',
      pick: r.Pick ?? '',
      pricePerNight: toNumber(r['Price per night']),
      total: toNumber(r.Total),
      currency: r.Currency || local,
      why: r.Why ?? '',
      tip: r.Tip ?? '',
      rating: r.Rating ?? '',
      address: r.Address ?? '',
      link: r.Link ?? '',
      bookingId: r['Booking ID'] ?? '',
      placeId: r['Place ID'] ?? '',
      votes: parseList(r.Votes ?? ''),
      kind: r.Kind ?? '',
      amenities: (r.Amenities ?? '').split(',').map((x) => x.trim()).filter(Boolean),
      cancelBy: toIsoDate(r['Cancel by']),
      refundable: (r.Refundable ?? '').trim() === '' ? null : toBool(r.Refundable),
      research: research(r),
    })),
    flights: t.Flights.filter(live).map((r) => ({
      ...audit(r),
      id: r.ID,
      flightNumber: r['Flight number'] ?? '',
      airline: r.Airline ?? '',
      from: r.From ?? '',
      to: r.To ?? '',
      depart: r.Depart ?? '',
      arrive: r.Arrive ?? '',
      seat: r.Seat ?? '',
      confirmation: r.Confirmation ?? '',
      bookingId: r['Booking ID'] ?? '',
    })),
    expenses: t.Expenses.filter(live).map((r) => ({
      ...audit(r),
      id: r.ID,
      date: toIsoDate(r.Date),
      description: r.Description ?? '',
      category: r.Category ?? '',
      amount: toNumber(r.Amount),
      currency: r.Currency || local,
      paidBy: r['Paid by'] ?? '',
      itemId: r['Item ID'] ?? '',
    })),
    checklist: t.Checklist.filter(live).map((r) => ({
      ...audit(r),
      id: r.ID,
      category: r.Category ?? '',
      due: r.Due ?? '',
      task: r.Task ?? '',
      done: toBool(r.Done),
      notes: r.Notes ?? '',
      link: r.Link ?? '',
      forWho: r.For ?? '',
      count: Math.max(1, Math.round(toNumber(r.Count) ?? 1)),
      group: r.Group ?? '',
      toBuy: toBool(r['To buy']),
    })),
    wishlist: t.Wishlist.filter(live).map((r) => ({
      ...audit(r),
      id: r.ID,
      wish: r.Wish ?? '',
      priority: r.Priority ?? '',
      inPlan: r['In plan'] ?? '',
      itemIds: list(r['Item IDs']),
      whereWhy: r['Where and why'] ?? '',
    })),
    // A place without usable coordinates has no pin, so it never reaches the map.
    places: t.Places.filter(live).flatMap((r) => {
      const lat = toNumber(r.Lat)
      const lng = toNumber(r.Lng)
      if (lat === null || lng === null) return []
      return [{ ...audit(r), id: r.ID, name: r.Name ?? '', lat, lng, kind: r.Kind ?? '', source: r.Source ?? '', checked: toBool(r.Checked), photo: r.Photo ?? '', photoCredit: r['Photo credit'] ?? '', photos: readPlacePhotos(r) }]
    }),
    documents: (t.Documents ?? []).filter(live).map((r) => ({
      ...audit(r),
      id: r.ID,
      title: r.Title ?? '',
      kind: r.Kind ?? '',
      forWho: r.For ?? '',
      link: r.Link ?? '',
      file: r.File ?? '',
      fileName: r['File name'] ?? '',
      linkedTo: list(r['Linked to']),
      notes: r.Notes ?? '',
    })),
    outfits: (t.Outfits ?? []).filter(live).map((r) => ({
      ...audit(r),
      id: r.ID,
      day: dayNum(r.Day),
      who: r.Who ?? '',
      pieces: phrases(r.Pieces),
      notes: r.Notes ?? '',
    })),
    deleted: [
      ...t.Itinerary.filter(gone).map((r): DeletedRow => ({ tab: 'Itinerary', id: r.ID, label: r.Plan ?? '', from: `Day ${r.Day}` })),
      ...t.Checklist.filter(gone).map((r): DeletedRow => ({ tab: 'Checklist', id: r.ID, label: r.Task ?? '', from: r.Category === 'Packing' ? 'Packing list' : 'Checklist' })),
      ...t.Expenses.filter(gone).map((r): DeletedRow => ({ tab: 'Expenses', id: r.ID, label: r.Description ?? '', from: 'Spending' })),
      ...(t.Documents ?? []).filter(gone).map((r): DeletedRow => ({ tab: 'Documents', id: r.ID, label: r.Title ?? '', from: 'Documents' })),
      ...(t.Outfits ?? []).filter(gone).map((r): DeletedRow => ({ tab: 'Outfits', id: r.ID, label: `${r.Who ?? ''}'s clothes`, from: `Day ${dayNum(r.Day)}` })),
      ...t.Bookings.filter(gone).map((r): DeletedRow => ({ tab: 'Bookings', id: r.ID, label: r.What ?? '', from: 'Bookings' })),
      ...t.Stays.filter(gone).map((r): DeletedRow => ({ tab: 'Stays', id: r.ID, label: r.Place ?? '', from: 'Stays' })),
      ...t.Flights.filter(gone).map((r): DeletedRow => ({ tab: 'Flights', id: r.ID, label: [r['Flight number'], r.From && r.To ? `${r.From} to ${r.To}` : ''].filter(Boolean).join(', '), from: 'Flights' })),
      ...t.Wishlist.filter(gone).map((r): DeletedRow => ({ tab: 'Wishlist', id: r.ID, label: r.Wish ?? '', from: 'Ideas' })),
      ...t.Places.filter(gone).map((r): DeletedRow => ({ tab: 'Places', id: r.ID, label: r.Name ?? '', from: 'Places' })),
    ],
    doc,
  }
}

/** Currency-aware conversion: amounts are local or home, nothing else in v1. */
export function toHome(trip: Trip, amount: number, currency: string): number {
  return currency === trip.homeCurrency ? amount : amount * trip.fxRate
}

export { canonical }
