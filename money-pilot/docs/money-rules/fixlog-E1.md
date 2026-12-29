# Fix log: track E1 (P, H, cash(t), SaveNow)

Track E1 owns `src/services/monthSummary.ts` (cashInHand, and what spendableToday gets for P, H and cash(t)) and `src/hooks/useBudgetMonth.ts`. It also covers the D1 meaning of `isExpectedIncome`, `isLateIncome` and `dayHasCome` in `src/services/recurring.ts`.

This run picked up after an earlier run was cut off. That run's edits are in commit 88d80a7. Each one was reviewed and kept, finished or changed as listed below. Every regression test was run with `REGRESSION_STRICT=1` against the code before the fixes (e93047b, in a temporary worktree): all 9 failed there. Each was run again on the current tree.

## Per bug

| MR | Status | What changed (file:function) | Proof (activated?) | UI change | Existing-test changes |
|---|---|---|---|---|---|
| MR-03 | fixed | monthSummary.ts:cashInHand. Late pay, and pay due today but not ticked, is left out of `comingPay`. It never sets P and is not counted until ticked (D1). P is the next on-time repeating payday. The money in hand is shared again from the last payday up to P (`payPeriod` in spendableToday). DueBeforeP and Ahead are held. | regressions1 "MR-03: …": fails before, passes now. **Activated** (strict wrapper removed). | Today, widget and morning notice are lower while a pay is late. The "until" date is the next on-time payday, not "tomorrow". | incomeConfirm.test.mts: two "until" dates changed from day 21 to Jan 1 (logged) |
| MR-04 | fixed | monthSummary.ts:laterMonthsOf (new): the next 2 months, with occurrences already settled left out. cashInHand runs `cash(t)` up to H, across month end. Ahead is the deepest dip from P. monthFigures passes `later`; spendableToday, readingOn and daysAhead pass it on. useBudgetMonth.ts now builds `later` and passes it to spendableToday. Before this the app's main hook did not, so D2 was missing on the device. | regressions1 "MR-04: …": fails before, passes now. **Activated**. | Today is lower in a month's last pay period. Dec 31 no longer offers the whole leftover. | savingsPlan, rollover, regressions, incomeConfirm: expectations that "no next payday after the month's last pay" (`waiting === null`) and "everything by the last day" changed to D2 (logged) |
| MR-22 | fixed | monthSummary.ts:summarizeMonth. `savingBase` leaves out corrections (D9). | regressions3 "MR-22: …": fails before, passes now. **Activated**. | Left shows a typed balance in full when no income was entered. | corrections.test.mts "with no income entered, a balance…": 500 → 800 (logged) |
| MR-54 | fixed-partially | monthSummary.ts:keptBack now rounds to the currency's unit (roundMoney). The rest is in savingsPlan.ts (not owned): `cleanAmount` and `goalIn` round with a fixed 2-decimal `cents()`, so KWD 10.125 still becomes 10.13. | regressions6 "MR-54": fails before and still fails, only because of savingsPlan.ts. **Left todo.** | none | none |
| MR-56 | fixed | monthSummary.ts:cashInHand. Only repeating pay (`isPayOccurrence`: an occurrence, or a saved tick of one, not a refund, correction or take-out) sets P. Later-dated one-off income stays expected and is never payday. | regressions7 "MR-56: …": fails before, passes now. **Activated**. | The "until" date and Today in these cases. | none |
| MR-57 | fixed | monthSummary.ts:cashInHand. Ahead is the running total of pay − bills from P to H. Later pay counts net of its own saving share. SaveNow holds only the shares of income received, so a later paycheck's share is never held now. The old `aheadKept − ahead` term is gone. | regressions7 "MR-57: …": fails before, passes now. **Activated**. | "Until payday" can be higher. | none |
| MR-67 (D1/D2/D9 parts) | fixed | recurring.ts:enteredAhead / isExpectedIncome (from the earlier run, reviewed and kept). Income entered ahead of its date stays expected until ticked. monthSummary.ts: arrivalsEachDay and `arrivesLater` count it only once it is confirmed. cashInHand: it never sets P and funds no saving share until it arrives (D9). | regressions8 "MR-67: …": fails before, passes now. Already activated in the tree (by the recurring.ts owner). | Such income waits for a tick. | none |
| MR-68 | fixed | monthSummary.ts:cashInHand:shareOut. The divisor is income received plus repeating pay still expected. Expected one-off income is left out. | regressions8 "MR-68: …": fails before, passes now. **Activated**. | "Until payday" is slightly different. | none |
| MR-70 | fixed | monthSummary.ts:cashInHand. Bills already taken by autopay count as `paid`, not in DueBeforeP (`owing` leaves them out). | regressions8 "MR-70: …": fails before, passes now. **Activated**. | How Today lines only. | none |

