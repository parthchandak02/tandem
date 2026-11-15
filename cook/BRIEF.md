# Brief: Tandem UI polish

Target: Make the existing phone-first trip planner for two travellers look and feel like a finished, polished product. Stack: React + Vite + Hono, Inter (on purpose) + Fraunces for headings.
Size: Light. Hard cap 2 hours from 2026-11-15 03:01 UTC.

References: cook/refs/R01 to R06, same quality in own style (trail map / national park poster look already in the app). Originals: live product screens collected at start (trip planner category). Do not name them in public files.
Shots: S01 Plan phone+wide light, S02 Plan phone dark, S03 To do/Bookings phone light, S04 Map phone dark, S05 Money phone light+dark, S06 Checklist phone light. Setup: seed sample data, dismiss intro, pick person Alex, `?now=` as in e2e/looks.mjs.

Bar: layout 9/10 | type 9/10 | color 9/10 | components 9/10 | polish 9/10 | motion 9/10.
Calibration offset: none yet.

Rules: default slop ban list. Project overrides: Inter allowed (CLAUDE.md); Fraunces for headings; trail-map palette (warm paper, park green, orange to-book); Tandem controls only (Choice, not select); no em or en dashes. Extra bans: none beyond project. Must include: 44pt taps, one main solid action, short titles, honest data labels, dark mode parity.

Time: cap 2h. Started: 2026-11-15 03:01 UTC.
Deliverable: polished working build, stills in cook/stills, ledger in cook/ROUNDS.md, PR to main.
Permissions: commit each round yes, push branch yes, deploy no, publish no, no prod data or secrets. Dev/mock/fixture only. Dev servers on 127.0.0.1:8833 (and 8834).
Judges: 2 fresh critics per round when subagents work; else self-scored and marked.
Gate: Parth is not watching per round; do not ping. Stills stay local (git-ignored).

Parth's words: "Make the UI look and feel like a finished, polished product. It is a phone-first trip planner for two travellers (Inter is the chosen font on purpose)."

## Decisions

- Size Light, hard cap 2h, 2 critics per round if subagents work else self-score.
- References: none given; collect 3 to 6 live products in category; own style at that quality.
- Bar 9/10 per dimension. Slop ban plus CLAUDE.md / project rules win.
- Shots 390x844 and 1440x900, light and dark.
- Commit each round; push cook/ui-polish; no deploy, no publish, no prod/.env/secrets.
- Gate: no per-round ping. Stills in cook/stills (git-ignored), ledger in cook/ROUNDS.md.
- Never edit /home/parth/projects/tandem. Stop every process started before finish.
- Inter kept on purpose (project override of default-font ban).
