# Tandem: rules for working on this project

Tandem is a trip app for two people, read on a phone at a trailhead and on a laptop at home.
Parth decides; ask in short multiple-choice questions with the detail in each option.

**Read `docs/DESIGN.md` before any UI change.** It holds the parts every screen shares (status circle,
category colours, the "you are here" ring, shapes, slim rows that open, facts in fields). Use them as
they are; if one doesn't fit, change it there first, then everywhere.

## Design principles (follow on every change)

Grounded in Don Norman's *The Design of Everyday Things*, Steve Krug's *Don't Make Me Think*
and progressive disclosure. Parth asked for these to guide all work from 8 Nov 2026.

1. **Show it, don't write it.** Prefer an icon, colour, position or a number to a sentence.
   A plan is a timeline stop with a kind icon, not a line of prose.
2. **One obvious next step per screen.** The main action is the one solid button. Secondary
   actions are outlined. Anything else is one tap away, never more than one level deep.
3. **Short words.** Titles 2 to 5 words. Deadlines are one word (Late, Today, Wed, 12 Dec).
   Section labels are short sentence case. Details live in notes and open on tap.
4. **Help behind an ⓘ.** Explanations go in `<Info>`. Only what's needed to act stays on
   screen. Safety notes (no passports or card numbers, stop before paying) always stay visible.
5. **One meaning per signal, everywhere.** Orange ring = to book, filled = sorted, dashed =
   optional, the same on the map, the timeline and keys. A new colour or dot needs a key.
6. **Feedback for every action.** A toast with Undo for edits, a status line for saves, a
   loading shimmer or the weather animation while waiting. Never a silent button.
7. **Signifiers.** Things you can tap look tappable. 44 pt minimum targets. Don't hide the
   only way to do something behind a gesture.
   Anything that gets booked shows its state (Booked or Not booked yet) and a Book action
   wherever it appears, not only on Bookings. Checkboxes show a faint tick.
   Every state can be taken back at any time, not only while the toast shows: booked can go
   back to not booked, done to not done (Parth, 10 Nov 2026).
8. **Nothing covers content.** Nothing floats over a list: Add, Search and the menu share one row at
   the top of every screen. Nothing sits in iOS's top blur band (see `--edge` in styles.css).
9. **Honest data.** Never present a guess as fact: typical weather says Typical, estimates
   say so, every price and pin has a source.
   Photos show the place or option's actual place (look at each one before using it), with the
   photographer and licence credited. Days show drawings unless someone picks Photos or Text; signed out shows photos (docs/DESIGN.md). A new photo gets a new file name, because
   phones keep old photos cached.
13. **Group by what things are.** Long lists are grouped the way people think of them
   (bookings by Flights, Stays, Car, Activities, Dining), each group with its own count.
10. **Type.** Inter for text and controls, Fraunces only for headings and big numbers.
    No heavy weights on body text.
11. **Tandem's own controls, never the browser's.** No `<select>`: use `<Choice>` (side-by-side
    buttons for 2 to 4 options, chips for short lists, a panel for long ones). Focus, selection
    and caret use the app's colours. One form per job: reuse the shared Add sheet rather than
    copying a form onto a screen.
12. **Show sections only when they have something to say.** Even up appears once there is
    spending; empty states say what to do in a few words.
14. **Four places, one level deep.** Plan, Bookings, Lists and Money hold the trip; everything about
    you or the app sits in the menu behind your initial (Parth, 26 Dec 2026). Before adding a tab, a
    menu, a sheet or a button, find the one that already does that job and use it. A thing has one
    home, and its count is worked out in one place (`bookingRows` for bookings).

## Before shipping any screen change

- Run `sh scripts/e2e.sh looks` and look at the screenshots in `local/shots/` on a phone
  and a wide screen, light and dark. Compare with the previous version.
- Run the unit tests and the browser tests (`features`, `cards`, `trip`, `offline`, `search`, `optional`, `view`, `tripmode`, `expanded`, `wear`, `nightline`, `topbar`, `daystrip`, `daycard`, `nightlink`).
- Ask: what can be removed? Could a sentence be an icon? Is there exactly one main action?

## Working rules

- The view-only copy (server/view.ts, shared/redact.ts, web/lib/view.ts) has no password: it is
  what anyone sees at the main address before entering the password, and at /view. Every control that changes the trip needs `data-edit`, every fetch goes through
  `api()`, and any new private field must be redacted in shared/redact.ts. Run
  `sh scripts/e2e.sh view` before deploying.

- An open page finds a new version by comparing its build time with `version.json` (web/lib/useUpdate.ts),
  as well as the browser's own signal, which a waking phone can miss. After changing either, run
  `BUILD_NEXT="npx vite build" sh scripts/e2e.sh update`.
- Deploys go through `deploy@tandem` (the Review app's Deploy), never by hand; see Deploy in AGENTS.md.
- The app database is the only source of truth. Back it up to `~/Backups/tandem` before any
  bulk data change, and write data through `POST /api/trips/:id/changes` so phones sync.
- Secrets live only in the git-ignored `.env`. Real trip data never goes in the repo.
- Writing: plain words, no em or en dashes, they/them for anyone unnamed.
