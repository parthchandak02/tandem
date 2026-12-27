# Tandem — Product & Technical Spec

Nov 1, 2026 · @Parth Chandak

## Summary

Tandem is a mobile-first web app that turns a standard Google Sheet into a trip app you can view, edit and tick off on any phone or browser, offline. The sheet stays the single source of truth, so Claude keeps building and editing trips through its Google Sheets connector while the app gives Parth and Sam a clean UI.

The idea in one line: **plan in the sheet, travel with the app, let Claude do the heavy lifting in both.**

- **Backend:** Google Sheets in a fixed, documented layout (Trip Sheet Format v1). One sheet per trip.
- **Frontend:** an installable web app (PWA) on Cloudflare at tandem.example.com, behind Google sign-in, built for iPhone first and desktop browsers second.
- **Builder:** Claude, using the Google Sheets connector plus its travel connectors (Booking.com, Expedia, Tripadvisor, Viator, GetYourGuide, Gmail, Google Calendar) to research, fill and check trips.
- **First real use:** the authors' own trip. After that it is reused for every future trip.

## Goals and non-goals

**Goals**

1. Any trip planned in the standard sheet is usable on an iPhone or desktop browser with no extra setup.
2. Both travellers can view, edit and tick items from the app; changes land in the sheet within seconds when online.
3. The whole trip works offline (no signal on the Milford Road), and offline edits sync when signal returns.
4. Claude can create, research, fill and check a trip using only the sheet and its connectors, with no app-specific steps.
5. The app catches planning mistakes automatically: overlapping times, missing times, unbooked deadlines, nights without a stay.
6. Reusable: a new trip = copy the template sheet, register it in the app.
7. Open source, our own code, cheap to run (target: free tier of Cloudflare and Google).

**Non-goals (for now)**

- Booking or paying for anything inside the app. Links go out to the provider.
- Live flight-status alerts. TripIt free covers this on the trip.
- A native App Store app. The PWA is installed from Safari.
- Public sharing or multi-household accounts. Two users, one private space.
- Replacing the spreadsheet for planning. The sheet stays the planning tool.

## Users and key scenarios

Two users, both on iPhone and both happy on the web: Parth (builds and owns the system) and Sam (co-planner and co-traveller). Claude is the third "user": it edits the sheet through connectors.

| Phase | Who | Scenario | What the app must do |
| --- | --- | --- | --- |
| Planning | Parth + Claude | "Plan our NZ honeymoon around this wishlist" | Nothing new: Claude builds the sheet; app shows it live |
| Planning | Sam | Reviews the plan on their phone at lunch | Readable day-by-day view, comment or edit an item |
| Booking | Either | "What do we still need to book, and by when?" | Bookings list sorted by deadline, tick Booked, paste confirmation |
| Booking | Claude | Finds a confirmation email in Gmail | Writes confirmation number and status into Bookings |
| Pre-trip | Either | Packing and documents checklist | Tick items, see what is left |
| On trip | Either | "What's next today?" with no signal | Today view from the offline cache: now, next, directions, confirmation |
| On trip | Either | Milford kayak cancelled by weather | One tap to swap to Plan B; edit syncs later |
| On trip | Either | Paid for crayfish lunch | Log an expense in 3 taps, NZD auto-converted to USD |
| After trip | Parth | Look back at what we actually did and spent | Trip archive: actual vs planned, expense totals |
| Next trip | Parth + Claude | "Start a Japan trip for April" | Claude copies the template and runs the intake questionnaire |

## Architecture

The Google Sheet sits in the middle: the app reaches it through a small Cloudflare Worker, and Claude reaches it directly through its connector, so neither depends on the other.

&#91;embedded content: architecture · app, Cloudflare, Google Sheets, Claude\]

The phone renders from its own offline copy and queues edits in an outbox; the Worker is the only part holding Google credentials. The dashed line is the later MCP server, which lets Claude use app logic (health checks, clean JSON) instead of raw cells.

## Trip Sheet Format v1

Every trip is one Google Sheet with the tabs below, each holding one Google Sheets Table of the same name. The app reads columns by header name, never by position, so you can add your own columns and reorder freely. The current NZ sheet already matches about 70% of this.

**Rules that make it a database**

- **Stable IDs.** Every row in a data tab has an `ID` (for example `it-0042`, `bk-0007`). IDs never change and are never reused. Writes from the app target the ID, not the row number, so inserting rows never breaks sync.
- **Real types.** Dates as real dates (ISO `2027-01-24`), times as 24-hour local time (`13:30`), money as plain numbers with a currency column. No "Now" or "Afternoon" in a date or time column.
- **Raw URLs.** Link columns hold the full URL. A label like "Book" with a hidden hyperlink is not readable through the API.
- **Enums from the list below.** Same spelling as the dropdowns.
- **Audit columns.** `Updated at` and `Updated by` (Parth, Sam, Claude, App) on every data tab.
- **Human tabs are read-only to the app.** Overview, Budget and Cost by day stay as formula-driven summaries for people. The app computes its own totals from the raw tabs.

**Tabs**

