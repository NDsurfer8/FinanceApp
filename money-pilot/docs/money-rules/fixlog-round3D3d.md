# Round 3, Part D3d (2026-12-22): MR-91

## What changed
- **MR-91 (#1995, USD), fixed in `src/services/savings.ts` (`carryOf`, legacy branch).**
  - **Cause:** in a legacy month the released app counted an unpaid bill (and the unpaid rest of a part payment) as paid on its own day (§10.3). The models book it so: a balance given later in the month absorbs it, because M3 anchors that balance at its typed figure. The app instead took every such bill out of the month's total at the month's end, on top of a total that the month's newest balance had already pinned. That took it out of B and S a second time.
  - **The case:** #1995's Internet of Mar 17 (40.12) and two Insurance rests (19.57 and 10.04), all due before the Mar 27 and Mar 31 balances, came to 69.73.
  - **Fix:** occurrence rows due before the day of the month's newest balance, not autopaid by that balance's moment and not P-12 rests, stay out of the month-end take-out.
    - Bills due on or after that day still leave B; on that day, the M3 (b) reading decides, as before.
    - Autopaid bills were already in B before the balance and were never taken twice.
    - P-12 rests keep their own reading: the whole bill stays in the month's total, and the rest becomes rollover that its Due reserves.
- No model change. Both models already read it this way: a legacy unpaid bill is a movement dated on its own day.

## Hand check (#1995, seed 20261216)
- **Apr 1 2027:** the Mar 31 balance of 1,344.59, less the card payment of 154.71 made after it, is 1,189.88. Less what is due on that balance's day and is not inside it (M3 (b), unanswered): Rent 2,753.58 + Internet 40.12 = 2,793.70. So B = −1,603.82.
- **Before D3d** the app showed −1,673.55, which is 69.73 lower.
- **Mar 31 2028:** B −4,212.98 and S 1,254.67, in the app and both models. Before D3d the app showed B −4,282.71 and S 1,184.94.

## Tests
- **The MR-91 test is now active.** It is the "D3d (MR-91, #1995)" test in `tests/regressionsRound3D3c.test.mts`, formerly a todo.
  - It fails on the pre-D3d copy (`scratchpad/d3d/before`): B −167,355 against the expected −160,382.
  - It passes now.
- **Saved examples newly passing, locked with `MONEY_FOUND_LOCK=update`:** `P2_S_legacyUnpaidBeforeV1Balance-t2.json` (this class) and `P5_noShortfall_d19WrongAnswer.json`. `fixed.json` goes from 335 to 337 entries; none were removed.
- **No expected value changed** (test-changes.md D3d-1).

## Checks (final tree; the sample, replay and calculator runs are from the frozen copy `scratchpad/d3d/after`, identical to the tree in `src/` and `tests/`)

| Check | Before D3d (D3c final) | After D3d |
|---|---|---|
| tsc | clean | clean |
| npm test (tests / pass / fail / skipped / todo) | 1,232 / 1,196 / 0 / 0 / 36 | 1,232 / 1,200 / 0 / 0 / 32 |
| Strict regression files failing (all todos) | 6 | 5 |
| Strict saved examples still failing | 22 of 357 | 20 of 357 (none locked fails) |
| i18n | in sync | in sync |
| functions | 50/50 | 50/50 |
| Rules emulator | 28/28 | 28/28 (no rule change) |
| Calculators, 500 scenarios | 0 disagreements | 0 disagreements (6,992 check moments) |
| Replay, 282 opens, app view | 0 across opens, 0 within one | 0 / 0 (the raw stored view: 6, unchanged) |

**Sample** (seed 20261216, 2,000 New York + 200 Auckland; failing scenarios / failed checks):

| Property | Before D3d | After D3d |
|---|---|---|
| P1, P4, P6, P11 | 0 | 0 |
| P2 | 234 / 6,067 | 222 / 5,481 |
| P3 | 306 / 772 | 306 / 772 |
| P5 | 2 / 2 | 2 / 2 |
| P7 | 52 / 57 | 52 / 57 |
| P8 | 40 / 44 | 40 / 44 |
| P9 | 36 / 63 | 15 / 21 |
| P10 | 28 / 84 | 28 / 84 |

No property got worse.
