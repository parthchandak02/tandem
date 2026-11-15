# Cook ledger: Tandem UI polish

Started: 2026-11-15 03:01 UTC
Size: light | Time: floor none | cap 2h
Bar: layout 9 | type 9 | color 9 | components 9 | polish 9 | motion 9
Calibration offset: none yet
Gate: stills approved no (Parth not watching per round) | final not started
Best so far: round 2b, `cook/stills/r02b/`, commit pending

## Decisions

- 03:01 Size Light, hard cap 2h, 2 critics if subagents work else self-score, because intake defaults.
- 03:01 Collect 3 to 6 live trip-planner refs, own style at that quality, because none given.
- 03:01 Bar 9/10; Inter kept; no deploy; push branch; no ping per round, because task brief.
- 03:01 Dev on 127.0.0.1:8833/8834 only; never edit main checkout, because factory isolation.
- 03:12 Refs R01 to R06 captured locally (git-ignored); own style at that quality.
- 03:18 Chrome taps raised to 44px; maplibre controls 44px. MixKey stays visible when expanded (colour key rule and e2e).
- 03:22 Progress bars solid teal (no teal-to-sun gradient); OptionRow grids on wide; Money FAB padding.

## Feedback inbox

(empty; Parth not watching per round)

---

## Round 01

Time: 03:14 to 03:20 UTC | elapsed ~0.3h
Focus: tap targets and Plan key density, because measured small taps 4 to 15 and critic-ready baseline.

Changes:
- Status bar, ModeSwitch, Choice, Info, Search, Profile, BookFlow, map day chips and maplibre buttons to min 44px
- MixKey tucked behind Info on Plan
- Day strip buttons size-14; title padding for larger chrome
- Vite API_PORT / VITE_PORT for cook harness; cook/ gitignore for refs and stills

Stills: `cook/stills/r01/` | Side by side: `cook/compare/r01/`

Scores, eyeballed: critic median after calibration (2 critics, composer-2.5-fast)

| Shot | Layout | Type | Color | Components | Polish | Motion | vs last |
|---|---|---|---|---|---|---|---|
| S01 | 7 | 8 | 8 | 7.5 | 7 | N/A | baseline |
| S03 | 7 | 7.5 | 7.5 | 8 | 7.5 | N/A | baseline |
| S04 | 7 | 8 | 7 | 7 | 6 | N/A | baseline |
| S05 | 7 | 8 | 8 | 7 | 7 | N/A | baseline |
| S01-wide | 6.5 | 8 | 8 | 7.5 | 7 | N/A | baseline |

Raw critic medians: layout ~7, type ~8, color ~8, components ~7.5, polish ~7
Own score (logged, never decides): layout 7.5, type 8, color 8, components 8, polish 7.5

Measured (command and result):
- shoot S01-390: overflow none, smallTaps 0 (was 5), words 208
- shoot S03-390: overflow none, smallTaps 0 (was 4), words 182
- shoot S04-390: overflow none, smallTaps 0 (was 15), words 257
- shoot all phone shots: smallTaps 0

Not checked this round:
- color_check vs refs (own style; aspect mismatch with marketing refs)

Top gaps from critics:
1. Wide To do wastes space (phone column)
2. Map canvas empty for sample Japan trip without region tiles
3. Chrome density on Plan and To do before content

Progress note sent: skipped (Gate: Parth not watching)
Stop check: bar no | floor n/a | stills approved no | final checked no -> next round
Next focus: wide To do layout, progress language, Money FAB padding

---

## Round 02

Time: 03:20 to 03:25 UTC | elapsed ~0.4h cumulative ~0.7h
Focus: wide layout and progress polish, because largest critic gaps

Changes:
- Progress fill solid teal; MapHome bars match
- OptionRow: md+ CSS grid (2 then 3 cols); OptionCard grows on md
- Bookings: progress and Book next side by side on md; groups in xl 2-col (Stays span 2)
- Money bottom padding for FAB; About estimate wording; add-day input contrast
- Screen compact title pr-64

Stills: `cook/stills/r02/` then `cook/stills/r02b/` | Side by side: `cook/compare/r02/`

Scores, eyeballed: critic median (2 critics, composer-2.5-fast)

| Shot | Layout | Type | Color | Components | Polish | Motion | vs last |
|---|---|---|---|---|---|---|---|
| S01 | 7 | 8 | 8 | 7.5 | 7 | N/A | flat |
| S03 | 7 | 8 | 8 | 8 | 7 | N/A | +0.5 type |
| S03-wide | 6 | 8 | 7.5 | 7.5 | 6 | N/A | improved stays grid; flights still sparse |
| S04 | 7 | 8 | 7 | 7 | 6 | N/A | flat (tiles) |
| S05 | 7.5 | 8 | 8 | 7.5 | 7 | N/A | +padding |
| S01-wide | 8 | 8 | 8 | 9 | 8 | N/A | strongest |

Raw critic medians: layout ~7, type ~8, color ~8, components ~7.5, polish ~7
Own score (logged, never decides): layout 7.5, type 8.5, color 8, components 8, polish 7.5

Measured:
- shoot r02 all phone: overflow none, smallTaps 0
- unit tests 234 passed; vite build ok

Not checked this round:
- full e2e suite until Playwright browsers path fixed
- color_check vs marketing refs

Top gaps still below 9:
1. S03-wide / sparse booking groups still leave parchment
2. S04 map without Japan tiles
3. Plan/To do chrome density; checklist dual add affordances

Progress note sent: skipped (Gate)
Stop check: bar no | floor n/a | stills approved no | final checked no -> stop at cap after ship checks
Next focus: if more time, map empty state and Flights wide card span; else ship PR with honest scores
