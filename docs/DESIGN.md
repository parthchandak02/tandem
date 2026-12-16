# Design: Tandem

Read with `~/.claude/skills/design-principles/references/principles.md` and the ten rules in
`CLAUDE.md`. This file is Tandem's own system: the parts every screen shares. A new screen or
change uses these parts as they are; if a part doesn't fit, change it here first, then everywhere.

## Who uses it
- People: two travellers, planning a trip together and then on it.
- Devices: iPhone first (Home Screen app, often outdoors with poor signal), laptop for planning.
- Why they open it: what are we doing now and next, and what still needs booking.

## The parts every screen shares

### Status: one circle, everywhere
A thing that can be booked or done shows the timeline's status circle (`StateCircle` in
`web/components/ItemRow.tsx`): its kind icon inside a circle, plus

| State | Look |
|---|---|
| Booked | green tick badge in the corner |
| To book | orange ring and an orange "!" badge |
| Optional | dashed grey ring |
| Done | solid blue circle with a tick |

Plans, nights, stays, bookings on To book and map pins all use it. Never invent a second way
to say "booked" (a word badge is fine as text, but the circle carries the meaning). The key that
explains it is `TimelineKey`; on the Plan it sits behind the four-circle button at the top left
(`PlanKey`), not under the dates.

### Category colour
A plan's mix (Travel, Adventure, Explore, Relax) has one colour token (`--travel`, `--adventure`,
`--explore`, `--relax`). Text and icons use `mixInk()`, soft fills use `mixWash()`
(`web/components/Balance.tsx`). The hours on a day's bar and the plan icons always match.

### "You are here"
One ring: `var(--ring-w)` thick in `var(--teal)` (gold in dark, ink in light). The selected day
tile, the pulse on a day you jump to, a found search result and a night opened from the Plan all
use it. Nothing else draws a ring in that colour.

### Shapes
- Cards, tiles, headers and list boxes: `rounded-card` (6 px).
- Pills (day band "8 · SAT", chips, status words, tags): fully round (`rounded-full`).
- Buttons: `rounded-xl` (12 px), 44 px tall at least; the one main action is solid (`bg-hot` for
  "book", `bg-teal` for "done"), the rest are outlined.
- Floating round buttons in the top bar: 38 px drawn, 44 px tap area (`tap-44`).

### Lists are slim rows that open
A long list (To book, stays by town, checklist) is a list of slim rows: status circle, a short
title, one muted line of facts (deadline tag, date, price, code), and a chevron. Tapping a row
opens its full card underneath; an **Expand all / Collapse all** button sits at the top. Big
photo cards only appear when a row is opened or when choosing between options side by side.

### A day is shown once, with its drawing
On a phone the strip tile you're on grows to carry the day's drawing, date, title and weather;
the day itself has no second header. On a wide screen each column's header is the drawing with
the day pill and weather on its corners, then the date and title on the card below it, and a
date bar above indexes every day. The trip's name sits centred above, in Fraunces italic
(`.trip-title`).

### Day drawings
Every day on the Plan shows one illustration in one style (`DayArt.tsx`, Parth 16 Dec 2026): a
national park poster, like the Trail Map theme. Flat layered land, a big soft sun or moon, a
limited warm palette, one small character that says what the day is (dolphins, a raft, a
waterfall, a plane). The drawing follows the day's most telling plan (`shared/dayArt.ts`); a
day's Art field names a scene or gives an image address to show instead (for drawings made
elsewhere, in the same style). Movement is small and slow and stops for reduced motion. Keep
anything that matters between y 20 and 140 of the 400 by 160 frame, since headers crop it.
Photos stay on Today and on places.

### View-only is a quiet copy
Without the password, tapping a plan opens one small card (`Peek` in `ItemSheet.tsx`): the
plan's drawing, when and where, its note and Directions. No deck, maps, outfits, edits or
opening rows on To do.

### One stay, one gold thread
Nights at the same stay are joined on wide screens by one hand-drawn gold stroke (`--sun`): a flowing
curve with one loop, or two when the nights are far apart, inked by perfect-freehand so it tapers at
both ends (`NightThreads.tsx`). Draw organic marks with a pen-stroke library over a smooth curve,
never as straight segments with shapes stamped on. A phone shows short gold stubs.

### Facts live in fields
Booking facts (code, booked via, price, free-cancel date, what's included, terms, email and manage
links) are fields shown by `BookingFacts`; notes are at most two short lines for what has no field.
`check_trip` warns about long notes.

### Words
Titles 2 to 5 words; deadlines one word (Late, Today, Wed, 12 Dec); sentence case; no em or en
dashes. Help sits behind an ⓘ; safety notes stay visible.

## Choices
- Fonts: Inter for text and numbers, Fraunces for headings and big dates only.
- Colours: tokens in `web/styles.css`, light and dark (sepia Trail Map in dark).
- Save model: every edit saves at once, with a toast and Undo.
- Navigation: one tab bar (Trip, Plan, To do, Wear, Wallet, Money); no modes.

## Checks
- Browser tests per area in `e2e/`; `daystrip.mjs` compares the ring, corners and colours of
  related parts so they can't drift apart.
- Deploy: `sh scripts/deploy.sh`.

## Lessons
- 2026-12-16: Day photos varied in light, colour and crop, so the Plan looked patchy; one drawing
  style per day reads faster and feels like one trip. Visitors who aren't signed in get less to
  tap, not the full app with buttons hidden.
- 2026-11-26: To book used big photo cards for every booking and its own "Booked" badge; it now
  uses slim rows with the Plan's status circle and Expand all. Parth: "right now we aren't
  following consistency everywhere".
- 2026-11-25: Related things must match exactly: tile and card corners, one ring width and colour,
  chip rows all icons or all words, no symbols that say nothing.
- 2026-11-25: A floating bar must fit inside the row reserved for it at every width and zoom.