| Tab | One row per | Key columns (beyond ID and audit) | Status in NZ sheet |
| --- | --- | --- | --- |
| Trip | setting (key, value) | name, travellers, start date, end date, home currency (USD), local currency (NZD), FX rate, time zone, format version | New |
| Days | day | Day number, Date, Title, Night at (Stay ID), Weather note | New: replaces the bold header rows in Itinerary |
| Itinerary | plan item | Day, Start, End, Slot, Kind, Plan, Where, Maps URL, Status, Energy, Cost per person, Cost total, Currency, Booking ID, Link, Notes, Plan B, Done | Exists; needs IDs, Start/End/Slot split from Time, Kind, Done |
| Bookings | thing to book | Priority, Book by (date), What, For (date), Item IDs, Booked, Confirmation, Cost total, Currency, Terms, Cancel by (date), Link | Exists; needs real dates and item links |
| Stays | stay option | Base, Check-in, Check-out, Place, Type, Pick, Price per night, Total, Why, Tip, Rating, Address, Link, Booking ID | Exists; needs dates and address |
| Flights | flight leg | Flight number, Airline, From, To, Depart (local), Arrive (local), Seat, Confirmation, Booking ID | Tab exists, empty |
| Expenses | money actually spent | Date, Description, Category, Amount, Currency, Paid by, Item ID | New |
| Checklist | prep task | Category, Due (date), Task, Done, Notes | Exists as "Before you go" |
| Wishlist | wish | Wish, Priority, In plan, Item IDs, Where and why | Exists; needs item links |

**Enums**

| Column | Values |
| --- | --- |
| Itinerary · Status | To book, Booked, Verify, Optional, No booking, Skip |
| Itinerary · Energy | Easy, Moderate, Hard |
| Itinerary · Kind | Activity, Hike, Drive, Flight, Meal, Stay, Free time, Alternative |
| Itinerary · Slot | Early morning, Morning, Afternoon, Evening, Night, All day |
| Bookings · Priority | Now, Early Dec, Late Dec, Early Jan, Optional, Watch (trip-specific labels allowed; Book by date drives sorting) |
| Stays · Type | Value, Splurge |
| Stays · Pick | Pick, Backup, Alternative |
| Wishlist · Priority | Must, Maybe, Added, Considered, Plan cut, Skip |
| Wishlist · In plan | In plan, Skip |
| Expenses · Category | Food, Fuel, Activity, Stay, Transport, Fees, Shopping, Other |

**Migrating the NZ sheet** (Claude does this through the connector, on a copy first)

1. Add `ID` and audit columns to each table and backfill IDs.
2. Split Itinerary `Time` into Start, End and Slot; move the day header rows into a new Days tab.
3. Convert Bookings "Book by" text into dates and add Cancel by.
4. Replace hyperlink labels with raw URLs in Link columns.
5. Fill the Flights tab from the four legs (SQ423, SQ295, NZ630, NZ8).
6. Add Trip, Days and Expenses tabs. Leave Overview untouched.
7. Fix the known data issues (Day 2 times, Day 3 first row, Day 9 Nevis row, Day 3 dolphin time, stray NZTD row).

## How Claude works with the app

Yes, this makes sense, and the sheet-as-backend choice is exactly what keeps it working: Claude never needs to talk to the app, because the app and Claude share the same sheet. Anything Claude writes through the Google Sheets connector shows up in the app on the next refresh, and anything you tick in the app is in the sheet for Claude to read.

**Three levels, built in order**

1. **Day one: connector only.** Claude edits the sheet with the Google Sheets connector, as it did to build the NZ plan. It uses its travel connectors to research and fill rows: Booking.com, Expedia and Tripadvisor for stays and prices, Viator and GetYourGuide for activities, Gmail for booking confirmations, Google Calendar for blocking dates. No app work needed.
2. **Claude playbook.** A short `CLAUDE_PLAYBOOK.md` kept in this Project and in the code repo: the Trip Sheet Format, how to add an item (new ID, Day, Start, Kind, Status), how to log a booking, how to run the health checks. Claude reads it before touching a trip so every edit follows the format. This is what makes Claude a reliable builder instead of a creative one.
3. **Later: the app's own MCP server.** The Cloudflare Worker exposes a small set of tools so Claude can use app logic directly, not just raw cells:

| Tool | What it does |
| --- | --- |
| `list_trips` | Trips registered in the app, with sheet IDs |
| `get_trip` | One trip as a short overview, one line per row with every ID; `day`, `ids` or `sections` return full rows |
| `check_trip` | Runs the validation rules and returns problems |
| `add_item` / `update_item` | Writes a plan item with a proper ID and audit stamp |
| `log_booking` | Marks a booking done with confirmation and cost |
| `log_expense` | Adds an expense row |
| `new_trip` | Copies the template sheet and registers it |

**Typical Claude jobs**

- "Find the confirmation emails for our NZ bookings and fill in Bookings." (Gmail, then Sheets)
- "Check the trip for problems." (reads the sheet, applies the rules in this spec)
- "Swap Day 12 to Plan B and fix the costs." (Sheets)
- "Compare three Te Anau stays for 2 to 4 Feb." (Booking.com, Tripadvisor, then Stays rows)
- "Start a new trip." (runs the intake questionnaire, copies the template)

## Features by release

MVP is everything we need on the NZ trip; it must be field-tested by 10 Jan 2027. v1 and later make it a reusable product.

