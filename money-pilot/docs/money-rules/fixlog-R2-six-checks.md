# Fix log, round 2: stage six-checks (2026-12-18)

Task: a dedicated, counted verification suite for the six items the user named on 2026-12-18, run on the final code, with exact pass and failure counts per check; every failure found shrunk, hand-computed, turned into a permanent regression test and fixed.

Rules kept: no reference model touched (`model.ts`, `model2.ts` unchanged; model-changes.md has no row from this stage); no expected value of an existing test changed (test-changes.md has no row from this stage); every new regression test was seen failing on the code of the start of the stage; no new strings, screens or packages; `package.json` untouched; nothing committed, staged, stashed or deployed; only processes started by this stage were stopped.


## 1. The suite

- `tests/money/finalChecks.ts`: per generated scenario, the checks C-1 to C-5 (sub-checks and the README rule each comes from in `SUBCHECKS`), plus P9, P10 and P11 of `properties.ts` (C-2, C-5, C-4); C-6 is an inventory of the repository (`inventory()`). A runner (`run`) spreads slices of scenarios over child processes, one time zone each, resumable, and then re-works every 20th scenario in fresh processes (C-1 fresh process) and every 10th again at the end of its slice (C-1 same process).
- `tests/finalChecks.test.mts`: hand-worked cases for each check (C-1 to C-5, four zones; C-5 is README E74 on the app), the suite on 6 generated budgets, and C-6.
- `tests/money/toApp.ts`: `appPastDays` (the calendar's figures, monthDays.dayReader, read only).
- `tests/money/properties.ts`: P7 sub-check `frozen` (README §5.5, past days frozen across a later balance of the month; at most two balances per scenario). It was missing: no property looked at past days.

## 2. Failures found, and fixes

Found while building and running the suite (seed 20261216 and 762764649, four zones). Each was shrunk in the code of the start of the stage, hand-computed, saved as a found file (locked in `fixed.json`, 298 → 304 with SC-6) and written as a named test in `tests/regressionsSixChecks.test.mts` (four zones), seen failing on the start code (5 of 5) and passing now.

| # | Check | Root cause | Fix (file: function) | README | Direction before | Smallest example |
|---|---|---|---|---|---|---|
| SC-1 (MR-78) | C-3 past days | A second balance in a month re-read the calendar's earlier days from its own steps with its own pins (`carriedAt`): an entry answered "already in" the earlier balance, or an earlier month's entry added after it, counted twice there | `monthDays.ts` `dayReader`: a day is read without the balances given on later days (the earlier balances are kept, so the day reads what it showed) | §5.5 (past days are frozen), D22 point 4 | under (the calendar's past days) | #1 (4 events, JPY): Mar 17 31,232 → 30,607 after the Mar 19 balance; `P7_frozen_sc1-pastDaysLaterBalance.json` |
| SC-2 (MR-79) | C-4 flip | An autopay answered "No" at a balance on a month's last day is paid at the end of that day (`sameDayPaid` = next day's start) but the month's result was read a moment before: neither paid nor owed | `savings.ts` `carryOf`: autopays read at the month's end (as held spending, `isHeldDue(tx, monthEnd)`) | D19 point 2 | over (B, L, A by the bill from the next month) | #0 (1 event, EUR): Mar 1 B 226,322 → 222,261; `P2_B_d19-autopayNoMonthEnd.json` |
| SC-3 (MR-80) | C-5 delete | A card purchase dated before card tracking (Dec 1, 2026: a bank purchase) was left out of a balance's inside total as a card entry, so deleting or editing it after the balance moved B | `balanceMoment.ts` `onTrackedCard` (new), used by `rowEffectAt`, `bankChangeOf`, `cardResultOf`; `CARD_TRACKING_START` now defined there (creditCard.ts re-exports it) | §3 rulings (card purchases before tracking), D22 | over (B by the purchase) | #4 (3 events, JPY): B 319,922 → 318,215; `P10_B_d22-pretrackingCardDeleted.json`. Reachable for existing customers (a migrated November balance, a November "Credit" purchase deleted in December) |
| SC-4 (MR-81) | C-5 delete | A bill's payment typed ahead for a balance's day and not answered is read as paid at the next day's start, but `insideOf` counted it inside that day's balance (its money day was the occurrence's): deleting it moved B | `balanceMoment.ts` `insideOf`: an entry read as dated the next day's start is inside a balance of that next day or later, not its own day's | D19 point 4, D22 | under (B by the payment) | #75007 UTC (3 events, KWD): B 978,371 → 994,506; `P10_B_d22-aheadBillPaymentDeleted.json` |
| SC-5 (MR-82) | C-5 add | A refund to the card dated before a card "set" of the month before a balance and entered after it is inside the set (the card does not move), but its result came on top of the balance's pin as bank money | `creditCard.ts` `cardPastShiftOf` (every earlier-month card entry, those entered after the balance too); `balanceMoment.ts` `notHeldSince` (leaves card entries to it when the balance has `cardPastAt`) | §3 rulings (sets), D21, D22 | over (B, L by the refund) | #50103 Honolulu (3 events, KWD): B +5,483 → 0; `P10_delta_d22-cardRefundBeforeSetAdded.json` |

| SC-6 (MR-83) | C-2 interrupted | Migration step M3 worked each legacy balance's anchor out from the data as it was before the step; a run cut off part-way (each entry is its own database write) and finished by the next one read the records and anchors the first part had written and stored other anchors (B, S or R at the update moved by a missed paycheck; 4 of 1,174 legacy budgets of the first full run) | `migrations.ts` `beforeM3` (new): M3 reads every anchor from the data with its own records read away, so a finished cut-off run stores exactly what one whole run stores. A whole run is unchanged (P9 on 292 legacy budgets of seed 762764649 #0–1,499: the same failures, the same `history` figures) | §10.2 M3, §10.5, §10.6 | both (#75426: B 660,179 → 895,579 minor units after a cut) | #194 (3 events, BHD): cut after 5 of 11 writes, Mar 20 anchor 2,531.916 instead of 2,373.407; `P9_interrupted_d20-m3AnchorsChain.json`. P9 gained the sub-check `interrupted` (§10.6, cut after 1 and after half of the single writes), with `toApp.appMigrateCut` |

A reading tried first for SC-6 and withdrawn: recording M3's writes as it goes (each anchor read with the earlier ones applied) made a cut-off run equal a whole run, but moved the anchors away from what the released app showed (#194: B at the update 2,531.916, not 2,373.407, against §10.5). Not kept.

Open, found by the suite and saved (README gaps, need the user's ruling; written as todos):
- `P11_B_d19-partnerPayTickAheadNo.json` and the todo test "G-payTickAhead with D19 No" (seed 762764649 #75024, UTC): a partner's pay tick made the day before its day, synced after a balance that answered the pay "No": the app keeps it expected (G-payTickAhead, triage-1), D19 point 5 says +a at the tick. Understates (cautious).
- Seed 762764649 #50469 (Honolulu, C-4 stored and flip): twice-monthly pay on the 30th and 31st falls on Feb 28 and 29; two people's ticks of Feb 28 and D10's link of the typed one to the next occurrence (Feb 29) leave Feb 29 settled, so the balance's answer about it is not asked or stored. README gap P-3 with D11 (G-d11Settled, triage-3; the 8 P11 failures of Run A are the same class).
- README §8.5 PROPOSED P-11 (new): a pay due on a balance's day whose tick from before the balance is deleted reads "in question" (app and model 1), not "expected again" (D22 point 3); kept, needs confirmation.

C-6 found one saved failure no test replayed: `tests/money/customers-found/CUST_lateTickSharePeriod.json` (customer audit). Traced: rule question Q4 (as CUST-6: a paycheck's saving share capped at the bills as paid (app) or as scheduled (both models)); written as a rule-outcome test with both readings in `tests/regressionsSixChecks.test.mts`.

## 3. The final code tested

- Working tree on git HEAD `1a8da51` plus the uncommitted changes of stages finish-fixes and six-checks (nothing committed, staged, stashed or deployed by this stage).
- Code version of the final run: **`94e15498e9d8a71674aa5f45853ab6bd9cbda074`** = sha1 of the sorted `<path> <sha1>` lines of `src/**`, `tests/money/**` (models, harness, found files) and `tests/finalChecks.test.mts`, 568 files (`finalChecks.ts codeVersion()`; the runner refuses to resume a run directory made with other code). The working tree has this version now.
- Frozen copy the run used: `/private/tmp/claude-501/s/765621734997/scratchpad/six/frozen2` (src, tests, docs/money-rules; `diff -r` equal to the working tree when frozen). Run directory and summary: `…/six/run2`, `…/six/run2/summary.json`.

## 4. Command

```
cd money-pilot
node --no-warnings --import ./tests/ts-loader.mjs tests/money/finalChecks.ts run --out <new dir> --count 1000 --jobs 10
```
Seeds 20261216 and 762764649 × New York, Auckland, Honolulu, UTC, 1,000 each (2,000 a zone, 8,000 in all; seed 762764649 from Run B's split: zone k from k × 25,000). Final run: 1,990 s wall (33 min) on this Mac (11 cores, 10 processes; 19,033 CPU-seconds, 2.4 s per scenario per process). `--count 750` (1,500 a zone) takes about 25 min. Resumable (slices are kept); `summary --out <dir>` prints the totals again; `inventory` prints C-6 alone.

## 5. Results (final code, final run)

Denominator = checks made; a scenario counts as evaluated when it made at least one check of the sub-check.

| Check | Checks | Pass | Fail | Notes |
|---|---|---|---|---|
| **C-1 Reconciliation is idempotent** | 329,875 | 329,875 | **0** | rederive 110,752 / 8,000 scenarios; read-only (frozen stored data) 110,752; same balance typed again 43,345 (6,462 sc.) and three times 43,345; B = typed after it 13,654; migration after it 6,827; same process again 800; fresh process 400 |
| **C-2 Repeated migrations never change financial results** | 263,438 | 263,438 | **0** | 1x/2x/3x at the update 2,348 (1,174 legacy budgets); twice at first opening, every number at every check moment and final stored data 17,978; 3x plus a run at every check moment and after every balance, delete and edit 118,752 (8,000); cut off (after 1, half, all but one of the single writes) and finished 7,044 (was 8 failures in 4 budgets before SC-6); two phones (partner's order) 2,348; read back then run 102,203; P9 rerun 1,907, rerunNumbers 1,907, idempotent 1,174, interrupted 2,348, entries 1,174, version 4,255 |
| **C-3 Multiple balance updates within the same month** | 596,403 | 596,403 | **0** | generated: B = typed 41,487 (26,424 with an earlier balance that month, 5,813 sc.), past days frozen 92,572 (was failing in 191 of 347 such scenarios before SC-1), steps with anchors 26,424, migration after 52,848; added 2–22 balances in one month (7,161 sc.): B 86,443, past days 110,521, steps 82,014, migration 77,670 |
| **C-4 Same-day Yes/No answers persist correctly** | 483,549 | 483,545 | **4** | stored as answered 6,518 (1 failed); kept to the end 5,525; read back (values) 160,614; restart / partner (database order, steps run) 160,614; store format 8,000; Yes/No/unanswered D19 figures 96,941 (2 failed); a newer balance changing the answer 41,454; P11 B 3,883 (1 failed). The 4: #50469 Honolulu (3: P-3 with D11) and #75024 UTC (1: G-payTickAhead), both README gaps (§2), saved and written as todos |
| **C-5 Historical entries cannot incorrectly alter a reconciled balance** | 593,875 | 593,875 | **0** | delete/edit inside the latest balance: B 100,494 (6,753 sc.); B just after = typed 117,918; added for an earlier day, B by D7 70,238; legitimate moves (C, S, Due/L, Rcv/Exp, nothing for bank spending, E74) 303,478; P10 B 1,747 (1,598 sc.) |
| **C-6 All newly discovered failures become permanent tests** | 426 | 426 | **0** | 352 found files (303 locked, 49 open, each with its reason, replayed by moneyFound), 13 customers-found files, 61 findings named in fixlog-R2-*.md / customer-outcomes.md (BR, CUST, CF, MR, SC, triage R): each with its test (72 active, 2 todo with reason) |

Informational (not part of the six counts; differences against model 1 or the released app, known classes): C5.synthModel 1,900 of 572,160 (350 sc.), P10 delta 1,419 of 269,144 (658 sc.: d22Add class D / P-1 and class F as in finish-fixes), P10 modelB 0 / 1,747, P11 modelB 0 / 3,883, P9 model 0 / 1,907, P9 history 362 of 3,522 (210 of 1,174 legacy budgets: class F and the legacy classes of triage-1 to triage-3; unchanged by SC-6 on 292 budgets compared). Errors (a check that threw): 0.

The same run before the fixes of this stage (the pre-SC-6 code, `…/six/run1`, same command): C-2 8 failures (4 budgets, SC-6), C-4 4, C-5 26 (checker rules narrowed since, §6), C-1 and C-3 0 (SC-1 to SC-5 already fixed). Every property P1–P11 on New York #0–199 (start code vs final code): 0 newly failing; P7 58 → 2 failing scenarios (the 56: `frozen`, SC-1; the 2: G7 dayD); every other property identical.

## 6. Checker readings (not rules; how the suite decides what to compare)

- C-5 "legitimate moves" hand rules apply only where the README fixes the amount without other rules interfering: bank spending of the balance's month (nothing moves, E74), tracked card entries with no card "set" and no "older debt" answer (C by the change), moves into savings with no later take-out, no Set savings and not in a legacy month (S by the move: a take-out may come from the month's saving held, §3 S; legacy months are fixed at the update, D20 point 3), bill ticks at the scheduled amount (Due, L: E74), pay ticks (Rcv; Exp by the scheduled amount when the tick paid it). Items due on a balance's or the setup's day are D19 items and are left out (P-11). Every other figure is compared with model 1 (informational).
- C-4 "stored": an item the app settled before the balance (an entry taken before it, the same minute included) is not asked (D19 point 1) and not checked.
- C-3 steps of a balance deleted later stay in the newer balance's steps; the README says nothing about deleting a balance that is not the newest; such steps are not counted.

## 7. Files changed

- `src/services/monthDays.ts` (`dayReader`: SC-1), `src/services/savings.ts` (`carryOf`: SC-2), `src/services/balanceMoment.ts` (`CARD_TRACKING_START`, `onTrackedCard`, `rowEffectAt`, `bankChangeOf`, `cardResultOf`: SC-3; `insideOf`: SC-4; `notHeldSince`, `hasCardPin`: SC-5), `src/services/creditCard.ts` (re-exports `CARD_TRACKING_START`; `cardPastShiftOf`: SC-5), `src/services/migrations.ts` (`beforeM3`, M3: SC-6).
- `tests/money/finalChecks.ts` (new), `tests/finalChecks.test.mts` (new), `tests/regressionsSixChecks.test.mts` (new: SC-1 to SC-6 active, CUST_lateTickSharePeriod active, 2 todos), `tests/money/toApp.ts` (`appPastDays`, `appMigrateCut`), `tests/money/properties.ts` (P7 `frozen`, P9 `interrupted`), 7 found files (6 locked: `fixed.json` 298 → 304; 1 open).
- `docs/money-rules/bugs.md` (MR-78 to MR-83), `README.md` (§8.5 PROPOSED P-11, Appendix A.6), this file.
- Not touched: `model.ts`, `model2.ts`, `gen.ts`, `run.ts`, `package.json`, `package-lock.json`, `functions/`, locales (no new strings; `verify-i18n-consistency.js` clean). model-changes.md and test-changes.md: no row (no model change, no existing expectation changed).

## 8. Checks at the end

- `npx tsc --noEmit`: clean.
- `npm test`: **1,113 tests, 1,052 pass, 0 fail, 61 todo** (start of stage: 1,090 / 1,032 / 0 / 58). +23: 9 in regressionsSixChecks (7 active, 2 todo), 7 in finalChecks.test, 7 found files (6 pass and locked, 1 todo).
- `MONEY_FOUND_LOCK=update` moneyFound: 6 files added to the lock (304 listed); 352 saved failures, 304 pass, 48 open.
- Each new regression test failed on the code of the start of the stage (SC-1 to SC-5: `…/six/pre`, 5 of 5; SC-6: `…/six/pre2`, the code before the M3 change, 1 of 1) and passes now.
