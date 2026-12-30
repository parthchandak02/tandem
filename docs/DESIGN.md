# Design: Tandem

Read with `~/.claude/skills/design-principles/references/principles.md` and the ten rules in
`CLAUDE.md`. This file is Tandem's own system: the parts every screen shares. A new screen or
change uses these parts as they are; if a part doesn't fit, change it here first, then everywhere.

## Who uses it
- People: two travellers, planning a trip together and then on it.
- Devices: iPhone first (Home Screen app, often outdoors with poor signal), laptop for planning.
- Why they open it: what are we doing now and next, and what still needs booking.

## Where everything lives

| Place | Holds |
|---|---|
| **Plan** | Every day, as a **List** or a **Map** of the same day. The date bar is the same over both (`PlanHead`), with the switch at its end: on a phone one tile names the other view, a wide screen shows both. Switching keeps the day. |
| **Bookings** | Two halves: **To book** and **Booked** (codes, files and documents, ready for a counter). |
| **Lists** | **To do** (with ideas at the bottom), **Packing**, **Clothes**. |
| **Money** | What it costs, what's spent, who owes whom. |

The three buttons at the top right are the same on every screen: Add, Search, and your initial. Your
initial opens the **menu**: what needs you, then one list of rows that open (notifications, ready for
no signal, calendar, travel details, clothes style, display, Claude, phones, plan checks, deleted). Its
badge is the count of what needs you. There is no other menu, floating button or alert sheet.

- A screen has at most one switch (`Parts`) and no second row of tabs or chips under it. The one
  exception is whose bag you're packing. The title and the switch stay put; the list scrolls under them.
- Add always opens the one Add sheet, already on the kind that fits the screen, and on the day you
  were looking at. Screens don't carry their own add forms, except packing, which is typed fast.
- Old addresses (`#Today`, `#Wallet`, `#Wear`, `#Lists/Stays` and so on) live in saved reminders, so
  `web/lib/routes.ts` maps every one of them to its new home. Keep it that way (`tests/routes.test.ts`).

## The parts every screen shares

### Building blocks
`web/components/ui.tsx` holds them; screens don't write their own.
- `Page`: the title row, the switch, then the content. `Parts`: the switch.
- `ui.primary` (solid, one per screen), `ui.secondary` (outlined), `ui.quiet` (words only),
  `ui.icon` (round), `ui.field`, `ui.card` with `ui.row` inside, `ui.label` over a list.
- `Sheet` for anything that slides up: a title, one muted line under it, and Close in the same corner.
- `Tick` for anything ticked by hand: one blue tick for done, everywhere.

### Status: one circle, everywhere
A thing that can be booked or done shows the timeline's status circle (`StateCircle` in
`web/components/ItemRow.tsx`): its kind icon inside a circle, plus

| State | Look |
|---|---|
| Booked | green tick badge in the corner |
| To book | orange ring and an orange "!" badge (an orange outline on a packing row means it is still to buy) |
| Optional | dashed grey ring |
| Done | solid blue circle with a tick |

Plans, nights, stays, bookings on To book and map pins all use it. Never invent a second way
to say "booked" (a word badge is fine as text, but the circle carries the meaning). The key that
explains it is `TimelineKey`.

### Category colour
A plan's mix (Travel, Adventure, Explore, Relax) has one colour token (`--travel`, `--adventure`,
`--explore`, `--relax`). Text and icons use `mixInk()`, soft fills use `mixWash()`
(`web/components/Balance.tsx`). The hours on a day's bar and the plan icons always match.

### "You are here"
One ring: `var(--ring-w)` thick in `var(--teal)` (gold in dark, ink in light). The selected day
tile, a found search result and a night opened from the Plan all use it. The day card itself never gets
one: it faded in and out over the picture on every jump (Parth, 30 Dec 2026), and the date tile already says it. Nothing else draws a ring in that colour.

### Shapes
- Cards, tiles, headers and list boxes: `rounded-card` (14 px). Sheets: `rounded-sheet` (22 px).
  Cards have a thin line and a soft shadow. Rows inside a card are split by one solid line; dashed
  means optional and nothing else.
- Pills (day band "8 · SAT", chips, status words, tags): fully round (`rounded-full`).
- Buttons: `rounded-xl` (12 px), 44 px tall at least; the one main action is solid
  `bg-teal` whatever it does, the rest are outlined. Orange means "to book" and is never a button.

### Lists are slim rows that open
A long list (To book, Booked, stays by town) is a list of slim rows: status circle, a short
title cut to one line, one muted line of facts (date, nights, price in the home currency, code), one
tag at the end (Late, or By 5 Jan) and a chevron. Tapping a row shows its full name and opens its full
card underneath. The switch already counts both halves, so nothing over the list says it again. Things you
might book sit last, under Optional, and are never Late. The list of all documents is one row that opens. Big
photo cards only appear when a row is opened or when choosing between options side by side.

### A day opens with its card
Every width shows the same thing (Parth, 16 Dec 2026): a date bar on top, then each day starts
with one header card: the day's drawing with its "4 · TUE 12 JAN" pill (the only place the card
shows the date) on top, and the area (where) in small caps over a short title (what,
2 to 5 words) at its foot. Nothing repeats below the drawing (Parth, 17 Dec 2026). Drawings are cartoons
in one hand, made by `scripts/drawings.mjs` into `web/drawings/` (one palette, one ink line, one
paper grain, a little gentle motion, only on the day in view; other days show the still copy); a day names one in its Drawing column, or links its own image
there, which wins. New drawings join the same generator so the set stays cohesive. The trip's name sits above in Fraunces' soft
italic (`.trip-title`), with no countdown (Parth, 27 Dec 2026); the key to the circles sits behind the i after
the dates.

