import { CLOTHES } from './clothes'

const PATHS: Record<string, string> = {
  today: 'M12 3v2M12 19v2M5.6 5.6 7 7M17 17l1.4 1.4M3 12h2M19 12h2M5.6 18.4 7 17M17 7l1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  trip: 'M3 20 9 8l4 7 3-4 5 9H3Z',
  bookings: 'M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4V7ZM14 7v10',
  stays: 'M3 18v-7M3 14h18v4M21 14v-1a3 3 0 0 0-3-3H10v4M6.5 11.5h.01',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  directions: 'M12 3 21 12 12 21 3 12 12 3ZM10 14v-2a1 1 0 0 1 1-1h3M13 9l2 2-2 2',
  link: 'M14 5h5v5M19 5l-8 8M18 14v5H5V6h5',
  moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10Z',
  swap: 'M4 8h13l-3-3M20 16H7l3 3',
  check: 'M5 12.5 10 17 19 7',
  map: 'M9 4 3 6.5v14L9 18l6 2.5 6-2.5V4l-6 2.5L9 4ZM9 4v14M15 6.5v14',
  plan: 'M7 3v3M17 3v3M4 8.5h16M5 5.5h14a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1ZM8 13h3M8 17h6',
  // Two coins: the old note-with-a-circle read as a camera.
  money: 'M14 8A6 6 0 1 1 2 8a6 6 0 0 1 12 0ZM18.09 10.37A6 6 0 1 1 10.34 18M7 6h1v4M16.71 13.88l.7.71-2.82 2.82',
  // A list with ticks, for To do.
  todo: 'M10 6h10M10 12h10M10 18h10M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5 2.5-2.5M3.5 18l1.5 1.5 2.5-2.5',
  wallet: 'M4 7.5A2.5 2.5 0 0 1 6.5 5H19v3M4 7.5V18a2 2 0 0 0 2 2h14V8H6.5A2.5 2.5 0 0 1 4 7.5ZM16.5 14h.01',
  pin: 'M12 21s7-6.2 7-11.5A7 7 0 1 0 5 9.5C5 14.8 12 21 12 21ZM12 11.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  offline: 'M12 4v11M7.5 11 12 15.5 16.5 11M5 20h14',
  close: 'M6 6l12 12M18 6 6 18',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4',
  plus: 'M12 5v14M5 12h14',
  layers: 'M12 3 3 8l9 5 9-5-9-5ZM3 13l9 5 9-5M3 17.5l9 5 9-5',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16ZM10 20a2 2 0 0 0 4 0',
  doc: 'M7 3h7l5 5v13H7V3ZM14 3v5h5M10 13h6M10 17h6',
  upload: 'M12 16V4M7 9l5-5 5 5M5 20h14',
  copy: 'M9 9h11v11H9V9ZM5 15V4h11',
  mail: 'M3 6h18v12H3V6Zm0 0 9 7 9-7',
  spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  chevron: 'm6 9 6 6 6-6',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 16v-4M12 8h.01',
  // One per kind of plan, for the day timeline.
  plane: 'M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2Z',
  car: 'M4 16v-4l2-5h12l2 5v4H4ZM4 12h16M7 16v2.5M17 16v2.5M7.5 14h.01M16.5 14h.01',
  meal: 'M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3ZM21 15v7',
  hike: 'M3 20 9 8l4 7 3-4 5 9H3Z',
  flag: 'M5 21V4M5 4c4-2 7 2 11 0 1.5-.7 3-.5 3-.5V14s-1.5-.2-3 .5c-4 2-7-2-11 0',
  hotel: 'M4 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M16 9h3a1 1 0 0 1 1 1v11M2 21h20M8 7h1M11 7h1M8 11h1M11 11h1M8 15h1M11 15h1M9 21v-3h2v3',
  motel: 'M3 21V9l9-5 9 5v12M3 21h18M7 21v-6h4v6M14 13h4v3h-4z',
  lodge: 'M2 12 12 4l10 8M5 10v11h14V10M9 21v-5h6v5M2 21h20M8 13h8',
  bnb: 'M3 18v-7M3 14h18v4M21 14v-1a3 3 0 0 0-3-3H10v4M6.5 11.5h.01M15 3c1 1 1 2 0 3M18 3c1 1 1 2 0 3',
  apartment: 'M5 21V3h14v18M3 21h18M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M10 21v-3h4v3',
  house: 'M3 11 12 3l9 8M5 9.5V21h14V9.5M10 21v-6h4v6',
  resort: 'M12 3v18M12 7c-3-3-7-2-8 0 3-.5 5 .5 8 0M12 7c3-3 7-2 8 0-3-.5-5 .5-8 0M3 21c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0',
  cruise: 'M4 16 3 12h18l-2 4M6 12V8h10l2 4M9 8V5h4v3M3 20c2-1.2 4-1.2 6 0s4 1.2 6 0 4-1.2 6 0',
  tent: 'M3 20 12 4l9 16M12 4v16M8 20l4-7 4 7M2 20h20',
  van: 'M2 16V8a2 2 0 0 1 2-2h11l5 5v5h-2M2 16h3M9 16h6M2 11h18M7 6v5M12 6v5M7 18.5a2 2 0 1 1 0-4 2 2 0 0 1 0 4ZM17 18.5a2 2 0 1 1 0-4 2 2 0 0 1 0 4Z',
  hut: 'M2 13 12 5l10 8M6 10v11h12V10M10 21v-5h4v5M12 2v3',
  hostel: 'M4 21V4M20 21V4M4 9h16M4 15h16M7 7h3M7 13h3',
  boat: 'M2 15c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0M4 12l1-4h11l3 4M8 8V5h5v3M2 19c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0',
  whale: 'M3 13c2 4 7 6 12 4 2.5-1 4-3 4.5-5.5L22 10l-2.5-.5C18 7 16 6 14 7.5c-1.5 1-1.5 3-3 3.5-2.5.8-5-.5-8 2ZM8 14h.01',
  adventure: 'M3 20 9 9l4 6 2-3 6 8H3ZM15 4v5M15 4l3 1.5L15 7',
  tour: 'M12 3l2.4 5 5.6.8-4 3.9.9 5.5L12 15.6 7.1 18.2l.9-5.5-4-3.9 5.6-.8L12 3Z',
  pools: 'M2 17c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0M2 21c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0M8 13c-1-1.5 1-2.5 0-4.5S8 5 8 5M12 13c-1-1.5 1-2.5 0-4.5S12 5 12 5M16 13c-1-1.5 1-2.5 0-4.5S16 5 16 5',
  ticket: 'M3 8a2 2 0 0 0 0 4v0a2 2 0 0 0 0 4v2h18v-2a2 2 0 0 1 0-4 2 2 0 0 1 0-4V6H3v2ZM14 6v12',
  bike: 'M5.5 18.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7ZM18.5 18.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7ZM5.5 15 9 8h6l3.5 7M9 8l3 7h1.5M14 5h2.5',
  passport: 'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM9 17h6',
  shield: 'M12 21s-8-3.5-8-10V5l8-3 8 3v6c0 6.5-8 10-8 10ZM9 12l2 2 4-4',
  heart: 'M12 20s-7.5-4.6-9.2-9.3C1.6 7.4 3.8 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.2 0 5.4 2.9 4.2 6.2C19.5 15.4 12 20 12 20Z',
  star: 'M12 3l2.4 5 5.6.8-4 3.9.9 5.5L12 15.6 7.1 18.2l.9-5.5-4-3.9 5.6-.8L12 3Z',
  plusc: 'M12 7v10M7 12h10',
  minus: 'M7 12h10',
  quote: 'M7 7h4v4c0 3-1.5 5-4 6M14 7h4v4c0 3-1.5 5-4 6',
  kitchen: 'M4 10h16v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-9ZM2 10h20M9 6c0-1 1-1.5 1-2.5M14 6c0-1 1-1.5 1-2.5',
  parking: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM9 17V7h4a3 3 0 0 1 0 6H9',
  tub: 'M3 12h18v3a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5v-3ZM6 12V5a2 2 0 0 1 3.5-1.3M6 20l-1 2M18 20l1 2',
  spa: 'M12 20c-4 0-8-3-8-8 3 0 6 1.5 8 4 2-2.5 5-4 8-4 0 5-4 8-8 8ZM12 16c-2-3-2-7 0-11 2 4 2 8 0 11Z',
  view: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  photos: 'M7 3h14v14H7V3ZM7 14l4-4 4 4 2.5-2.5L21 15M17 7h.01M17 21H3V7',
  laundry: 'M5 2h14a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1ZM12 18a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM8 6h.01M11 6h.01',
  wifi: 'M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0M12 19.5h.01',
  pool: 'M2 17c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0M2 21c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0M8 15V5a2 2 0 0 1 4 0M16 15V5a2 2 0 0 0-4 0M8 9h8',
  fire: 'M12 22c4 0 7-2.7 7-7 0-4-3-6-4-10-2 2-3 4-3 6-1-1-2-2-2-4-2 2-5 5-5 8 0 4.3 3 7 7 7Z',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7l1-8Z',
  calendar: 'M4 5h16v16H4zM4 9h16M8 3v4M16 3v4',
  // A backpack, for gear on the packing list; a drop, for how often it rains.
  bag: 'M6 10a6 6 0 0 1 12 0v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V10ZM9.5 4.5V3h5v1.5M9 21v-6h6v6M9.5 10h5',
  drop: 'M12 3c3.5 4 6 7 6 10.5a6 6 0 0 1-12 0C6 10 8.5 7 12 3Z',
  // A t-shirt, for what to wear.
  shirt: 'M9 3 4 5.5 2.5 10l3 1.5L7 10v11h10V10l1.5 1.5 3-1.5L20 5.5 15 3c0 1.7-1.3 3-3 3S9 4.7 9 3Z',
  cup: 'M17 8h1a4 4 0 1 1 0 8h-1M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V8ZM6 2v2M10 2v2M14 2v2',
}

export function Icon({ name, size = 22, filled = false }: { name: string; size?: number; filled?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}

/** A type of clothing. These carry more detail than the other icons, so their line is a little finer. */
export function ClothesIcon({ type, size = 18 }: { type: keyof typeof CLOTHES; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-clothes={type}>
      <path d={CLOTHES[type]} />
    </svg>
  )
}
