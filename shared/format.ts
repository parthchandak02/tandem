// Trip Sheet Format v1: the contract between the sheet, the app and Claude.
// Columns are matched by header name, never by position. Unknown columns are ignored.

export const FORMAT_VERSION = '1'

export const DATA_TABS = [
  'Days',
  'Itinerary',
  'Bookings',
  'Stays',
  'Flights',
  'Expenses',
  'Checklist',
  'Wishlist',
  'Places',
  'Documents',
  'Outfits',
] as const
export type DataTab = (typeof DATA_TABS)[number]

export const ID_PREFIX: Record<DataTab, string> = {
  Days: 'dy',
  Itinerary: 'it',
  Bookings: 'bk',
  Stays: 'st',
  Flights: 'fl',
  Expenses: 'ex',
  Checklist: 'ck',
  Wishlist: 'wi',
  Places: 'pl',
  Documents: 'dc',
  Outfits: 'of',
}

const AUDIT = ['Updated at', 'Updated by']

/** What helps choose between options: photos, short pros and cons, and what reviewers say. */
const OPTION = ['Photos', 'Photo credit', 'Pros', 'Cons', 'Review count', 'Reviews']

export const COLUMNS: Record<DataTab, string[]> = {
  Days: ['ID', 'Day', 'Date', 'Area', 'Title', 'Drawing', 'Night at', 'Weather note', 'Photo', 'Photo credit', 'Photo pinned', 'Lunch', 'Dinner', 'Deleted', ...AUDIT],
  Itinerary: [
    'ID', 'Day', 'Date', 'Start', 'End', 'Slot', 'Time zone', 'Kind', 'Plan', 'Where', 'Maps URL',
    'Status', 'Energy', 'Cost per person', 'Cost total', 'Currency', 'Booking ID', 'Link',
    'Notes', 'Plan B', 'Done', 'Place ID', 'Order', 'Mix', 'Meal', 'Rating', 'Review', 'Deleted', ...AUDIT,
  ],
  Bookings: [
    'ID', 'Priority', 'Book by', 'What', 'For', 'Item IDs', 'Booked', 'Confirmation',
    'Cost total', 'Currency', 'Terms', 'Cancel by', 'Link', 'Booked via', 'Includes', 'Booked by', 'Started by', 'Started at', 'Kind', 'Why', 'Rating', ...OPTION, 'Deleted', ...AUDIT,
  ],
  Stays: [
    'ID', 'Base', 'Check-in', 'Check-out', 'Place', 'Type', 'Pick', 'Price per night', 'Total',
    'Currency', 'Why', 'Tip', 'Rating', 'Address', 'Link', 'Booking ID', 'Place ID', 'Votes', 'Kind', 'Amenities', 'Cancel by', 'Refundable', ...OPTION, 'Deleted', ...AUDIT,
  ],
  Flights: [
    'ID', 'Flight number', 'Airline', 'From', 'To', 'Depart', 'Arrive', 'Seat', 'Confirmation',
    'Booking ID', 'Deleted', ...AUDIT,
  ],
  Expenses: [
    'ID', 'Date', 'Description', 'Category', 'Amount', 'Currency', 'Paid by', 'Item ID', 'Deleted', ...AUDIT,
  ],
  // Category Packing is the packing list: For names whose bag it goes in (blank is shared), Count how
  // many, Group its place in the suitcase, and To buy what nobody owns yet.
  Checklist: ['ID', 'Category', 'Due', 'Task', 'Done', 'Notes', 'Link', 'For', 'Count', 'Group', 'To buy', 'Deleted', ...AUDIT],
  Wishlist: ['ID', 'Wish', 'Priority', 'In plan', 'Item IDs', 'Where and why', 'Deleted', ...AUDIT],
  // One place can serve many items, so moving a pin fixes all of them. Photo is the one a day opens
  // with; Photos holds the others, one per line as "address | credit" (shared/placePhotos.ts).
  Places: ['ID', 'Name', 'Lat', 'Lng', 'Kind', 'Source', 'Checked', 'Photo', 'Photo credit', 'Photos', 'Deleted', ...AUDIT],
  // A Link is any web address, usually Google Drive. A File is one uploaded to the Mac mini.
  // Linked to holds booking, item, stay or checklist IDs, so the document shows on those cards.
  Documents: ['ID', 'Title', 'Kind', 'For', 'Link', 'File', 'File name', 'Linked to', 'Notes', 'Deleted', ...AUDIT],
  // What one traveller plans to wear on one day. Pieces is a list split by |.
  Outfits: ['ID', 'Day', 'Who', 'Pieces', 'Notes', 'Deleted', ...AUDIT],
}

