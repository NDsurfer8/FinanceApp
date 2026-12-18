# Fix log, round 2: stage fix-balance (D19, D22; MR-25; validation-report class E)

Date: 2026-12-17. Nothing committed, nothing deployed, no npm packages, no reference model touched (model.ts / model2.ts not edited; no row in model-changes.md).

## What was built

### D22: the typed balance is authoritative; the correction is worked out when read

- **Save** (`correction.planCorrection`, used by Update balance and Setup through `useSaveBalance`): every balance now stores `balanceAnchor` (= the typed figure, README §11) and `balanceInside`: the bank effect, in major units, of the month's entries and occurrences inside it when it was saved (`balanceMoment.insideTotalOf`). The stored difference (`amount`, `type`) is still written for older phones.
- **Read** (`balanceMoment.withDerivedBalances`, called from `monthSummary.summarizeMonth`): for the month's kept balance, `correction = stored + balanceInside − inside now`. So adding, editing or deleting an entry inside the balance moves the correction by the opposite amount and B at the balance's moment stays the typed figure. Inside = README D22 point 1: money moment by the balance's day and made before it; made after it and answered "in" (or unanswered money in, D7); D19 items by their answer. Entries dated in a later month but made after the balance for a day before it (a late tick dated "today") are looked at too.
- **Earlier months** (still read through the balance's pin `carriedAt`):
  - B and L unchanged.
  - R as shown is read from what earlier months left now (`monthSummary.pinShiftOf`, `rolloverShown`): an earlier month's entry changed after the balance moves R, and the correction takes the opposite (D22 point 3).
  - A move into savings of an earlier month deleted after the pin goes back to earlier months' money (`carriedOf` + `jarHeldNow` with the split; `savings.carryOf` for later months). The bank does not move; S and R do (P3 checkM/checkH #6146).
- **Older corrections** (D22 point 5, D20): new migration step **M3i** (`migrations.ts`, order 35, runs on every open like M3). It writes `balanceInside` for each anchored balance that lacks it. The value comes from the entries that existed when the balance was given, moved so that B just after the balance equals its anchor. Only absent fields are written, so a second run writes nothing. `migrationsSync.migrationDue` also looks for a missing `balanceInside`.

### D19: pay and bills due on the balance's own day

- **Question** on Update balance (CatchUpScreen) and Setup. For each item due today there is one row ("Already in this balance?") with Yes / No, left unanswered until tapped. New component `src/components/SameDayChoice.tsx`, one new string `home.same_day_question`. Overdue items (before today) keep the old checkbox.
- The items asked about:
  - every repeating occurrence due today (pay, direct deposit, bills, autopay);
  - one-off income and spending entered ahead for today (`correction.aheadTodayOf`).
- **Persisted:** `correction.answersOf` gives `sameDayIn` (`tick-<template>-<day>`, `entry-<id>`), saved on the balance entry. A pay or bill by hand answered Yes also gets a tick marked `sameDayTick`, so Plan shows it settled.
- **Reading** (`balanceMoment.sameDayReading` on the month's occurrences, `sameDayEntryReading` on entries ahead, `recurring.isAutoPaid` reads `sameDayPaid`):

  | Item | Yes | No | Unanswered |
  |---|---|---|---|
  | Pay (direct deposit too) | received | still to come until ticked | "in question" (`inQuestion`) |
  | Bill by hand | paid | still due | still due |
  | Autopay | paid | paid at the end of the day | not taken until answered or ticked |

  - "In question" pay is counted inside the balance (its correction takes it back out). It is left out of Rcv (`monthResult.monthMoney`), `earned`, and a finished month's result (`savings.carryOf`). It stays in SaveM, and its saving share is held.
  - Income entered ahead and unanswered is read the same way as pay in question.
  - Spending entered ahead and answered No is not inside: the bank drops by it from the balance on.
- **Later ticks** (D19 point 5):
  - Yes: the tick is the same money. A tick or typed payment linked to the occurrence replaces the `sameDayTick` (`countedBalances` drops it, and `recurring.billLinkOf` leaves it out so D10 can link).
  - No: new money.
  - Unanswered: pay is cautiously inside, a bill is not, until the tick's own `inBalance` answer.
- Only balances with an anchor that were given at or after `rolloverFrom` read answers. A balance the released app saved keeps M3's readings: `sameDayBy: "v1"` answers leave the row as it was.
- The old D6 `notInBalance` path is kept only as an input. It becomes D19 answers for automatic items; the typed-figure adjustment hack is gone.

## Regression tests

**`tests/regressionsDecisions.test.mts`: 13 activated** (todo wrapper removed only). Each was seen failing with `REGRESSION_STRICT=1` first:
- the 7 D19 tests: E70 Y, U1, U2, later and partner ticks, persisted answer, E71, Setup;
- the 3 D22 tests: E74 delete/edit, E74 added later, E72 converted;
- P3 balanceB (#1052);
- P3 checkM/checkH (#6146);
- the four-zone test (D19, D22, D23, D24 parts all pass now).

**New `tests/regressionsBalance.test.mts`: 8 tests.** Each is hand-worked, and each was seen failing with its fix switched off in a copy of the repository:
- #8: a late pay tick made days after a balance;
- #79: a tick made next month for a pay due before a month-end balance;
- #5: deleting last month's spending after the balance moves R only;
- #13: income ahead answered No is new money when confirmed;
- income ahead answered Yes;
- income ahead unanswered;
- #93: pay answered Yes, then typed in Quick add, counts once;
- spending ahead answered No.

All 8 pass in Honolulu, Auckland, New York and UTC.

**`tests/money/found/fixed.json`: 11 files locked**:
- P10_B_d22Delete, P10_delta_d22Delete;
- P11_B_d19-billYes, -incomeAheadUnanswered, -incomeAheadYes, -payNo, -payUnanswered, -payYes;
- P3_balanceB_d19UnansweredAutopay;
- P3_checkH_deletedMoveBeforeBalance, P3_checkM_deletedMoveBeforeBalance.

**Older tests changed** (logged in `test-changes.md`):
- `tests/allowanceD13.test.mts`: the premise now gives Setup's D19 answer "No".
- `tests/migrations.test.mts`: 5 step lists now include M3i.

## Property runs (300 scenarios New York + 30 Auckland, seed 20261216, `MONEY_SCENARIOS=300`)

Failing scenarios of evaluated (failed checks of checks). Other stages edited `src/` during this round too, so the difference is not this stage's alone.

| Property | Before this stage | After |
|---|---|---|
| P1 | 0 of 330 (0 of 40,365) | 0 of 330 (0 of 40,365) |
| P2 | 153 of 330 (4,890 of 98,670) | 97 of 330 (3,105 of 98,670) |
| P3 | 85 of 330 (258 of 39,586) | 71 of 330 (234 of 39,588); balanceB 20 -> 0 |
| P4 | 0 of 219 (0 of 13,935) | 0 of 219 (0 of 13,935) |
| P5 | 24 of 330 (112 of 3,768) | 22 of 330 (103 of 3,768) |
| P6 | 0 of 329 (0 of 10,080) | 0 of 329 (0 of 10,080) |
| P7 | 5 of 330 (7 of 18,665) | 5 of 330 (7 of 18,665) |
| P8 | 36 of 330 (50 of 1,735) | 24 of 330 (32 of 1,733) |
| P9 | 2 of 66 (4 of 611) | 2 of 66 (4 of 611) |
| P10 | 115 of 234 (517 of 11,400) | 45 of 234 (114 of 11,400); d22Delete 14 -> 1 scenario |
| P11 | 31 of 114 (34 of 342) | **0 of 114 (0 of 342)** |

P10 after: 114 failed checks, 71 overstate and 43 understate (as the harness counts them). |diff| in minor units: max 771,099, median 13,132, p95 376,159.

## Remaining P10 / P11 failures, by root cause (none is this stage's to fix)

**Class F (P-2, proposed): month of a late tick.** The model puts a late tick in its due month, the app in the month it is dated.
- R/S/L split only; B is the same.
- #7, #21, #25, #79, #92, #105, and most of the R and Rcv rows in the run (#100, #112, #113, #138, #149, #152, #156, #169, #171, #179, #208, #255, #261, #266, #271, #272, #277, #289, #291, #298, not each shrunk).

**Class G (P-3 / P-7, proposed): typed or Apple Pay duplicates of a settled occurrence.**
- Typed duplicates are now linked when the occurrence was settled only by a D19 Yes (P11 is at 0).

**Card purchase for an earlier month entered after this month's balance** (fix-card's todo tests "X" in `regressionsCard.test.mts`): the pinned earlier months do not take it.
- #122, #232: B rises by the purchase.
- #137, a purchase dated before card tracking: B does not fall.

**MR-18 (partner duplicate ticks, D11):** #253.

**Not yet looked at:** #158 (Short), #280 (S on a delete, 4,444).

**Class D (P-1, proposed): the hidden real minute.**
- An entry made the same day after a balance: the model uses the event's real minute, the app has only the day.
- #76, #120 (an early pay tick), #187, #119 (a refund at 15:05 entered at 15:22, balance at 15:11).

**MR-08 (payRest, D10):** #11 (SaveNow −1,270 in the app against 0 in the model), #174, #196, #230 (Due).

## Known limits (risks)

- Spending entered ahead for a balance's day:
  - answered No: B drops from the balance's moment, not at the end of that day (the cautious side, understates by that amount for the rest of the day);
  - unanswered: it is read as inside, so it is not held in Due. A is higher than the model's by its amount (overstates) until it is answered. Rare: the item must be typed ahead for exactly the balance's day.
- An autopay left unanswered on a balance's day stays an unpaid bill. Earlier-month Due (`dueFromEarlier`) does not see that flag, so after its month ends it is not carried as Due.
- The graph's own occurrence rows (`readingOn`, fix-graph) do not carry the D19 flags. Days of a balance with unanswered items can differ there by the item.
- `balanceInside` is a new stored field (major units, like other amounts). It passes the existing `$other` database rule; README §11 does not list it yet.

## Also found and fixed during this stage (regression tests in `tests/regressionsBalance.test.mts`)

- #8: an entry's bank effect was read on the balance's day, not its own day, so a late tick dated after the balance looked "not yet arrived".
- #79: a tick dated the next month for a day before a month-end balance was not looked at.
- #268: a payment typed and linked (D10) to a late occurrence moved money on its typed day instead of the occurrence's day (`moneyDayOf` reads `paidFor`).
- #223: a deleted balance left its "already paid" tick counting (the answer's tick now counts only while a balance of its day holds the Yes).
- #29 (P3 balanceB): spending ahead answered No is read as dated at the next day's start, so B equals the typed figure at the balance's moment.
- #100 (P3 addThenDelete): the adapter remembered a Yes from a deleted balance (adapter fix only).

## Checks at the end

- `npx tsc --noEmit`: clean.
- `npm test`: 949 tests, 907 pass, 0 fail, 42 todo.
- `node scripts/verify-i18n-consistency.js`: clean.
- `tests/regressionsBalance.test.mts`: passes in Honolulu, Auckland, New York and UTC.
- The four-zone test in `regressionsDecisions` passes.
