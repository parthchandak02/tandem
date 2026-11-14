// Reads a place out of a Google Maps or Apple Maps link, so a pin can come from a pasted link.

export interface LinkedPlace {
  lat: number
  lng: number
  name: string
}

/** Short links have to be opened on the server to see where they lead. */
export const SHORT_LINK_HOSTS = ['maps.app.goo.gl', 'goo.gl']
/** Every hop of a short link must stay on one of these. */
export const MAP_HOSTS = [...SHORT_LINK_HOSTS, 'google.com', 'www.google.com', 'maps.google.com', 'maps.apple.com']

const valid = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180

/** A stray "%" or an old non-UTF-8 code like %E9 makes decodeURIComponent throw; keep the text as it was. */
const decode = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

export function parseMapLink(raw: string): LinkedPlace | null {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    return null
  }
  if (!MAP_HOSTS.includes(url.hostname)) return null
  const text = decode(url.href)
  const name = decode(url.pathname.match(/\/place\/([^/@]+)/)?.[1] ?? '').replace(/\+/g, ' ') || url.searchParams.get('q')?.replace(/^-?[\d.]+,\s*-?[\d.]+$/, '') || ''
  // A place's own spot comes first: the @ part of a Google link is only where the view was centred.
  const tries = [/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, /[?&](?:ll|q|query|daddr|sll)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/, /@(-?\d+\.\d+),(-?\d+\.\d+)/]
  for (const pattern of tries) {
    const m = text.match(pattern)
    if (m && valid(Number(m[1]), Number(m[2]))) return { lat: Number(m[1]), lng: Number(m[2]), name }
  }
  return null
}
