# Fix log: stage E2 (carry, rollover, savings, D3/D8/D9/D14/D18, §10 migration)

Files changed: `src/services/savings.ts`, `src/services/monthSummary.ts` (carry, behind, rollover, jar and D8 parts), `src/services/savingsPlan.ts`, `src/services/savingsPlanStore.ts`, `src/services/savingsPlanSync.ts`, `src/hooks/useCarryOver.ts`, `src/hooks/useSavingsJar.ts`, `src/hooks/useBudgetMonth.ts`, `src/screens/SavingsScreen.tsx`, and the 10 locale files (4 new keys). `src/hooks/useSavingsGoal.ts` needed no change.

Every regression test below was run with `REGRESSION_STRICT=1` before any change and failed (all 10). Each passes now. Each one is **activated**: only its todo wrapper was removed, and no expected value was changed.

## Per bug

| MR | Status | What changed (file:function) | Proof (activated) |
|---|---|---|---|
| MR-02 | fixed | savings.ts:`savedThisMonth` (new): SaveHeld from monthFigures. monthSummary.ts:cashInHand returns SaveHeld as `saving` (SaveNow, less any of it taken out) and SaveNow as `savingNow`. monthFigures returns `savingHeld` and `savingsTotal`. SavingsScreen passes SaveHeld to the jar, no longer `month.saving − used`. | regressions1 "MR-02" |
| MR-11 | fixed | monthSummary.ts:`carryParts` (new) and cashInHand. Cash from earlier months is R + LB + min(S, 0), so cash(t) = B − max(S, 0) − U + LB. Protected savings are never cash; the legacy bridge LB is the only exception (§10). | regressions2 "MR-11" |
| MR-12 | fixed | Same change. A take-out raises cash through `received` only, while S falls by the same amount. In the bridge, LB = min(legacy savings, max(S, 0)), so it is never counted twice. | regressions2 "MR-12" |
| MR-13 | fixed | savings.ts:carryOf. A balance given in month p pins the total carried into p (its `carriedAt`). Later months add their results from that figure, also after p has ended. A reset (`carryStart`) in or after p still wins. | regressions2 "MR-13" |
| MR-14 | fixed | savings.ts:carryOf (D14). A month whose only rows are automatic (direct deposit, autopay) counts once a balance has been given after its end. Until then a positive result is held as U (left out of the total, R and S) and a negative one counts in R. | regressions2 "MR-14" |
| MR-24 | fixed | monthSummary.ts:summarizeMonth + `dueFromEarlier` (new) (D8). Unpaid bills of ended months are carried into later months as owed rows (`carriedDue: true`, dated their own day). They count in totalExpenses, L, DueBeforeP and correction.overdueOf, but not in `spent`. savings.ts:carryOf leaves unpaid bills out of a finished month's result. `namingItsDue`: a tick saved in another month than its `scheduledFor` pays that occurrence, so "paid" on Update balance settles last month's bill, not this month's. | regressions3 "MR-24" |
| MR-26 | fixed | savings.ts:savingsJar. Total = max(S, 0) + SaveHeld. An overspent month is Behind (R, inside L) and never a jar line. | regressions3 "MR-26" |
| MR-34 | fixed on the Savings screen; PlanScreen still has the old reset (NEEDS) | savings.ts:`previewSavingsSet`, `savingsSetEntry` (new) (D18). Setting savings to an amount saves a take-out of the difference, or a move in, marked `savingsSet`. R pays or takes the difference through the month, Behind is kept and B does not change. useSavingsJar:`setTo`. SavingsScreen: "Set savings to an amount" replaces "Reset savings". | regressions4 "MR-34" |
| MR-39 | fixed | carryParts: min(S, 0) is in cash, and SaveHeld = max(0, SaveNow + min(S, 0)). monthSummary.ts:`cashWithoutPay` (new): with no repeating pay, today's amount is held to A (P = the 1st of next month, H = P), as README §5.4 requires. A month that ends with S below zero moves it into R (carryOf). useSavingsJar refuses a take-out above the savings total. | regressions5 "MR-39" |
| MR-51 | fixed | monthSummary.ts:jarHeld and savings.ts:savingsJar count moves dated before the start of tomorrow, not up to `now`. | regressions6 "MR-51" |

## What was built

- **D3 split** (savings.ts:carryOf). The figures it returns:
  - result(m) = income received − what was spent and paid. Pay that never came, income entered ahead and never confirmed, and unpaid bills are left out.
  - kept(m) = min(SaveM(m), max(result, 0)), where SaveM(m) uses the month's own goal and only income received.
  - R = total − saved. S = saved + all net moves.
  - Savings below zero at a month's end move into R.
  - `carryInto` still returns the total (R + kept savings, never U), so every existing caller and test keeps its number.