| Feature | Release | Priority | Notes |
| --- | --- | --- | --- |
| Private login for 2 emails | MVP | Must | Cloudflare Access |
| Read trip from sheet (all tabs) | MVP | Must | Via the Worker, cached |
| Today view: now, next, rest of day | MVP | Must | Uses device time in the trip's time zone |
| Day view and trip timeline | MVP | Must | Swipe between days |
| Item detail: notes, Plan B, links, directions | MVP | Must | Opens Apple Maps or Google Maps |
| Tick Done on items, Booked on bookings, Done on checklist | MVP | Must | Writes back to sheet |
| Edit an item's core fields | MVP | Must | Time, status, notes, cost |
| Bookings list sorted by Book by, with countdown | MVP | Must | Shows "0 of 30 booked" style progress |
| Stays view with picks and backups | MVP | Must | Address, confirmation, check-in |
| Budget summary (planned, both currencies) | MVP | Must | Computed from raw tabs |
| Offline: full trip cached on the phone | MVP | Must | Works in airplane mode |
| Offline edits queued and synced | MVP | Must | With "last synced" indicator |
| Installable on iPhone home screen | MVP | Must | PWA |
| Health checks panel (validation rules) | MVP | Should | Flags problems in the sheet |
| Swap to Plan B in one tap | MVP | Should | Sets Status, copies Plan B into the item |
| Log expense in 3 taps | v1 | Should | NZD to USD at the trip FX rate |
| Actual vs planned spend | v1 | Should | From Expenses |
| Map of the day's stops | v1 | Could | Free OpenStreetMap tiles |
| Weather per day | v1 | Could | Open-Meteo, no API key |
| Multi-trip home screen | v1 | Must for reuse | Trips list, upcoming first |
| New trip from template | v1 | Must for reuse | Claude or one button |
| MCP server for Claude | v1 | Should | See How Claude works with the app |
| Read-only share link | Later | Could | For family following along |
| Trip journal and photos after the trip | Later | Could | Turns the trip into a log |
| Calendar export (.ics) | v1 | Could | Menu, Calendar: booked flights, stays and plans, built on the phone |

## Screens and UX

Designed for one hand on an iPhone at a trailhead, then widened for a laptop. Five tabs along the bottom on phone, a sidebar on desktop.

| Screen | What you see | What you can do |
| --- | --- | --- |
| Today | Date, base, weather note; a "Now" card and a "Next" card with countdown; rest of the day as a timeline; tonight's stay | Tick Done, open directions, call or open booking link, swap to Plan B |
| Trip | Day strip (Day 0 to 16) with title and energy dots; tap a day for its timeline | Edit or add an item, reorder within a day |
| Bookings | Progress bar (booked of total, NZD committed); list grouped by Priority, sorted by Book by; overdue in red | Tick Booked, paste confirmation, open link |
| Stays | One card per base: pick, backups, nights, address, confirmation | Change Pick (budget updates), open map |
| More | Budget, Checklist, Wishlist, Health checks, Flights, Expenses, Trip settings, Sync status | Tick checklist, log expense, trigger refresh |

**Item detail sheet** (slides up from any item): Plan, time, where, status chip, energy chip, cost per person and total in both currencies, notes, Plan B, booking link, directions, confirmation number, last edited by whom.

**Design principles:** see CLAUDE.md at the repo root. Since 8 Nov 2026 every screen follows them: show it instead of writing it, one obvious next step, short words, help behind an info button, one meaning per signal.

**UX rules**

- Offline badge and "Synced 3 min ago" always visible at the top.
- Big tap targets (at least 44 pt), works in dark mode, respects iPhone safe areas.
- Status and Energy use the same colours as the sheet's dropdowns, so both feel like one system.
- Times shown in trip local time with the day label ("Sun 24 Jan, 15:30").
- Edits save on blur; no Save buttons. Conflicts show a small banner, never a blocking dialog.
- Zero configuration on a new trip: if the sheet follows the format, the app works.

## Validation rules

The app and Claude run the same checks; each rule below would have caught a real problem found in the NZ sheet on 1 Nov 2026. Errors show red, warnings amber, on the Health checks screen and as a badge on the affected day.

| Rule | Level | Example it would have caught |
| --- | --- | --- |
| Two timed items on the same day overlap (using End, or a default duration by Kind) | Error | Day 2: Peninsula Walkway 13:00 to 16:00 overlaps the 13:30 lunch and the 15:30 whale boat |
| Items within a day are out of time order | Warning | Day 2: 13:30 lunch listed before the 13:00 walkway |
| A Booked or To book item has no Start time | Error | Day 3: dolphin swim with no time (Bookings says 05:30) |
| An item's Date does not match its Day | Error | Day 3's first row is Sunday evening's seal walk |
| Plan text and cost or place disagree badly (cost above NZ$300 pp on a Meal or Free time item) | Warning | Day 9: "Fergburger" row at NZ$805 pp is really the Nevis Thrillogy |
| The same place appears twice on the same day | Warning | Point Kean visited on the afternoon walk and again at 19:15 |
| A To book item has no matching Bookings row | Warning | Keeps Itinerary and Bookings in step |
| A booking's Book by date is within 7 days, or passed, and not Booked | Error | NZ visas due mid-November with nothing booked |
| A night between start and end has no stay marked Pick | Error | Catches gaps when a stay is cut |
| More than one Pick for the same base and night | Error | Keeps the budget right |
| Required column empty (ID, Day, Plan, Status) | Error | Stray empty NZTD row in Bookings |
| Hard activities on 3 or more days in a row | Warning | Pacing check from the Energy column |
| Long drive (over 4 h) on the same day as a Hard activity | Warning | Day 3: 5 h drive after a dolphin swim |
| Flights tab legs do not match Day 0 and Day 16 items | Error | Empty Flights tab today |
| Budget total in Overview differs from the app's computed total by more than 1% | Warning | Catches broken formulas |

## Sync, offline and conflicts

The phone always works from its own copy of the trip; the network only moves changes. That one decision makes the app fast at home and usable at Milford.

**Reading**

1. The Worker reads all data tabs in one Sheets API batch request and returns one JSON document per trip.
2. The Worker caches that JSON in Cloudflare KV for 30 seconds, so many opens do not hit Google's per-minute quota.
3. The phone stores the JSON in IndexedDB and renders from it. On open, and every 60 seconds while visible, it asks for changes.
4. Before a known dead zone (Milford, flights), the app shows "Saved for offline" once the full trip, including maps for the day, is stored.

