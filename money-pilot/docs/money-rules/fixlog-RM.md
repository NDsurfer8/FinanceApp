# Fix log — Track RM (recurring matching, occurrences, Quick add, Apple Pay import)

Run cut short at the user's request ("make sure the agents all finish now"). This run reviewed and verified the earlier partial edits to `src/services/recurring.ts` (commit 88d80a7). It activated the regression tests that those edits now pass, updated two older tests under approved decisions, and recorded what is still open. No production code was changed in this run.

Verification: `npx tsc --noEmit` passes. Each activated test fails with `recurring.ts` from e93047b and passes with the current one, in strict mode. `npm test`: 664 tests, 19 failures before this run's two test updates. After those updates, 17 of the 19 are left, and every one of them also fails with the old `recurring.ts` (checked by swapping that file back in), so they come from other tracks' concurrent edits (monthSummary / correction / savings).

| MR | Status | What changed (file:function) | Proof |
|---|---|---|---|
| MR-07 | not fixed (matching side done) | recurring.ts:findBillMatches/findBillMatch (the month before is a window for an unpaid bill; the oldest is first; `paidFor` names the occurrence), slotKeyOf/occurrencesForMonth (a payment counts for the occurrence it names) | regressions1 MR-07 still todo. Fails: `summarizeMonth` (monthSummary.ts, another track) passes only the month's own entries to `occurrencesForMonth`, so the Jan 3 payment never reaches December. |
| MR-08 | fixed | recurring.ts:findBillMatches (same name, different amount → `ask`, never linked silently; partial payment leaves the rest due unless `amountVaries`) | regressions1 MR-08 activated (strict wrapper removed); fails on e93047b, passes now |
| MR-18 | not fixed (helpers only) | recurring.ts:oneTickPerOccurrence (partners' ticks of one occurrence count once; one person's ticks add up), tickIdOf (`tick-<template>-<day>`) | regressions2 MR-18 still todo. Needs the totals in monthSummary to apply `oneTickPerOccurrence`, and useBillPayment to save ticks under `tickIdOf` (not done this run). |
| MR-30 | not fixed (matching side done) | recurring.ts:findEarlyBillMatch (keeps the entry's real date and names the next month's occurrence in `paidFor`) | regressions4 MR-30 still todo. Same blocker as MR-07 (monthSummary must count `paidFor` payments in the occurrence's month). |
| MR-31 | fixed | recurring.ts:findBillMatches (unnamed entry: exact amount only, always `ask`, every fitting item offered) | regressions4 MR-31 activated |
| MR-47 | fixed | recurring.ts:semiDaysIn (always two dates; if both land on one day, the earlier moves to the day before) | regressions6 MR-47 activated; old test semiMonthly updated (test-changes.md) |
| MR-50 | fixed | recurring.ts:awaitsFrom (an item added in the changeover month counts as new) | regressions6 MR-50 activated |
| MR-53 | fixed | recurring.ts:editedFrom, findEntryForBill, findBillMatches (minor-unit comparisons via unitsOf = roundMoney × 10^moneyDigits) | regressions6 MR-53 activated |
| MR-67 | fixed-partially | recurring.ts:enteredAhead, isExpectedIncome (one-off income entered ahead stays expected until ticked, `paidByCheck: true`, also after its date) | regressions8 MR-67 activated. Missing: no screen yet lets a person tick a one-off income entered ahead, and the add screens do not yet save `awaitsConfirming: true`. Such income is held back (the cautious side) and cannot yet be confirmed. |
| MR-55 (AI) | not fixed | — | regressions7 "AI Quick add keeps a 3-decimal amount" still todo. The rounding is in functions/index.js:parseEntry (line ~429, `Math.round(item.amount * 100) / 100`), which is not a Track RM file. |

D10 linking from the screens is not wired: AddTransactionScreen, QuickAddScreen and useBillPayment do not yet use the `ask` result to show "Is this <bill> for <month>?". They also do not yet save `paidFor` or `tickIdOf`. The matching engine supports all of this.

Apple Pay import twice: functions/applePay.js already drops a repeat within a day using `dedupeKey(uid, amount, merchant, cardId)`. This run did not test or change it.

UI changes: none. Translations: none.

Existing-test changes (logged in test-changes.md):
- tests/semiMonthly.test.mts "a day past the end of a short month…": [28] → [27, 28] (README 2.2, MR-47).
- tests/regressions.test.mts "a gift typed in before its day…": the gift is ticked on its day; expected 141.67 unchanged; the test name now ends "once ticked" (README 2.3, D1, MR-67).

The 88d80a7 edits to corrections.test.mts (D6) and creditCard.test.mts (MR-32) belong to the correction/credit-card tracks, so this track neither justifies nor reverts them.