- **The split as an object**: `Carry` in monthSummary.ts holds `{ total, saved, movedBefore, unconfirmed, bridge }`. Every money function now takes `Carried = number | Carry`:
  - A Carry gives D3.
  - A bare number keeps the rule before D3, exactly as before.
  - `monthFigures` given a bare number splits it from the history when the history gives that same total (`carryFromHistory`).
  - The hook `useCarryInto` now returns the Carry (typed as a number for its existing callers; `valueOf()` is the total), so Today, the widget, Quick add, Afford and SavingsGoal get the split with no change to their files. `useCarry` is the typed version.
- **monthFigures exposes** `carry`, `rollover` (R), `savings` (S), `unconfirmed` (U), `bridge` (LB), `savingHeld` (SaveHeld) and `savingsTotal`. useBudgetMonth exposes `rollover`, `savingsNow`, `unconfirmed` and `bridge`.
- **§10 migration**:
  - savingsPlan.ts:
    - `BudgetPlan.rolloverFrom` is optional, so a plan without it reads exactly as before.
    - `setRolloverFrom` / `rolloverFrom` / `firstRolloverMonth` / `rolloverFromOf` follow the incomeFrom pattern.
    - null means D3 from the start (pure functions, tests). Infinity means legacy for every month (an existing budget whose moment is not known yet).
  - savingsPlanStore.ts:settle sets `rolloverFrom = SERVER_NOW` once, in a commit of its own, and swallows a refusal. A database whose rules do not know the field yet still takes every other change; the figures then stay on the legacy rule.
  - savingsPlanSync.ts encodes it as `serverTimestamp()` and sets the module setting on every load, read, save and watch, so reminders get it too. The sample budget gets D3 from its first month.
  - Legacy months (before rolloverFrom's month) keep the old rule exactly: v = income − never-came − expenses, untracked months skipped, unpaid bills counted. A positive total is savings, a negative one is Behind.
  - LB = the legacy savings, in the update month only, until the first pay received after rolloverFrom.
  - Probe (scratch, not committed): an existing budget shows the same L, A and Today on the day of the update as before (1,490 / 990 / 231.94). LB ends with the first pay after the update. The next month end splits by D3.
- **D8**: see MR-24. It applies only to D3 months (legacy months counted unpaid bills as spent). It covers at most 12 months back, only months something was entered in, and only bills from the budget's first day of use and the item's setting up. Bills on autopay are left out. laterMonthsOf leaves these rows out (no double count past month end). summarizeMonth takes `{ now }` so a month ahead does not carry this month's bills; useBudgetMonth and monthFigures pass it.
- **D14**: see MR-14.
- **D18**: see MR-34. If the amount typed is below this month's SaveHeld, S goes below zero and SaveHeld falls to it (the total becomes exactly the amount).
- **D9 Savings screen**: see "UI changes".

## UI changes, and why

- **Savings screen** (all required by D9/D18):
  - The jar total is max(S, 0) + SaveHeld. Before payday this month's saving is $0 (MR-02).
  - Under the monthly-saving row, a line reads "This month: X of Goal" (X = SaveHeld, D9).
  - Take out, and editing a take-out, are limited to the total, as before through `max`; the hook now also refuses beyond it.
  - "Reset savings" is replaced by "Set savings to an amount": a quiet link that opens one inline amount field (the same field helpers as the Add/Take out sheet) with Save and Cancel.
  - Save shows an Alert, "Savings: $X → $Y / Left to spend this month: $A → $B", and nothing changes until it is confirmed (D18).
  - History rows of such entries read "Savings set".
  - No new screen.
- **Today and Plan (useBudgetMonth)**:
  - Left to spend now includes positive rollover R (D3). Before, only a negative carry (Behind) was in it.
  - Savings are no longer cash before payday, except in the update month's bridge (MR-11).
  - A bill of an ended month that is still unpaid shows in the bills list as overdue and is asked about on Update balance (D8).
- **New strings** (all 10 locales): `savings.set_title`, `savings.set_desc`, `savings.set_confirm`, `savings.this_month_of`. `node scripts/verify-i18n-consistency.js`: in sync. The non-English strings are unreviewed.

## Existing-test changes

All are logged in test-changes.md (stage E2). Six expectation changes come from D8, D9/MR-26 and §10:
- rollover ×2;
- regressions ×3;
- savingsPlan ×1;
- savingsSync ×1 (the incomeFrom clock check).

**MR-28 (regressions4, track K's test) was put back to todo, with the reason in the test.**
- Its last line expects L = 3,000, reading November's 800 as savings (the rule before D3).
- Under D3, with no monthly saving, that 800 is rollover: L = 3,800, and check M holds (4,000 = 3,800 + C 200).
- MR-14, MR-24 and MR-26 need D3 for the same kind of month.
- No expected value was changed.

## Verification

- `npx tsc --noEmit`: clean (exit 0).
- `npm test`: 674 tests, 551 pass, 0 fail, 123 todo.
- functions tests: 46 pass.
- Strict: the 10 tests above pass.
- Framework (`MONEY_SCENARIOS=300`): P1 and P6 pass. P2/P3/P4/P5/P7/P8 stay known-todo (320/327/14/35/193/247 failing scenarios).
  - The adapter still reads R as `behindOf`, S as the jar, and U/LB as 0/NaN. It also stores no rolloverFrom and no D18 entry (see NEEDS). The scenario totals cannot reflect the split until it reads `monthFigures().rollover/savings/unconfirmed/bridge`.
  - Of the saved fixtures, these now pass: P2_U, P2_Ahead, P2_Short and P2_DueBeforeP autoOnlyMonth; P2_L_afterMonthEnd; P2_LB_legacy; P2_B_unpaidOldBill; P3_checkM afterMonthEnd and autoOnlyMonth; P2_SaveNow_takeout.
  - These still fail: P2_R/S rollover, P2_B/R/S setSavings and P2_Due_unpaidOldBill (adapter), and P3_checkM_legacy.

## NEEDS FROM OTHER TRACKS

1. **Database rules (release blocker, not deployed).** `firebase-database-rules.json` budgetPlan needs `"rolloverFrom": { ".validate": "newData.isNumber() && (data.exists() ? newData.val() === data.val() : newData.val() === now)" }`, the same as incomeFrom, plus an emulator test in tests/rules. Until it is deployed, the write is refused (harmlessly) and every budget stays on the legacy rule.
2. **Track C (correction.ts, useSaveBalance.ts, CatchUpScreen.tsx).**
   - Pass the split: `useCarry(now)` / `carryOf(…, plan, carryStart, …)` instead of `carryInto`. Today Update balance still reads the bare number by the rule before D3: savings count as cash, and positive R is not in L. Type `carried` as `Carried`.
   - Add `carry.unconfirmed` (U) to the app's balance figure.
   - `paymentsFor` should write `paidFor` (the D10 occurrence key). monthSummary now reads `scheduledFor` in another month as naming it, which covers D8 meanwhile.
3. **PlanScreen.tsx.** "Reset savings" still calls `setCarryStart` (MR-34 there). Route it to the Savings screen's "Set savings to an amount", or drop it.
4. **explainToday.ts (How Today, first-number slide).**
   - `month.behind` can now be positive (rollover): label it `how.carried` ("From earlier months") when it is above 0, and `how.behind` when below.
   - The "in bank" path should take off max(S, 0) − LB and U (not only the jar's moves, `held`). Today the difference falls into the "Spent" line.
5. **budgetReminders.ts, useCheckInSchedule.ts, monthDays.ts.** They call `carryInto` (a bare number). monthFigures splits it from the history when the totals agree. readingOn and behindOf in monthDays use the rule before D3: pass `carryOf(…)`.
6. **DataContext.tsx.** Optionally, set `setRolloverFrom(rolloverFromOf(budgetPlan))` as incomeFrom is set, and key `repeatingForFigures` on it. It is set today by useCarryOverSetting and savingsPlanSync.
7. **Framework (tests/money/toApp.ts).** Read R, S, U, LB and SaveHeld from `monthFigures()`. Store `rolloverFrom` via `setRolloverFrom` (a moment, or Infinity for legacy). Save D18 with `savingsSetEntry`.
8. **useBillPayment / Plan ticks.** A tick of an ended month's bill should be dated today with `scheduledFor` (and `paidFor`), as paymentsFor does, so D7's cautious default applies after a balance.
9. **TodayScreen.** The "tell me your balance" hint (`!waiting.carried`) now also shows when the only money from earlier months is protected savings. Consider `waiting.carried || savings > 0`.
10. **Export / Year / Spent lists.** Rows with `carriedDue: true` are earlier months' bills still owed. `spent` leaves them out. A list of the month's entries (ExpensesScreen, exportData.entriesToExport) should show them apart or leave them out, so they are not counted twice across months.

## Risks

- `useCarryInto` returns an object typed as a number. Arithmetic on it gives the total (`valueOf`), but `typeof` is "object" and `Number.isFinite(x)` is false. Every current caller only passes it on.
- `monthSummary` ↔ `savings` import each other: only inside functions (like creditCard). Keep it that way.
- D8 makes forgotten ticks visible: in a D3 month, a manual bill never ticked stays owed (at most 12 months back).
- The legacy/D3 rule is a module setting. It is set from the plan wherever it is loaded, and Infinity (legacy) until then, so nothing changes before it is known.
