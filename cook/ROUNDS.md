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

---

## Round 02

Time: 12:19 to 12:23 PST
Focus: glance and polish, because critics: avatar overlap read as a glitch, faint tag, low chip contrast, repeats
Changes: back-to-back identical days merge into one card (shared/wear.ts runs, unit tested); names and "Both" in words, not initials; filled tag; suggestion chips at ink 75%; card edge on day cards; "Every day" renamed "Other days" under Today; dropped the duplicate Today badge.
Stills: cook/stills/r02/ | Side by side: cook/compare/r02/all.jpg
Scores, eyeballed: A medians layout 6, type 7, color 7, comp 6, polish 6, glance 5 to 7 | B 6, 6, 6, 5, 5, 6
Measured: overflow none, small taps 0 (W01 to W04); 374 unit tests pass; e2e wear failed on the renamed region, test updated.
Next focus: phone chips stack one per line; Today not distinct; no path to packing on phone.

---

## Round 03

Time: 12:23 to 12:26 PST
Changes: name inline before chips; Today card gets an accent border; phone "Packing list, n of m packed" button jumps to the list; chips 13.5px.
Stills: cook/stills/r03/ | Side by side: cook/compare/r03/all.jpg
Scores, eyeballed: A layout 6 to 8, type 7 to 8, color 7, comp 6 to 8, polish 6 to 7, glance 6 to 8 (packing W04 best: 8 8 7 8 7 8) | B 6, 6.5, 6.5, 6, 5.5, 6.5
Measured: overflow none, small taps 0; e2e wear 9/0, view 31/0, features 36/0, cards 27/0, trip 10/0, offline 6/0, search 16/0, optional 14/0, tripmode 17/0, expanded 7/0, nightline 6/0 (pass/fail).
Top gaps: wrapped chips fell under the name so Sam's chips looked unlabelled; amber tag in dark clashed with amber own-pick chips.

---

## Round 04 (last, usage stop)

Time: 12:26 to 12:30 PST
Changes: fixed label column with hanging indent for wrapped chips; day tag neutral outline with accent icon so amber fill means only "own pick"; chips 13px.
Stills: cook/stills/r04/ | Side by side: cook/compare/r04/all.jpg
Scores: not measured (stopped before a critic pass to save weekly usage).
Own score (logged, never decides): layout 7.5, type 7.5, color 7.5, comp 7.5, polish 7, glance 8.
Stop check: bar no (critic medians 6 to 7 in r03) | cap not reached | stopped on usage per brief | PR only, no deploy.
Still below bar: phone Today card is tall with long data names; wide masonry is ragged and leaves a right gutter; day sheet still lists both people's suggestions in full; packing ticks are per phone only; app chrome (Back to map, +) overlaps at rest.

---

## Round 05 (Orchestrator note)

Feedback (Orchestrator, weighed like a critic): "on phone 390 the floating + button and 'Back to map' pill sit on top of the day cards... leave bottom padding or move them. The A/S avatar stacks next to shared items read as noise; 'Both' as a word may be clearer."
- "Both" as a word: already done in r02 (proof: cook/stills/r04/W03-1440-dark.png).
- + already stepped aside on scroll; the trip-mode Back to map pill did not. It now uses the same `fab away` behaviour (web/App.tsx), which affects every tab in trip mode. Bottom padding pb-36 was already in place, so the last card clears both buttons.
Measured: after scrolling down 500px, pill opacity 0 and still centred (x 195 of 390); after scrolling up 200px, opacity 1 (cook/shoot-scroll.mjs, still cook/stills/r05/W01-390-scrolled.png). tripmode 17/0, wear 9/0, view 31/0, unit 374 pass.
Scores: not measured (usage).

---

## Round 06 (Orchestrator must-fix)

Feedback (Orchestrator on r02 stills): "at 390 the + and 'Back to map' cover the Day 1 rows... make that a must-fix this round."
Changes: on the Wear tab nothing floats. The + is hidden there: Wear's own actions are tapping a day and ticking packing, and adding plans, spending and checklist items stays on the other tabs. In trip mode the Back to map pill becomes a 44pt map button beside the Packing list button on phone, and an outlined "Back to map" button in the header on wide.
Stills: cook/stills/r06/ | Side by side (r02 left, r06 right): cook/compare/r06/phone.jpg
Measured: W01 to W04 overflow none, small taps 0; tripmode 17/0, wear 9/0, view 31/0, features 36/0.
Scores: not measured (usage).
Feedback status: done, proof cook/stills/r06/W01-390.png