**Writing**

1. Every edit becomes a small change record: trip, tab, row ID, column, new value, old value, who, when.
2. Records go into an outbox in IndexedDB first, so nothing is lost if the phone is offline or closes.
3. When online, the outbox sends to the Worker, which finds the row by ID and writes the cells plus `Updated at` and `Updated by`.
4. New rows (expenses, new items) are appended with an ID made on the phone (`ex-` plus a short random code), so offline adds never collide.

**Conflicts** (rare with two people, but Claude edits too)

- Rule: per cell, the change wins only if the cell still holds the old value it was based on. Otherwise the Worker rejects that one cell.
- A rejected cell shows a small banner on the item: "Sam changed this to 14:00. Keep theirs / use mine."
- Ticks (Done, Booked) always merge: a tick from either person wins.
- Edits made directly in the sheet (by you or Claude) simply arrive on the next refresh.

**Limits to respect**

- Google Sheets API has per-minute request quotas; batching plus KV caching keeps two users and Claude far below them.
- Sheets is not a fast database. Up to a few thousand rows per trip is comfortable, which is far beyond any trip.

## Security and privacy

The trip sheet holds names, dates, locations and confirmation numbers, so it is never published to the web and only two people plus the app can reach it.

- **Login:** Sign in with Google, enforced by Cloudflare Access (Google as the identity provider) in front of the whole app and API at tandem.example.com, allowing only Parth's and Sam's Google accounts. Nobody else can even load the page.
- **Sheet access:** a Google service account that is shared on the trip sheets only (Editor on those files, nothing else in Drive). Its key lives in Worker secrets, never in the app code or the repo.
- **No "publish to web" or public CSV links.** Ever.
- **What never goes in the sheet:** passport numbers, card numbers, visa document numbers, passwords. Confirmation numbers and addresses are fine.
- **On the phone:** the offline copy sits in the browser's storage for this site only; signing out clears it.
- **Claude's access** is through your own Google connector, governed by your Google account, separate from the app's service account.
- **Open source safely:** the repo contains no trip data and no secrets; a sample trip sheet with fake data ships as the template.

## Tech stack

Chosen so Claude can build and maintain almost all of it, it costs nothing to run at our scale, and every piece is replaceable.

| Layer | Choice | Why |
| --- | --- | --- |
| App | React + TypeScript + Vite | Most common stack; Claude writes it fluently |
| Styling | Tailwind CSS | Fast, consistent, easy dark mode |
| Offline | Service worker (Workbox) + IndexedDB (Dexie) | Proven PWA offline pattern |
| Hosting | Cloudflare Pages | Free, global, fast on mobile networks; custom domain tandem.example.com |
| API | Cloudflare Worker (Hono) | Talks to Sheets API, applies writes, hosts the MCP server later |
| Cache | Cloudflare KV | 30-second trip cache |
| Auth | Cloudflare Access | Google sign-in, 2-account allowlist, no auth code to write. Fallback: Clerk, if Access is awkward in the installed iPhone app or Tandem opens to other users |
| Data | Google Sheets API v4 via service account | The sheet stays the source of truth |
| Maps | Apple Maps or Google Maps links; OpenStreetMap tiles for the in-app map | No paid map API |
| Weather | Open-Meteo | Free, no key |
| Code | Private GitHub repo first, open-sourced later | Decide licence before going public |
| Tests | Vitest for validation rules; Playwright for the airplane-mode test | Rules are the logic most worth testing |

## Trip intake questionnaire

Claude asks these at the start of every new trip, a few at a time, and writes each answer into the sheet; they are the questions that shaped the NZ plan, plus the ones we learned mattered. Answers that rarely change (passports, home airports, adrenaline limits) are saved once as a traveller profile and only confirmed next time.

