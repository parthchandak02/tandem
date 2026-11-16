# Cook ledger: Tandem Wear tab

Started: 2026-11-16 12:12 PST
Size: light | Time: floor none | cap 2.5h (14:42 PST)
Bar: layout 9 | type 9 | color 9 | components 9 | polish 9 | at-a-glance 9
Calibration offset: none yet
Gate: stills sent per round to the Orchestrator thread | final: PR only, no deploy

Decisions: see cook/BRIEF.md.

## Feedback inbox

- 2026-11-16 Parth (brief): "every day repeats the same long comma lists for both people", "+1/+5 overflow hides what is different", "tag is tiny grey text far right", "packing list is a long flat list with day counts and no grouping or check-off" | round 1 | addressed in r01, verify in r02

---

## Round 01

Time: 12:12 to 12:35 PST
Focus: whole screen rebuild, because Parth's list covers every part

Changes:
- Day cards: big Fraunces day number, title, date, day tag as icon pill on the right
- Pieces shared by both shown once (avatar pair), then only each person's differences; no "+N" overflow
- Chips with kind icons; standout kinds (jacket, swim, smart, layer, hat) lead with teal icons; own picks filled
- Today card on top when the date is in the trip
- Packing list grouped (Clothes, Layers, Jackets, Shoes, Swim, Going out, Hats and extras) with counts, Tick check-off, Progress "n of m packed", Choice for whose list
- Wide: days in two columns beside a sticky packing list

Stills: cook/stills/r01/ | Side by side: cook/compare/r01/all.jpg

Scores, eyeballed (2 fresh critics, sonnet), median per dimension across shots:
| Critic | Layout | Type | Color | Components | Polish | Glance |
|---|---|---|---|---|---|---|
| A (median of 5 shots) | 5 | 7 | 7 | 6 | 4 | 5 |
| B | 6 | 6 | 6 | 6 | 5 | 6 |

Measured: overflow none at 390; small taps 0 on W01 to W04 (W05 sheet 4, unchanged code); tsc ok, vite build ok.
Not checked: color_check (no reference images).

Top gaps: Back to map pill and + cover chips (app chrome, steps aside on scroll); overlapped avatars read as a glitch; tag outline too faint; light chip contrast; identical consecutive days still repeat.
Next focus: merge identical days, word labels for Both/person, filled tag, chip contrast.
