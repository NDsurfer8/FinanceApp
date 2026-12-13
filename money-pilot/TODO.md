# To do

## Next
- **Draw the Today chart with react-native-svg.** One smooth path for the
  line and one shape for the shading, instead of ~450 small views. Smoother
  dragging and springs on older phones, real gradients (line colour blend,
  shading that fades into the background, top/bottom fades). Needs the
  package and a new build (do it with the widget build).
  - Until then, if the chart stutters: make each line piece depend only on
    its neighbouring days (`lineAt` in `src/components/DayPath.tsx`).

## Before release (1.1.0)
- New build + TestFlight, then check on a phone:
  - Today chart: sideways scrolling, paydays, the height re-fitting after a
    swipe, dragging a bubble to try a spend, the line colours and glow.
  - Lock Screen widgets (ring, rectangle, line above the clock) and the
    Home Screen widget's look.
  - See-through bubbles, dock pills and + button; the outlined panels on
    Spent and Plan.
  - Android: dragging a bubble with a quick flick (the page or chart may
    scroll instead).
- `firebase deploy --only database`.
- App Store Connect: notes, screenshots, privacy labels (OpenAI), export
  compliance; RevenueCat restore/terms.
- Translations added this session are unreviewed (e.g. `widget.inline`).

## Fun ideas (not started)
- Little coin bursts at happy moments (under budget after logging, payday).
- Playful one-liner under the big number (needs text in 10 languages).
- Emoji on special chart bubbles (payday, today under, a day over).
- Bouncier feel: number pop, + wiggle, squishier bubbles.
- Dragging a chart bubble up: a gentle pull-back that springs back.

## Known money edge cases (rare)
- Weekly pay with money carried from earlier months: the month plan can
  take over mid-month and lower later days.
- A one-off income entered for a future day is treated like a payday.
- An expense entered ahead shows "over" on its day (the month total is right).
- A late paycheck logged next month can be matched to the wrong payday.
- Paying a bill from the next pay period early takes it all off today.
- The widget doesn't assume future pay arrives, so after a payday it shows
  less than the chart until the pay is ticked (by design).