## D9 (SaveNow) as built: cashInHand

- Each income gets a share: SaveM × income ÷ (received + repeating pay still expected). The shares are rounded cumulatively in minor units with BigInt, so they add up to SaveM exactly. They are ordered by money date, with pay first on the same day.
- Each share is capped:
  - never more than the income itself. Fixed in this run: SaveM can include one-off income that is still expected, so without this cap a share could be larger than its income;
  - for a repeating paycheck, never more than what its own pay period's bills leave (bills first).
- SaveNow = max(0, min(Σ shares received, SaveM + min(L, 0), max(0, inHand − DueBeforeP − Ahead))).
- `savingBehind` = the shares the caps could not hold.
- Later months' shares use each month's own goal and its own SaveM.

## Canonical numbers, all from one function

`cashInHand` returns:
- `payday` (P), `horizon` (H), `cash` (cash(t) from today to H − 1);
- `dueFirst` (DueBeforeP), `ahead`, `available` (A, signed), `short`;
- `runsOut` (first day cash(t) < 0, or `overdrawn`);
- `saving` (SaveNow), `savingAfter`, `savingBehind`.

`spendableToday().waiting` passes all of these on (`until`, `horizon`, `ahead`, `available`, `cash`, `savingBehind`, `runsOut`), and `monthFigures` returns `later`.

Also fixed in this run: a saved tick dated after the day being read now counts as repeating pay still to come. readingOn uses this when it rebuilds a day before payday. Without it, the payday carry-over took the wrong figure for the day before (regressions.test.mts "payday carry-over" ×3 failed).

## Known gaps (not done here)

- **D13 even-spread engine (§5.1):** today's amount = min over every deadline of (cash(t) − s × (t − today)). This is not built. spendableToday still spreads A evenly from the last payday to P − 1, then takes min(plan, that). A already includes every deadline up to H, so every bill stays funded. But the run's daily share does not check each deadline separately.
- **No repeating pay at all:** cashInHand returns null, as before, and Today uses the month plan. README §4.2 would set P = the 1st of next month. With no expected income, L ≈ A, so the figures agree except for the card and savings terms.
- **Card and protected savings in cash(t):** `max(C, 0)`, `max(S, 0)`, U and LB are not separate terms in cashInHand. Card spending reaches the cash figure through `paid`. Those belong to the card and savings tracks.

## Verification

- `npx tsc --noEmit`: clean.
- Strict regression run: MR-03, 04, 22, 56, 57, 67, 68 and 70 pass. MR-54 fails only on savingsPlan.ts.
- Every test file except the framework: 661 tests, 488 pass, 0 fail, 173 todo.
- Framework (`MONEY_SCENARIOS=300`): the same counts as before. `tests/money/toApp.ts` reads P, DueBeforeP and Ahead from `cashInHand(month.income, month.expenses, now, carried)` with no `later`, and sets H, cash and runOut to "n/a". So the framework cannot see D2 yet (see NEEDS).
