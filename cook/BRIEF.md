# Brief: Tandem Wear tab

Target: the Wear tab (per-day outfits for both travellers plus the packing list). Today it is a wall of near-identical comma lists, "+N" hides differences, the day tag is tiny grey text, and packing is a flat list with no grouping or check-off. Goal: at a glance, what to wear today and what to pack, with only the differences called out.
Size: Light. Hard cap 2.5h from 2026-11-16 12:12 PST.

References: none from Parth. Patterns taken from 4 packing-list, outfit-planner and weather apps (named only in the local ledger notes, not in public files): grouped suitcase categories with counts and round ticks; progress "n of m packed"; day cards led by a big date numeral and a condition tag; shared items shown once with per-person deltas.
Shots: see SHOTS.md (W01 to W05).

Bar: layout 9 | type 9 | color 9 | components 9 | polish 9 | at-a-glance clarity 9 (critic median, 2 fresh critics per round).
Calibration offset: none yet.

Rules: project CLAUDE.md wins: Inter + Fraunces, trail-map palette, Tandem controls (Choice, Tick, Progress, Info), 44pt taps, dark parity, no em or en dashes, filled = own pick.
Data: throwaway sample DB in local/cookdata (git-ignored) on 127.0.0.1:8833; Sam set to womens/dressy and Alex to mens so the travellers differ. Live DB and /srv untouched.
Scope: client code for the Wear tab and packing list; get_wear/set_outfit and MCP unchanged.
Deliverable: one PR to main from cook/wear-tab, labels factory + factory:review. Never merge, never deploy.
Gate: each round's side-by-side goes to the Orchestrator thread; keep going.

## Decisions

- Archived the 2026-11-15 run to cook-archive/2026-11-15/ and reused its shoot harness.
- No reference images downloaded (quota): references are described patterns, so no color_check against refs.
- Packed ticks are kept per phone in localStorage (`packed:<trip>:<who>`), not synced: packing happens at one suitcase and this keeps the data API unchanged. They never change the trip, so they need no data-edit.
- Today gets its own card on top when the date falls in the trip; the "Every day" list skips it.
- Reused Tick (with its DONE stamp) for packing so a tick looks the same everywhere.
- Shots use now=2027-04-12 (Day 2 of the sample) so Today shows.
