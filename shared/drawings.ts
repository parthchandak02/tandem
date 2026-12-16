// The day pictures (Parth, 16 Dec 2026): one cartoon per day, in one hand, instead of a photo.
// The drawings live in web/drawings (made by scripts/drawings.mjs). A day names one in its Drawing
// column, or gives a link to its own image (say one made with Gemini), which then wins.
export const DRAWINGS = {
  plane: 'A plane over the clouds: a long flight',
  'coast-road': 'A car on a coast road, a seal on a rock',
  dolphins: 'Dolphins leaping, a double kayak',
  'tekapo-stars': 'Night sky, a stone church by a lake, a steaming pool',
  aoraki: 'A big snowy peak, hikers, a tarn and a swing bridge',
  'glacier-falls': 'A glacier and waterfall, a lone tree in a lake at sunset',
  canyon: 'Canyon walls, someone abseiling down a waterfall into a pool',
  'blue-pools': 'A waterfall, a swing bridge over bright blue pools',
  carts: 'A mountain cart racing down a hill road',
  milford: 'Sunrise kayak under a tall fiord peak',
  rafting: 'A raft in whitewater through a canyon',
  gondola: 'A gondola over a lake, a luge track',
  'hot-pools': 'A hot tub above a river, a river sled',
  piha: 'Lion Rock on a black sand beach at sunset, a waterfall',
  glowworms: 'A dark cave full of glowworms, someone floating on a tube',
  'cathedral-cove': 'A sea arch, a kayak, a dug pool on the beach',
  home: 'A city tower by the harbour, a plane taking off',
  trail: 'Hikers on a trail into the hills',
} as const

export type DrawingName = keyof typeof DRAWINGS
export const DEFAULT_DRAWING: DrawingName = 'trail'

export const isDrawingName = (v: string): v is DrawingName => Object.hasOwn(DRAWINGS, v)
/** A link the day gives instead of a built-in name. Only the app's own paths and https links. */
export const isDrawingLink = (v: string) => /^(\/[\w/.-]+\.(svg|png|jpe?g|webp|avif)|https:\/\/\S+)$/i.test(v)