| # | Area | Question | Why it matters | Lands in |
| --- | --- | --- | --- | --- |
| 1 | Basics | Who is travelling, and what is the occasion (honeymoon, anniversary, birthday)? | Occasion drives special dinners, room upgrades, "tell them it's your honeymoon" notes | Trip |
| 2 | Basics | Exact or flexible dates? Any fixed days you cannot move? | Fixed points anchor the route | Trip, Days |
| 3 | Basics | Where are you flying from and back to? Same airport both ways? | Out of one city, home to another | Flights |
| 4 | Documents | Which passports does each traveller hold, and where are you resident? | Visa vs eTA (Indian passports need a full NZ visa) and deadlines | Checklist, Bookings |
| 5 | Documents | Passport expiry dates (month and year only)? Re-entry documents needed? | Validity rules; never store the numbers | Checklist |
| 6 | Money | Total budget, or comfort level per night and per activity? Splurge where? | Value vs Splurge picks; where the big dinners go | Stays, Overview |
| 7 | Money | Prefer refundable bookings even at a higher price? | Booking choices and cancel-by dates | Bookings |
| 8 | Pace | How many bases, and how many nights minimum per base? | NZ: 1-night hops early, 3-night bases later | Days, Stays |
| 9 | Pace | Early starts OK? Latest you want to be out? | 05:30 dolphin swims, 22:00 stargazing | Itinerary |
| 10 | Pace | How many Hard days in a row before you want a slow day? | Energy column and pacing checks | Itinerary |
| 11 | Interests | Make a wishlist: Must, Maybe, Skip. Anything you have always wanted to do there? | The Wishlist tab is the contract | Wishlist |
| 12 | Interests | Adrenaline: what's in and what's out? (bungy, swings, rafting, canyoning, skydiving, helicopters, small planes, jet boats) | NZ: bungy yes; no helicopters, planes or jet boats | Wishlist |
| 13 | Interests | Hikes: how long, how steep, and what kind of payoff (views, waterfalls, swims, glaciers)? | NZ: long scenic hikes with waterfall dips | Itinerary |
| 14 | Interests | Water: swimming ability, comfort in cold water, seasickness? | Rafting needs a 25 m swim; boat days need tablets | Itinerary, Checklist |
| 15 | Interests | Wildlife, stargazing, food, wine, culture, photography: rank them | Picks between similar options | Itinerary |
| 16 | Stays | What makes a stay perfect? (views, hot tub, adults only, kitchen, walkable, design) | NZ: views, hot tubs, adults-only | Stays |
| 17 | Stays | Hotels, lodges, B&Bs, whole homes: any you avoid? | Search filters | Stays |
| 18 | Food | Dietary needs, allergies, foods you are excited to try? | Restaurant picks; local favourites | Itinerary |
| 19 | Food | How many special dinners, and how fancy (Michelin, chef's table, view)? | NZ: Nest at sunset, Amisfield | Itinerary, Bookings |
| 20 | Getting around | Will you drive? Comfortable on the other side of the road, on gravel, at night? Licence type? | Rental, one-way fees, route choices | Itinerary, Checklist |
| 21 | Getting around | Longest drive you will accept in one day? Who drives? | NZ: 5 h Kaikōura to Tekapo was the max | Days |
| 22 | Weather | Which items need a weather backup day, and which can just be skipped? | Plan B column; Milford backup day | Itinerary |
| 23 | Timing | Any public holidays, festivals, moon phase or season effects to plan around? | Waitangi Day surcharges, full moon at Tekapo | Days |
| 24 | Bookings | Which items sell out and must be booked first? | Priority and Book by | Bookings |
| 25 | Prep | Travel insurance: which activities must it cover? | World Nomads covers bungy, canyoning, rafting | Checklist |
| 26 | Prep | Phone plan, offline maps, cards without foreign fees, power adapters? | Before-you-go checklist | Checklist |
| 27 | Gear | Cameras and mounts, hiking gear, swimwear, layers you will bring? | Packing list | Checklist |
| 28 | Style | Do you want every hour planned, or anchors plus free time? | How dense each day is | Itinerary |
| 29 | After | Do you want a trip log afterwards (photos, journal, what you spent)? | Expenses and archive features | Expenses |
| 30 | Sharing | Who else should see the plan (family, friends meeting you)? | Read-only share link | Trip |

## Milestones and timeline

Four milestones land the MVP by 10 Jan 2027, leaving 12 days of buffer before the first flight; reuse features come after the trip.

&#91;embedded content: build plan · 4 milestones before the trip\]

| Milestone | Delivers | Done when |
| --- | --- | --- |
| M0 Format and migration | Trip Sheet Format v1, template sheet, NZ sheet migrated on a copy, playbook for Claude | Copy passes a manual check against the format |
| M1 Read-only app | Login, Today, Trip, Bookings, Stays, Budget, installable on both iPhones | Both phones show the full trip from the home screen |
| M2 Edit, offline, sync | Ticks, edits, outbox, offline cache, conflict banner | Airplane-mode and two-person tests pass |
| M3 Checks and field test | Health checks, Plan B swap, polish; a weekend trip run on the app | All acceptance tests pass |
| v1 Reuse and MCP | Trips list, new trip from template, expenses, MCP server | A second trip is created by Claude end to end |

## Acceptance tests

The MVP is done when every test below passes on both iPhones and a laptop, using the real NZ sheet.

- [ ] **Airplane mode:** turn on airplane mode, kill the app, reopen from the home screen. Today, Trip, Bookings and Stays all load with full detail.
- [ ] **Offline edit:** in airplane mode, tick 3 items Done and edit one time. Turn signal back on; all 4 changes appear in the sheet within 1 minute with Updated by set.
- [ ] **Two people:** Parth and Sam edit different fields of the same item at the same time; both changes land.
- [ ] **Conflict:** both change the same time field; the second person sees the conflict banner and can choose.
- [ ] **Claude round trip:** Claude adds an item through the Sheets connector; it appears in the app within 1 minute. Ticking it in the app is visible to Claude on its next read.
- [ ] **Health checks:** on an unfixed copy of the NZ sheet, the app flags the Day 2 overlap, the Day 3 date mismatch, the Day 9 mismatch and the missing dolphin time.
- [ ] **Format tolerance:** add a new custom column to Itinerary in the sheet; the app keeps working and ignores it.
- [ ] **Login:** a third email cannot load the app or the API.
- [ ] **Speed:** Today view opens in under 2 seconds from the home screen on 4G.
- [ ] **Reuse:** copy the template, register a fake second trip, and it appears on the trips list with no code change.

## Decision log

Every real decision gets a row here, newest first, so future-us and Claude know why things are the way they are.

| Date | Decision | Why | Alternatives rejected |
| --- | --- | --- | --- |
| 27 Dec 2026 | The card over the map names the day, with now or next only on the day itself; First up and the second weather are gone; it drags from anywhere | Parth: "What is this first up", and swiping it didn't work | Keeping the first plan and Directions on top of every day |
| 27 Dec 2026 | Bookings and Clothes are slim rows with one line of facts; optional bookings sit last and are never Late; Expand all, the progress line and the days to go are gone; List or Map sits at the end of the date bar | Parth: these pages can be cleaner and easier to use, and the countdown isn't needed | Shrinking the type to fit the same facts |
| 26 Dec 2026 | Four places (Plan, Bookings, Lists, Money) and one menu behind your initial. The Trip map is a view of the Plan, Wallet is the Booked half of Bookings, Wear and Packing are Lists, and the bell and floating + are gone | Parth: too many menus, inconsistent, hard to get from one page to the next | Keeping seven tabs and only restyling them |
| 9 Nov 2026 | Money shows every cost as a line, grouped by the To do groups or by day (Parth's choice, remembered per phone), each with one bar split into booked, to book and day to day, per person amounts, things with no price counted, optional plans kept apart, and how much of what's booked is refundable today. Stays spread over their nights in the day view; food and fuel spread evenly | The old page had three blunt buckets and couldn't say what was booked | A budget cap (Parth: just show the plan), a table, one big bar |
| 8 Nov 2026 | Book next: one booking at a time, most pressing first, with "I'm booking this" shown on the other phone for 3 hours, and Booked by recorded. Claude gets next_bookings, start_booking, stop_booking and a richer log_booking, and books with Claude in Chrome but stops before payment | Two people booking from two phones can double-book; the deadline list alone didn't get anything booked | A shared lock that never expires, letting Claude pay |
| 8 Nov 2026 | Reminders come from one set of rules in shared/alerts.ts: the bell lists them and the Mac mini pushes the same ones (Web Push, VAPID keys in .env). Morning reminders at 9 AM in the phone's own zone, Today at 7:30 AM, Tomorrow at 7 PM, an hour before booked plans, and a note to the other person when someone books. Each person picks the kinds in their profile | One source means the list and the notifications never disagree; the phone's zone keeps reminders sensible at home and abroad | Storing reminders as rows, email reminders, a native app for notifications |
| 8 Nov 2026 | Documents tab: links (Google Drive shown inside the app) or uploads to data/files behind the site password, linked to bookings and shown on their cards and in the Wallet; uploads are cached on the phone for no signal | Confirmations need to be at hand at a counter with no signal; Drive keeps Google's own sign-in | Storing files in SQLite, Drive only |
| 8 Nov 2026 | Weather from Open-Meteo, fetched once a day on the Mac mini for where you sleep plus anywhere over 40 km from it. Within 16 days it's a forecast; further out it's typical weather for that date from the last ten years, always labelled Typical | A forecast doesn't exist beyond 16 days, and showing old averages as a forecast would be making things up | Fetching from each phone, a paid weather API, no weather until the trip |
| 8 Nov 2026 | Design principles from Norman, Krug and progressive disclosure are project rules (CLAUDE.md): plans as a timeline with kind icons and status rings, titles of 2 to 5 words with details in notes, one-word deadline tags, help behind an info button, one progress bar per list, Inter for text and Fraunces for headings | Parth found the app too text-heavy and hard to scan on a phone | Keeping sentence titles, spaced capital labels, a serif for body text |
| 8 Nov 2026 | On the trip Tandem opens on Today, first in the bar, with Today and Tomorrow cards; Fahrenheit by default with Celsius in the profile | Today is what you open the app for on the trip; dollars-first already set the default | Map first in both modes |
| 1 Nov 2026 | The app database is the only source of truth; the Google Sheet is retired, with nightly backups to the Mac's internal disk | Parth: the sheet is irrelevant now that the app holds the real trip | Keeping Sam's sheet as master until cutover |
| 1 Nov 2026 | Data lives in SQLite on the Mac mini; the app is the editor, no sheet backend. Replaces the Sheets source-of-truth, Cloudflare Worker, KV and Pages decisions below | Quickest to build: password gate, tunnel, launchd and deploy pattern already exist from Wedding Looks. Risk accepted: if the Mac mini goes down abroad, phones work offline but stop syncing. SQL stays plain so a later move to D1 is small | Cloudflare D1 (recommended at the time), Durable Objects, Firestore, Supabase, Turso, Sheets |
| 1 Nov 2026 | Claude edits through MCP tools, built right after the first screens | With no sheet, Claude needs its own way in before the trip | Tools after the app; import files |
| 1 Nov 2026 | Shared password via site-gate, and each phone picks a name once. Replaces Cloudflare Access | Same pattern as the other sites; to be strengthened later | Google sign-in, separate passwords |
| 1 Nov 2026 | NZ data: keep planning in Sam's sheet, re-import at cutover, delete the Tandem copy afterwards | Live plan stays usable until the app is ready | Freezing the sheet |
| 1 Nov 2026 | Claude Code does M0 (sheet migration) as well as the app | Claude Code has access to the sheet | Doing M0 in claude.ai chat |
| 1 Nov 2026 | Migrate a copy of the NZ sheet first, then switch | Live plan stays safe during migration | Migrating in place |
| 1 Nov 2026 | Domain: tandem.example.com | Parth's own domain; easy to remember | Free pages.dev address |
| 1 Nov 2026 | Sign in with Google via Cloudflare Access (Google identity provider) | Google login with zero auth code, protects app and API at the edge, free | Clerk (kept as fallback: better in-app login UI, needed if Tandem opens to other users), email codes |
| 1 Nov 2026 | Name: Tandem | Built for two people planning and travelling together | Daypack, Itinerow, Rowtrip, Plan B |
| 1 Nov 2026 | MVP must be field-tested by 10 Jan 2027 | Leaves 12 days of buffer before the first flight | Building during the trip |
| 1 Nov 2026 | Claude builds most of the code; Parth reviews and owns | Parth is happy to invest time with Claude doing the build | Hiring out, no-code |
| 1 Nov 2026 | Host on Cloudflare (Pages, Worker, KV, Access) | Free, reliable while we are abroad, built-in private login | Mac mini via Tailscale (fails if the home machine goes down mid-trip) |
| 1 Nov 2026 | Trail Map look, with a sepia version as dark mode; Fraunces and DM Mono in both | National park poster feel, strong in daylight; dark mode follows the phone. Night Sky was tried first and dropped because it read as a different app | Big Poster, Glacier, Sunset Pop |
| 1 Nov 2026 | Swiping cards on the trip: right finishes, left is later, with Undo; while planning a swipe only browses | Finishing a task should feel physical, and a stray swipe while planning shouldn't tick anything | Scroll paging |
| 1 Nov 2026 | To do tab holds Stays, Bookings, Checklist, Ideas and Flights; profile opens from the initial at the top. Likes are optional and any option can become the plan with one tap, moving its nights and booking | Everything still open in one place, and a choice shouldn't need both people | Votes required on every stop; separate tabs |
| 1 Nov 2026 | Money and Wallet built; shared spending splits equally | Equal split is the default for two people | Per-expense splits |
| 1 Nov 2026 | A new version waits for a tap: the sync pill says so, and the app checks when reopened and every 30 minutes | A reload should never land mid-edit or at a counter, and a Home Screen app can stay open for days | Silent automatic reload |
| 1 Nov 2026 | Delete moves items, checklist entries and spending to a Deleted list with Restore, and most changes offer Undo; search covers everything, labelling stays not chosen and skipped ideas | Safer with two people editing, and nothing should be hard to find | Permanent delete |
| 1 Nov 2026 | Tandem stays for two people with no login; anything new must not block opening it to others later (see Path to more people) | Only Parth and Sam use it now | Clerk or Google login now |
| 24 Dec 2026 | Plans with a start time, or a part of the day like Evening, always run by the clock. Only plans without either have a drag handle, and Order places just those. Replaces the 1 Nov choice that a dragged order beats start times | A 1 PM lunch sat below a 5:30 PM kayak because the day had once been dragged | Keeping the dragged order with a warning; changing times by dragging |
| 1 Nov 2026 | A day can be dragged into its own order, kept in an Order column; Checks warns when that order contradicts start times. Places come from a pasted Google or Apple Maps link or a pin dropped on the map | Planning by hand should be as easy as planning with Claude | Reorder by editing times |
| 2 Nov 2026 | Each traveller has Travel details across trips: rental car company (Avis by default) and discount codes and memberships, editable in the profile and by Claude (get_travellers, update_traveller); matching codes show on bookings. No passport, licence or card numbers | Bookings should use the right company and codes without remembering them | Codes in booking notes |
| 2 Nov 2026 | Times show in 12-hour form (9:30 AM, 9:30 to 10:30 AM); an item in another time zone names it (India time, Singapore time) and flight times carry their airport (11:35 PM BOM time). Stored times stay 24-hour | Easier to read, and a flight can't be misread across time zones | 24-hour display |
| 2 Nov 2026 | Flights get Google Flights, Kayak and Skyscanner price searches built from the flight data; Claude gets update_booking and is told what a good link is | A typed Google Flights link breaks if an airline name is added, so the app builds the searches itself | Typed search links |
| 2 Nov 2026 | Map style switch: our map (offline), Aerial (LINZ photos, needs a free LINZ key in TANDEM_LINZ_KEY) and Topo (hill shading and contours made in the browser from free AWS elevation tiles); the online styles say so when there's no signal | A Google-like look and hike detail without paying or losing offline | Google or Mapbox maps |
| 2 Nov 2026 | Search also finds new places through OpenStreetMap's free Photon service, leaning to the trip's area, and one tap adds a place to a day | Adding a place should not need a pasted link | Google Places |
| 2 Nov 2026 | Quieter pins: an unchecked pin shows a small label with Looks right, not a question box; drive times sit on the day's route; Trip mode's Next card at the top of the sheet is the next-stop button (a second floating one was tried and dropped as clutter); the map reopens where you left it unless that's turned off in the profile | Less in the way, more of what you need at that moment | |
| 2 Nov 2026 | Checklist tasks carry a Link (official page, shop or booking page), shown as a link button; Claude can add or change it with update_checklist_item and is told to use only real pages it found | One tap from the task to where it gets done | Links in the notes text |
| 2 Nov 2026 | Amounts show the home currency first (USD), with the local or original amount in smaller type after it; amounts are still entered in the currency they were paid in | You think in dollars; the local amount is what the receipt says | Local currency first |
| 1 Nov 2026 | Map language: solid line drive, dotted arc flight, square stay, round stop (hollow to book, solid sorted), with a key; whole-trip view shows stays only until zoomed in | Each shape has one meaning, so the map reads at a glance | One pin style for everything |
| 1 Nov 2026 | Wide screens get their own layout from 768 px: full map with a docked panel, a side rail instead of the bottom bar, days as columns in Plan | The app is used on the web as well as on phones, so a phone column on a desktop wastes the screen | One narrow column everywhere |
| 1 Nov 2026 | App icon is two peaks, a sun and two travellers on a trail; the Home Screen icon is embedded in the page | The site password covers icon files too, and a phone that can't fetch one shows a plain letter | Making icon files public |
| 1 Nov 2026 | A 7 MB overview map (to zoom 10) ships inside the app; the 179 MB file stays an opt-in save | The map is never blank with no signal, on any phone, before anyone saves anything | Requiring the full save; building a native app first |
| 1 Nov 2026 | Claude connector as one remote MCP server with OAuth, on its own port | Works for Claude.ai, the phone app and Claude Code from one URL. The site password can't protect it, so it has a separate long passphrase in the git-ignored .env | Local stdio server, sharing the site password |
| 1 Nov 2026 | Map-first home with Plan and Trip modes; Plan tabs Map, Plan, Money; Trip tabs Map, Today, Wallet | The map is the point of the app in both phases; auto switch on Day 0, manual switch kept | Five tabs, a photo-led Journey home, a swipe deck of days |
| 1 Nov 2026 | MapLibre with one PMTiles extract, 179 MB, hosted on the Mac mini and saved to the phone | Works with no signal and takes our own colours. Corridor bbox 167.3,-45.7,174.1,-42.1 at zoom 15, cut from a Protomaps daily build with `pmtiles extract` | Mapbox, Google Maps, Apple MapKit JS |
| 1 Nov 2026 | Places tab holds coordinates; items and stays point at it by Place ID | Moving one pin fixes every plan there. Every pin starts unchecked | Latitude and longitude on each row |
| 1 Nov 2026 | Road lines live in data/lines, built on the Mac mini from the public OSRM router | Generated data, never edited, so it stays out of sync. No account needed | A Routes tab, openrouteservice, self-hosted routing |
| 1 Nov 2026 | Installable web app (PWA), not a native iOS app | Both on iPhone but prefer web; one codebase for phone and laptop | Native Swift app, Expo |
| 1 Nov 2026 | Define Trip Sheet Format v1 with stable IDs | Lets the sheet act as a database and survive edits by people and Claude | Row-number addressing |
| 1 Nov 2026 | Google Sheets stays the source of truth | Keeps planning flexible and keeps Claude's Sheets connector working | Moving data to a database (D1, Postgres) |
| 1 Nov 2026 | Build our own app instead of adopting TREK, TripIt, Wanderlog or Tineo | None can hold our sheet's structure (Plan B, Energy, pick toggles, deadlines) | TREK self-hosted, AppSheet or Glide |
| 1 Nov 2026 | Reusable system for future trips, not a one-off | Worth building properly once | NZ-only quick view |

## Planned versus paid (designed, not built)

Parth asked for this to be automated by Claude rather than typed in. The plan, for when it's built:

- **Where the numbers come from:** each booking keeps its estimate in Cost total until it's booked. log_booking already takes the amount actually charged, so "paid" is a new Paid column on Bookings, set by Claude from the confirmation email (Gmail connector) or the card statement, never guessed.
- **What Claude does:** a tool such as reconcile_payments reads the booked bookings, finds each confirmation email, and fills Paid, Paid on, Refundable amount and Currency, citing the email it used. Anything it can't find stays blank and is listed for a person to check.
- **What the app shows:** Money gets a Planned, Booked and Paid line per category (stays, flights, car, activities, food), with the gap to the budget and what would come back if you cancelled today, from Refundable amount and Cancel by.
- **Spending on the trip:** log_expense already exists; Claude can add a receipt photo's total, and the split between travellers stays as it is.
- **Rule:** Paid is only ever filled from a source, and the source is kept in Notes, so nothing is made up.

## Path to more people

Tandem is for two people today, with one shared password and a name picked on each phone. Opening it to others later needs these, in this order, and nothing built so far blocks them:

1. **Accounts:** a sign-in service such as Clerk, so each person has their own login. The name on each edit would come from the account instead of the name picked on the phone.
2. **Members per trip:** each trip lists who can see it. Trips already live as separate records, so this is a list on the trip and a check on every request.
3. **A server that isn't the Mac mini:** a hosted database, because the Mac is a single point of failure for strangers. The SQLite store keeps all its SQL in one file for this reason.
4. **Maps for any area:** an offline map file per trip, cut to that trip's area, instead of the one South Island file.
5. **Claude per person:** the connector's sign-in moves from the shared passphrase to each person's account.

## Open questions

- [ ] App name: decided, Tandem.
- [ ] Migrate in place or a copy: decided, a copy first.
- [ ] Which Google account owns the template and trip sheets: personal Gmail or a shared one for both of you?
- [ ] Domain: decided, tandem.example.com. Is example.com's DNS on Cloudflare? (Access needs the domain on Cloudflare.)
- [ ] Should Sam get full edit rights in the app from day one, or start with ticks only?
- [ ] Licence when open-sourcing: MIT (anyone can reuse freely) or AGPL (changes must stay open)?
- [ ] Expenses: track who paid, to settle up later, or just totals?
- [x] Should the app send reminders? Decided 8 Nov 2026: yes, see the decision log.
- [ ] Is the Flights tab worth keeping in the sheet, or should flights live only in Itinerary rows with Kind = Flight?

## Changelog

| Date | Version | Change |
| --- | --- | --- |
| 1 Nov 2026 | 0.5 | Trail Map look with sepia dark mode; built-in overview map; Claude connector with 14 tools; trip picker. This supersedes the tool table in How Claude works with the app |
| 1 Nov 2026 | 0.6 | Swipe cards, Decide tab with votes, Money with evening up, Wallet, moving an item to another day, Votes column on Stays |
| 1 Nov 2026 | 0.4 | Map-first redesign: Plan and Trip modes, Places tab, offline map file, road lines. Screens section above is superseded where it disagrees |
| 1 Nov 2026 | 0.3 | Sheet backend replaced by SQLite on the Mac mini; site-gate password; MCP tools moved before the trip. Sections above that describe Sheets, Cloudflare Workers and Access are superseded |
| 1 Nov 2026 | 0.2 | Named Tandem; Google sign-in via Cloudflare Access; domain tandem.example.com; migrate a copy first; Claude Code owns M0 |
| 1 Nov 2026 | 0.1 | First draft: architecture, Trip Sheet Format v1, features, validation rules, intake questionnaire, milestones, decision log |