/** Tick columns always merge: a tick from either person wins. */
export const TICK_COLUMNS = new Set(['Done', 'Booked'])

/** Comma lists where each person edits only their own name, so two edits combine. */
export const LIST_COLUMNS = new Set(['Votes'])

export const COLUMN_TYPES: Record<string, 'date' | 'time' | 'number' | 'bool' | 'text'> = {
  Date: 'date',
  'Book by': 'date',
  'Cancel by': 'date',
  'Check-in': 'date',
  'Check-out': 'date',
  Due: 'date',
  Start: 'time',
  End: 'time',
  'Cost per person': 'number',
  'Cost total': 'number',
  'Price per night': 'number',
  Total: 'number',
  Amount: 'number',
  Lat: 'number',
  'Review count': 'number',
  Count: 'number',
  Lng: 'number',
  Checked: 'bool',
  Done: 'bool',
  Booked: 'bool',
  Refundable: 'bool',
  'To buy': 'bool',
}

export const ENUMS = {
  status: ['To book', 'Booked', 'Verify', 'Optional', 'No booking', 'Skip'],
  energy: ['Easy', 'Moderate', 'Hard'],
  kind: ['Activity', 'Hike', 'Drive', 'Flight', 'Meal', 'Stay', 'Free time', 'Alternative'],
  slot: ['Early morning', 'Morning', 'Afternoon', 'Evening', 'Night', 'All day'],
  priority: ['Now', 'Early Dec', 'Late Dec', 'Early Jan', 'Optional', 'Watch'],
  stayType: ['Value', 'Splurge'],
  pick: ['Pick', 'Backup', 'Alternative'],
  wishPriority: ['Must', 'Maybe', 'Added', 'Considered', 'Plan cut', 'Skip'],
  inPlan: ['In plan', 'Skip'],
  expenseCategory: ['Food', 'Fuel', 'Activity', 'Stay', 'Transport', 'Fees', 'Shopping', 'Other'],
  /** What a plan's time is spent on, for the balance of each day and the trip. */
  mix: ['Travel', 'Adventure', 'Explore', 'Relax'],
  meal: ['Lunch', 'Dinner'],
  stayKind: ['Hotel', 'Motel', 'Lodge', 'B&B', 'Apartment', 'Holiday home', 'Resort', 'Cruise', 'Glamping', 'Campervan', 'Hut', 'Hostel'],
  bookingKind: ['Flight', 'Stay', 'Car', 'Boat', 'Cruise', 'Adventure', 'Tour', 'Hot pools', 'Dining', 'Ticket', 'Bike', 'Visa', 'Insurance', 'Other'],
  amenity: ['Breakfast', 'Kitchen', 'Parking', 'Hot tub', 'Spa', 'View', 'Laundry', 'Wifi', 'Pool', 'Restaurant', 'Fireplace', 'EV charging'],
  documentKind: ['Confirmation', 'Ticket', 'Insurance', 'Visa', 'Itinerary', 'Receipt', 'Map', 'Other'],
} as const

/** Clock time used to order an item that has a Slot but no Start. */
export const SLOT_MINUTES: Record<string, number> = {
  'Early morning': 6 * 60,
  Morning: 9 * 60,
  'All day': 9 * 60,
  Afternoon: 13 * 60,
  Evening: 18 * 60,
  Night: 21 * 60,
}

/** Default length of an item with a Start but no End, for overlap checks. */
export const DEFAULT_MINUTES: Record<string, number> = {
  Activity: 120,
  Hike: 180,
  Drive: 60,
  Flight: 120,
  Meal: 60,
  Stay: 30,
  'Free time': 60,
  Alternative: 0,
}
