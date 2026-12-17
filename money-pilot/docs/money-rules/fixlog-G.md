# Fix log: stage G (the month's read side, savings plan rounding, AI rounding, D2 call sites)

Files owned: `src/services/monthSummary.ts`, `src/services/savingsPlan.ts`, `src/services/savingsPlanStore.ts` (no change needed), `functions/index.js` (parseEntry rounding only), and the call sites that pass D2's `later` months: `src/screens/TodayScreen.tsx`, `src/components/FirstNumber.tsx`, `src/hooks/useTodayWidget.ts`, `src/screens/QuickAddScreen.tsx`, `src/services/correction.ts`.

Each regression test below was run with `REGRESSION_STRICT=1` before its fix and failed. MR-07, 10, 18, 25, 29, 30 and 38 were run on the tree as it stood before this stage. MR-54 and MR-55 (AI) were run with `savingsPlan.ts` and `functions/index.js` swapped back to their HEAD versions. Each test passes now. Each one is **activated**: only its todo wrapper was removed, and no expected value was changed.

## Per bug

| MR | Status | What changed (file:function) | Proof (activated) | UI change |
|---|---|---|---|---|
| MR-07 | fixed | monthSummary.ts:summarizeMonth. `occurrencesForMonth` now gets the entries of the month and of the months on either side. A payment that names its occurrence (`paidFor` / `occurrenceKey`) settles that occurrence, even in another month. Each entry still counts on its own day, in its own month. | regressions1 "MR-07: …" (activated) | none |
| MR-10 | fixed (Today part; C already fixed Update balance) | monthSummary.ts:spendableToday. When the month is over (or has nothing left), it no longer returns null if pay is still to come and cash runs out before it by more than the month is over (`cash.short > shortfallOf(left, saving).amount`). It returns the until-payday reading with today's amount 0, so `waiting.short` = −A. Otherwise it still returns null ("over by" / "into your savings by"). cashInHand is worked out once, before that check. | regressions2 "MR-10: …" (activated; the whole test now passes) | Today, the widget and the first-number slide show "short X until P" instead of a smaller "over by Y" when the cash gap before payday is deeper. Existing strings only. |
| MR-18 | fixed (read side) | monthSummary.ts:summarizeMonth applies `oneTickPerOccurrence(…, recurringTransactions)` before any total (D11). | regressions2 "MR-18: …" (activated) | none |
| MR-25 | fixed | monthSummary.ts:summarizeMonth reads the entries through `countedBalances` (balanceMoment.ts, D7). A balance absorbs the earlier-dated entries it was told it holds. | regressions3 "MR-25: …" (activated) | none |
| MR-29 | fixed | monthSummary.ts:summarizeMonth adds `olderCardEntries(transactions, recurringTransactions, year, month)` from creditCard.ts to the month's expenses. `spent` leaves out `isOlderCardBalance` lines. B (balanceByEntries), L, A and the result all see the older balance. Spent's `spent` does not. | regressions4 "MR-29: …" (activated) | Left to spend and Today drop by the excess when a card payment or a "set" is above what the app knew was owed (D15). The question itself is on CardScreen (track K). |
| MR-30 | fixed (read side) | Same change as MR-07: a payment dated Dec 28 that names January's occurrence settles it, and it keeps its real date (B is −900 on Dec 28). The income part (no early pay 17 days ahead) was already fixed in recurring.ts by track RM. | regressions4 "MR-30: …" (activated) | none |
| MR-38 | fixed | `countedBalances` in summarizeMonth keeps only the newest balance of each month (D11). | regressions5 "MR-38: …" (activated) | none |
| MR-54 | fixed | savingsPlan.ts:cleanAmount and goalIn round with `roundMoney` (the currency's own unit, half away from zero). cleanPlan keeps stored amounts to 3 decimals (`storedAmount`), so a plan read before the currency is known loses nothing. goalFor rounds to the active currency when the amount is used. | regressions6 "MR-54: …" (activated) | none |
| MR-55 (AI part) | fixed | functions/index.js:parseEntry. Amounts are rounded to the request currency's decimals (`minorDigitsOf`, the same table as src/utils/money.ts) half away from zero, instead of `Math.round(a*100)/100`. | regressions7 "MR-55: AI Quick add keeps a 3-decimal amount" (activated). The export test "MR-55: export money cells …" stays todo: it belongs to stage S (xlsx.ts). | none |

## D2 `later` at every call site E1 listed

- TodayScreen: `daysAhead(…, pretend, b.later)`. The widget input `widgetMonth.later` is `b.later` while this month is shown, otherwise `laterMonthsOf(transactions, recurringTransactions, goalIn, thisMonthDate)`.
- FirstNumber: `daysAhead(…, 31, undefined, b.later)`.
- useTodayWidget: the month input has an optional `later`, passed to `spendableToday`.
- QuickAddScreen (the "left today" toast): `spendableToday(…, carriedNow, laterMonthsOf(getTransactions(), recurringTransactions, goalIn, now))`.
- correction.ts:figures builds `later` (laterMonthsOf with the goal plan) and calls `cashInHand(…, { saving, left, later })`. leftToSpend passes `fig.later` to `spendableToday`. Update balance now reads exactly the P, A and SaveNow that Today reads, across month end.

## Raw-entry sums: what reads through countedBalances / oneTickPerOccurrence now

Everything that calls `summarizeMonth` now gets D7, D11, `paidFor` across months and the older card lines: monthFigures, useMonthData, useBudgetMonth, correction.ts (figures, overdueOf, dueTodayOf), savings.carryInto, monthDays.dayReader, exportData.entriesToExport, checkIn, YearScreen, SetupScreen, SavingsGoalScreen, explainToday (it is given summarizeMonth's lists).

These still read raw entries, correctly: `usedBefore` (whether any entry is older), `jarHeld`/`jarHeldBefore` (savings moves; D7 and D11 do not apply to them), `cardOwed` (card entries; track K), and correction.ts `correctionsThisMonth` (a new balance replaces every correction of the month, which is right).

## Existing-test changes (logged in test-changes.md)

- tests/cardPayoff.test.mts: three tests. `toSpend` changed from 800 → 500, 800 → 500 and 700 → 500 (D15: the older card balance comes off at once). Two were renamed.
- tests/creditCard.test.mts "card entries never change …" was renamed. Its expectations now say a set above what was known is 400 of older card balance (totalExpenses +400, left −400, today −400, spent unchanged).
- tests/regressions.test.mts "correcting what is owed …": totalExpenses + 800.
- tests/corrections.test.mts "late in the month, after the pay has come …": `plan.until` changed from null to Jan 15 2027 (D2, now that Update balance passes `later`).

## UI changes and translations

No new strings and no new screens. Today, the widget and the first-number slide now show the existing "short X until P" in the MR-10 case. `node scripts/verify-i18n-consistency.js`: all 10 locales in sync.

## Framework (MONEY_SCENARIOS=300), before and after this stage

Compared with a copy of the tree without this stage's monthSummary and correction changes.

- P2 (scenarios with a failure): 327 → 322. A is closer (321 → 301), as are B, SaveNow and Short.
- P5: 48 → 39.
- P8: 312 → 249.
- P4: 2, P7: 184, P1 and P6: 0. All unchanged.
- P3: 316 → 329, because of three framework-side causes, not app regressions:
  1. **`cardPayL` and `cardPayToday` (new, about 260).** The P3 probe pays `x` to the card when nothing is owed (C = 0) and expects L and today to be unchanged. That is the pre-D15 rule. Under D15 and MR-29 the excess is an older card balance and lowers L.
  2. **`todayLeft` (79 → 131).**
     - Today now shows the deeper "short" when the month is over (MR-10), where it used to show "month". The framework compares that against `min(L, A)`, where its A is the result of **retyping the app's own B** on Update balance. That retype already moves B in the base tree (D6 reads today's autopay as not yet out), for example −1,869.262 → −3,553.603 in scenario 37 in both trees. Given the same entries, Today and Update balance agree exactly.
     - The check's L also includes the saving, while "over by" leaves it out (README 4.1).
  3. **`checkH` and `checkM` (+17 and +7).** These come from the older card lines and D2 entering A, while the framework's own C, B and H terms come from `cashInHand(month.income, month.expenses, now, carried)` with no `later` (see NEEDS).

## NEEDS FROM OTHER TRACKS

- **Stage S / E3 (screens and export).** Older card lines (`olderCardBalance: true`, description "Older card balance paid" / "Older card balance", category "Credit Card") are now in `summarizeMonth().expenses`. D15 says they are not spending in Spent, Year or export. Leave them out of, or show apart from, spending in:
  - ExpensesScreen's list and `totalExpenses` (line ~64);
  - explainToday's "how.spent" month line (line ~126). Give it its own line; its money is already in the total;
  - exportData.entriesToExport rows and buildExport's spending totals. They should be a transfer-like line, not spending.

  YearScreen reads `spent`, which already leaves them out.
- **Stage S:** the MR-55 export part (xlsx.ts cell format from `moneyDigits()`). Its test is still todo.
- **Reminders (budgetStatus.ts, MR-05).** `monthFigures().today` is now non-null while the month is over if the cash gap is deeper. `budgetMessage` checks `status.shortfall` first, so it still says "over by". It should say "short X until P" from `today.waiting.short` (and `untilPayday.amount` is `inHand`, which is 0 there, never a short).
- **monthDays.ts (MR-21, MR-60):** `dayReader` calls `readingOn` without `later`. For the current month, pass `laterMonthsOf(…)` so past days of this month are read as Today read them.
- **Framework (tests/money):**
  - toApp.ts `appNumbersAt` reads P, DueBeforeP and Ahead from `cashInHand` with no saving, left or later. It also calls planCorrection with a numeric goal, so later months use this month's goal. Reading `figures.today.waiting` would match the app.
  - The P3 `cardPay*` probe should pay at most C when C > 0, or expect L − excess (D15).
  - The `todayLeft` check should compare a shortfall with the shortfall shown (`shortfallOf` leaves out the saving), and should read A without retyping B.
- **Screens that save entries (from fixlogs C and RM, not done here):**
  - the D7 question via `balanceQuestionOf`;
  - D10 `paidFor` on AddTransaction, QuickAdd and useBillPayment, and `tickIdOf` for ticks (MR-18's write side, so partners write one record);
  - `awaitsConfirming` for one-off income entered ahead.

  The read side now honours all of these.

## Risks

- `summarizeMonth` now imports `olderCardEntries` from creditCard.ts, and creditCard.ts imports from monthSummary.ts (a circular import). Both use the other only inside functions, so it loads under Node ESM and Metro's CommonJS. Keep it that way: no top-level use of the other module's exports.
- `occurrencesForMonth` now sees entries from the months on either side. An older entry that names an occurrence in another month by `occurrenceKey` now settles that occurrence. Before, it settled nothing anywhere.
- A month with older card lines lowers L and Today by design (D15). Users who paid off pre-tracking card debt will see Left to spend drop by that amount on the payment day, unless they answer "credit" on CardScreen.
- Cost: summarizeMonth with about 4,800 entries takes about 0.6 ms a call (it was O(n) already). The olderCardEntries cache is keyed on the array, so afford's binary search (new arrays) recomputes the card run each time. That is still fast at these sizes.
