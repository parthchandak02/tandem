// The pages of the To do tab, kept apart from the Lists screen so the app can read a link's page
// without loading the whole screen first.
// To book is one tab with a chip per category; All is the Bookings page. Docs, Checks and Deleted are
// still pages of their own, reached from links, the bell and search rather than tabs.
export const SEGMENTS = ['Bookings', 'Flights', 'Stays', 'Car', 'Activities', 'Dining', 'Visas', 'Checklist', 'Ideas', 'Docs', 'Checks', 'Deleted'] as const
export type Segment = (typeof SEGMENTS)[number]