Each person picks their day card in the menu, under Display (Parth, 24 Dec 2026), kept on that device:
- **Drawing** (the default): as above.
- **Photos**: the main plan's photo (its place's, else its booking's), with its credit. A small count at the top right says how many
  places have photos; tapping the card opens a sheet with two or three photos of each place in the
  day's order, the night last, swiped sideways (`PhotoStrip`, the same one options use). A day with no
  photo keeps its drawing.
- **Text**: the date and area on one muted line over the title, on the page itself, no box or picture.

Nothing on a day card changes size as the day changes; the day you're on lifts on its shadow alone.
Signed out always shows the photos (Parth, 30 Dec 2026), with no count and nothing to tap.

### The day's sheet over the map
Closed, it says only which day it is: "Day 2 · Kyoto" over the title. On the day itself the title gives way
to what's now or next, with its code, Directions and Done. Nothing in the list under it is repeated on top.
A finger moves it from anywhere on it (`useSheetDrag`): up and down between map, half and whole day,
sideways for another day; the list scrolls only once it's fully open. A tap on the handle does the same.

### Weather and clothes sit together
Under the drawing is one slim card (`DayKit`): a line per place (sky, high and low, rain, name), then
what the day calls for, an icon and a word each. One tap opens the reasons and each
person's clothes. Every type of clothing has its own icon (`ClothesIcon`, types in `shared/wear.ts`), the
same on the day, Clothes and the packing list. A day names the exact type when everyone wears it
(Rain jacket, Beanie) and the kind when they differ (Layers). Typical weather always says so. Rain odds from past years read "4 in 10 days";
only a forecast gets a percentage. Notes write temperatures as 8°C and the app shows them in the
reader's unit (`tempsIn`).

Clothes (in Lists) is the same facts for every day, one slim row each: the date bar's tile, the title, the
temperature and what the day calls for. Reasons and each person's clothes are in the sheet it opens.

### Packing is one bag at a time
The packing list is its own part of Lists, not in To do: a bag per traveller and one Shared, grouped like a
suitcase (`shared/packing.ts`). Rows are slim (tick, how many, what, why) and open to change. Ticks
are saved to the trip, so both phones agree. Everything counts things, so five tees are five.

### Signed out is simple
Without the password the site shows only the Plan, as a list or a map, with no tab bar. Plans open nothing, and search,
clothes, bookings and directions are hidden (`data-edit` for changes, `data-full` for full-app
only parts, `data-open` for rows that open details).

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
- Navigation: four tabs (Plan, Bookings, Lists, Money) and one menu; no modes.

## Checks
- Browser tests per area in `e2e/`; `daystrip.mjs` compares the ring, corners and colours of
  related parts so they can't drift apart.
- Deploy: `sh scripts/deploy.sh`.

## Lessons
- 2026-12-27: Parth: swiping the map's card up and down "is not working". When a drag ended at the stop it began
  from, the code cleared the card's position and React, seeing no change, never put it back, so it stuck
  open. Only its top strip could be dragged, too. Anything moved by hand is put in its final place by hand.
- 2026-12-27: Parth: Bookings and Clothes "can be cleaned up and easier to use". Rows had grown to three-line
  names, two currencies and codes cut in half, each count was said twice, and Clothes was a tall card per day that
  repeated the sheet behind it. A row is a name and one line; the rest waits until it's opened.
- 2026-12-26: Parth: "very hard to navigate from one page to the other", "too many menus". There were seven
  tabs, a bell, a profile and a floating button; one day was drawn in two tabs, bookings in two more with
  counts that disagreed, and alerts in three places. Parts that look alike had been added screen by screen.
  Now each thing has one home, and parts that repeat live in `ui.tsx`.
- 2026-12-24: The day card flickered as the day changed. The card grew by 2.5% and its picture zoomed, so
  the words were redrawn at every step, and the moving drawing popped in over the still one after the
  slide had ended. Words over a picture stay still on a layer of their own, and a swapped picture fades in.
- 2026-12-22: Weather was a small chip on the drawing for one place, clothes were icons without words,
  and packing was split between To do and a list ticked on one phone only. Parth: "some of it is not
  easily visible". Each day now has one weather and clothes card, and there is one packing list.
  Typical weather averages the two weeks around a date; a single calendar date over ten years is luck.
- 2026-12-17: The phone app had become slow and the day card said the date three times. Dates are now
  formatted once and kept, days out of view are not drawn, tabs load when first opened, drawings use a
  baked grain and move only on the day in view, and the day card is just the drawing with one date pill
  and the area over the title.
- 2026-12-17: Search floated in its own blurred frame with no room below, so its hint was cut off. It now
  uses the sheet's scrim, corners and padding, sits near the top on a wide screen and grows with its
  results, and shows its keys in a footer. `e2e/search-looks.mjs` takes its screenshots.
- 2026-12-17: The profile sheet had 13 sections and repeated itself (offline map, alerts and phones twice,
  links the tab bar already has). It now has four groups (Ready for no signal, Trip, You, Settings);
  long parts are slim rows that open, and settings sit on one line each with help behind an ⓘ.
- 2026-12-16: Day photos varied in light and subject, so days didn't read as a set; Parth asked for
  one drawing style for every day, a place + short title header, the legend out of the top, and a
  simpler signed-out site.
- 2026-11-26: To book used big photo cards for every booking and its own "Booked" badge; it now
  uses slim rows with the Plan's status circle and Expand all. Parth: "right now we aren't
  following consistency everywhere".
- 2026-11-25: Related things must match exactly: tile and card corners, one ring width and colour,
  chip rows all icons or all words, no symbols that say nothing.
- 2026-11-25: A floating bar must fit inside the row reserved for it at every width and zoom.
