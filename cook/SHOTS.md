# Shots: Tandem UI polish

Setup shared by all shots: seed sample trip, `seenIntro=true`, click person Alex, wait for content.

| Shot | Ref | Shows | Route | Viewport | State | Take from refs | Watch for |
|---|---|---|---|---|---|---|---|
| S01 | R01 | Plan, first useful screen | `/?now=2027-03-01T18:00:00Z#Plan` | 390x844, 1440x900 | light, plan mode | density, type scale, day grouping | wide wasted space, long prose |
| S02 | R02 | Plan dark | same | 390x844 | dark | contrast, card edge | washed sepia, low contrast muted |
| S03 | R03 | To do / Bookings | `/?now=2027-03-01T18:00:00Z#Lists/Bookings` | 390x844, 1440x900 | light | list grouping, one main action | small taps, text walls |
| S04 | R04 | Map | `/?now=2027-03-01T18:00:00Z#Map` | 390x844 | dark | map chrome, glass controls | controls in blur band, clutter |
| S05 | R05 | Money | `/?now=2027-03-01T18:00:00Z#Money` | 390x844 light+dark | spending | hierarchy of totals | empty noise, competing numbers |
| S06 | R06 | Checklist | `/?now=2027-03-01T18:00:00Z#Lists/Checklist` | 390x844 | light | check rhythm, section labels | faint ticks missing, uneven gaps |

Shoot helper: after load, `--click` may not cover role clicks; use a small cook shoot wrapper that dismisses person picker like e2e/looks.mjs.
