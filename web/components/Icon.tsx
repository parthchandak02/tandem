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
}

export function Icon({ name, size = 22 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
