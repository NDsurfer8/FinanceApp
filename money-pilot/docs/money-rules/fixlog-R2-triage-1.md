# Fix log, round 2: stage triage-1 (2026-12-17)

Task: run the 5,000-scenario four-zone property check, the 3,000-scenario oracle comparison and the strict found/ replay; for every failure category decide app bug (fix + permanent regression), oracle disagreement (fix only the oracle that contradicts the README, logged in model-changes.md) or README gap (needs the user, with a cautious proposal).

Order of work (rule 1): every model change (t1-1 … t1-5) was made and logged before any file under `src/` was read in this stage. After `src/` was first read, no model file was edited.

## 1. Runs and their denominators

### 1.1 Oracles (tests/moneyOracles.test.mts, MONEY_ORACLE_SCENARIOS=3000, seed 20261216)

| When | Scenarios | Check moments | Field disagreements |
|---|---|---|---|
| start of stage | 3,000 | 41,386 | 5 checks in 1 scenario (#2849, field R) |
| after t1-1 … t1-5 | 3,000 | 41,386 | **0** |

#2849 was model2 dating an unanswered tick of a bill due on a balance's day at the tick's hidden moment (Feb 29) instead of no earlier than the balance (Mar 1): model2 contradicted D7 and D22 (t1-1).

### 1.2 Found replay (tests/moneyFound.test.mts, MONEY_STRICT=1)

| When | Files replayed | Pass | Fail | Locked in fixed.json |
|---|---|---|---|---|
| start of stage | 305 | 250 | 55 | 250 |
| after the fixes, before the final run | 305 | 274 | 31 | 274 (24 added, `MONEY_FOUND_LOCK=update`) |
| end of stage (5 new files from the final run, 2 fixed by R7) | 310 | 276 | 34 | 276 |

The 24 newly locked files: P10 modelB d22DeleteModel, P11 modelB d19Model-payYes, P3 addThenDelete ×4, P3 balanceB cardCreditD21, P3 tickL applePayReimport, P5 noShortfall d19Yes / d22Delete / migratedMidMonth / payRest, P5 todayPositive cardRefundD21 / d19Yes / d22Delete, P8 verdict@most+1 cardRefundD21 / d19Setup / d19WrongAnswer / d22Delete / lateTickLastMonth / payRest, P8 verdict@most incomeAhead / migratedMidMonth, P9 history migration.

The 31 still failing at that point, attributed by hand (§3): class F 15 (P10 delta d22Add #25; P5/P8 v1PhoneBalance ×3 #722; P5 todayPositive and P8 todayLeft / todayLeft+1 migratedMidMonth ×3 #1620; P5 setSavings #2573; P8 d19Unanswered most+1 #745 and todayLeft+1; P8 earlyTickNextMonth ×2 #881; P8 todayLeft+1 d19Yes #881; P8 takeout #1103; P8 todayLeft+1 cardCreditD21 #774, a card payment dated the day it was typed), class D 4 (P5 noShortfall cardCreditD21 #1943; P8 cardCreditD21 most+1 #581 and most #1034; P8 d19No #1940), pre-migration 2 (P5 d19WrongAnswer #462, P8 balanceDayAutoItem #1734), class G 1 (P5 partnerDuplicateTick #2026), A.4.10 1 (P3 cardPayL), refund entered ahead 1 (P8 delete #1706), D11 question 1 (P8 most cardRefundD21 #1786), A3 1 (P8 most+1 d19Yes #1322), not traced 5 (P5 noShortfall applePayReimport and cardRefundD21, P5 todayPositive cardCreditD21, P8 most applePayReimport and d19Unanswered: 6 to 23 events each). The final run saved 5 new files; R7 fixed 2 of them, so 34 fail at the end (the 3 new: P5 d19Setup ×2, P5 todayPositive d19WrongAnswer, not traced).

### 1.3 Property runs

Seed 20261216, `MONEY_SCENARIOS=5000 MONEY_TZ="America/New_York,Pacific/Auckland,Pacific/Honolulu,UTC" MONEY_SHRINK=all`: New York #0–4999 and the same #0–499 in Auckland, Honolulu and UTC = **6,500 scenario runs**, 10 threads, checkpointed (`MONEY_RUN_DIR`).

- **Triage run** (models after t1-1 … t1-5 and the P9/P10/P11/P3 harness fixes; app as at the start of the stage, except that the later zones already saw A1/A2/A4): `/private/tmp/claude-501/s/765621734997/scratchpad/t1/r5k-c.json`. Its shrunk examples were the material for the root causes.
- **Final run** (everything in this log except R7, which came after it; see 1.4): `/private/tmp/claude-501/s/765621734997/scratchpad/t1/r5k-final.json`, run dir `…/t1/run5k-final`. Wall 775 s + 144 s + 134 s + 133 s; 1,334 ms per scenario per core; 1,044 shrinks.

Denominators (final run). "Checks made" counts every sub-check evaluated; a scenario fails a property when at least one check fails.

| Property | Scenarios pass / fail / skip | Checks made | Failed checks | Over / under / neither |
|---|---|---|---|---|
| P1 | 6500 / 0 / 0 | 813,519 | 0 | 0 / 0 / 0 |
| P2 | 4895 / 1605 / 0 | 1,988,602 | 41,064 | 22971 / 18089 / 4 |
| P3 | 5624 / 876 / 0 | 792,521 | 2,227 | 0 / 2227 / 0 |
| P4 | 4195 / 0 / 2305 | 269,273 | 0 | 0 / 0 / 0 |
| P5 | 6470 / 30 / 0 | 83,916 | 118 | 118 / 0 / 0 |
| P6 | 6406 / 0 / 94 | 198,384 | 0 | 0 / 0 / 0 |
| P7 | 6403 / 97 / 0 | 362,124 | 99 | 98 / 1 / 0 |
| P8 | 6210 / 290 / 0 | 32,995 | 340 | 183 / 157 / 0 |
| P9 | 1238 / 174 / 5088 | 13,037 | 308 | 146 / 162 / 0 |
| P10 | 3868 / 661 / 1971 | 227,052 | 1,741 | 1119 / 622 / 0 |
| P11 | 2234 / 0 / 4266 | 6,516 | 0 | 0 / 0 / 0 |

Same table for the triage run, for comparison: P2 1,636 failing scenarios / 42,005 failed checks (23,451 over, 18,538 under); P3 888 / 2,240; P5 30 / 118; P7 111 / 119; P8 299 / 354; P9 174 / 309; P10 671 / 1,787. Every other property 0 failures.

**The graph (D24, the user's report):** P7 `before` (a day before the dragged day must not move): **62,501 checks, 0 failed** in both runs. `dragToday` 177,860 checks, 0 failed. P7 failures are `dayD` (94 scenarios, 96 checks: 95 of them the dragged day shows "nothing left until P" (0) where the property wants a figure below zero; see README gap G7) and `after` (3).

**Overstate vs understate (final run, every failed check):** P2 22,971 over / 18,089 under / 4 neither; P3 0 / 2,227; P5 118 / 0; P7 98 / 1; P8 183 / 157; P9 146 / 162; P10 1,119 / 622. "Over" means the app shows more money to spend than the reference.

**By category** (the harness's category = sub-check | cause tag; cause tags are scenario features, not root causes; exact histograms in the report JSON). Max, median and p95 of |app − reference| in minor units, over every failed check of the category:

**P2 by category (sub-check | cause tag), 326 categories, top 30 by scenarios:**

| Category | Scenarios | Failed checks | Over | Under | Max | Median | p95 |
|---|---|---|---|---|---|---|---|
| cash|horizonD23 | 507 | 2563 | 1324 | 1239 | 3207925 | 19639 | 491809 |
| A|d22Delete | 189 | 758 | 379 | 379 | 2788376 | 18440 | 323093 |
| L|d22Delete | 186 | 787 | 396 | 391 | 2788376 | 18440 | 323093 |
| A|cardCreditD21 | 167 | 881 | 427 | 454 | 2276861 | 9714 | 312193 |
| L|cardCreditD21 | 158 | 859 | 451 | 408 | 713968 | 9714 | 312915 |
| R|d22Delete | 136 | 841 | 530 | 311 | 4505468 | 23620 | 611265 |
| B|d22Delete | 135 | 358 | 86 | 272 | 2788376 | 21914 | 335396 |
| cash|d22Delete | 133 | 487 | 278 | 209 | 2788376 | 9098 | 323093 |
| A|partnerDuplicateTick | 124 | 730 | 455 | 275 | 3207925 | 14919 | 399880 |
| R|cardCreditD21 | 123 | 954 | 541 | 413 | 1614683 | 18772 | 388000 |
| Short|d22Delete | 117 | 470 | 246 | 224 | 974022 | 18440 | 188526 |
| B|cardCreditD21 | 116 | 338 | 114 | 224 | 2276861 | 17294 | 517639 |
| cash|cardCreditD21 | 110 | 549 | 234 | 315 | 609731 | 4617 | 312915 |
| L|partnerDuplicateTick | 106 | 615 | 383 | 232 | 2894949 | 25553 | 399880 |
| cash|d19Setup | 104 | 480 | 286 | 194 | 725252 | 8306 | 257805 |
| most|d22Delete | 103 | 374 | 166 | 208 | 2788376 | 20138 | 335396 |
| most|cardCreditD21 | 101 | 468 | 266 | 202 | 645771 | 10491 | 268071 |
| R|d19Setup | 100 | 656 | 451 | 205 | 1073459 | 20589 | 650792 |
| A|d19Setup | 96 | 452 | 259 | 193 | 725252 | 7922 | 288933 |
| Short|cardCreditD21 | 95 | 466 | 181 | 285 | 2276861 | 6760 | 312915 |
| B|partnerDuplicateTick | 95 | 339 | 175 | 164 | 3207925 | 10000 | 399880 |
| A|d7 | 90 | 435 | 157 | 278 | 1785832 | 18419 | 284368 |
| runOut|horizonD23 | 89 | 229 | 98 | 131 | – | – | – |
| R|partnerDuplicateTick | 86 | 707 | 319 | 388 | 1331521 | 27723 | 619656 |
| L|d7 | 85 | 419 | 157 | 262 | 1895018 | 18419 | 1129634 |
| L|d19Setup | 82 | 417 | 225 | 192 | 725252 | 12966 | 290150 |
| Short|partnerDuplicateTick | 79 | 451 | 274 | 177 | 3207925 | 24970 | 488875 |
| cash|d19No | 79 | 236 | 110 | 126 | 682648 | 7148 | 149085 |
| Rcv|partnerDuplicateTick | 72 | 316 | 286 | 30 | 2581973 | 124795 | 990372 |
| B|d7 | 71 | 258 | 72 | 186 | 1785832 | 8240 | 264903 |

**P3 by category (sub-check | cause tag), 3 categories:**

| Category | Scenarios | Failed checks | Over | Under | Max | Median | p95 |
|---|---|---|---|---|---|---|---|
| cardPayL|cardCreditD21 | 874 | 2193 | 0 | 2193 | 7003 | 703 | 7003 |
| addThenDelete|d19WrongAnswer | 1 | 30 | 0 | 30 | 36511 | 36511 | 36511 |
| addThenDelete|d19Yes | 1 | 4 | 0 | 4 | 53599 | 53599 | 53599 |

**P5 by category (sub-check | cause tag), 21 categories:**

| Category | Scenarios | Failed checks | Over | Under | Max | Median | p95 |
|---|---|---|---|---|---|---|---|
| noShortfall|d19WrongAnswer | 6 | 6 | 6 | 0 | 215961 | 215961 | 215961 |
| noShortfall|applePayReimport | 5 | 5 | 5 | 0 | 190884 | 337 | 190884 |
| noShortfall|cardCreditD21 | 4 | 7 | 7 | 0 | 266194 | 151386 | 266194 |
| noShortfall|migratedMidMonth | 3 | 20 | 20 | 0 | 493201 | 209722 | 458677 |
| todayPositive|migratedMidMonth | 3 | 18 | 18 | 0 | 126372 | 21138 | 126372 |
| todayPositive|cardCreditD21 | 3 | 5 | 5 | 0 | 213295 | 81429 | 213295 |
| noShortfall|d22Delete | 3 | 4 | 4 | 0 | 103274 | 13587 | 103274 |
| noShortfall|d7 | 2 | 11 | 11 | 0 | 97644 | 44299 | 97644 |
| todayPositive|d7 | 2 | 11 | 11 | 0 | 37029 | 8572 | 37029 |
| noShortfall|d19Yes | 2 | 3 | 3 | 0 | 58868 | 39224 | 58868 |
| noShortfall|partnerDuplicateTick | 2 | 3 | 3 | 0 | 186346 | 10665 | 186346 |
| todayPositive|d19Yes | 2 | 3 | 3 | 0 | 1773 | 210 | 1773 |
| todayPositive|d22Delete | 2 | 3 | 3 | 0 | 24657 | 3106 | 24657 |
| todayPositive|partnerDuplicateTick | 2 | 3 | 3 | 0 | 113335 | 10068 | 113335 |
| todayPositive|d19WrongAnswer | 2 | 2 | 2 | 0 | 6590 | 3244 | 6590 |
| noShortfall|d19Setup | 1 | 4 | 4 | 0 | 42784 | 41706 | 42784 |
| todayPositive|d19Setup | 1 | 4 | 4 | 0 | 2141 | 730 | 2141 |
| noShortfall|v1PhoneBalance | 1 | 2 | 2 | 0 | 98112 | 94918 | 98112 |
| todayPositive|v1PhoneBalance | 1 | 2 | 2 | 0 | 3393 | 1438 | 3393 |
| noShortfall|cardRefundD21 | 1 | 1 | 1 | 0 | 27613 | 27613 | 27613 |
| todayPositive|cardRefundD21 | 1 | 1 | 1 | 0 | 5277 | 5277 | 5277 |

**P7 by category (sub-check | cause tag), 2 categories:**

| Category | Scenarios | Failed checks | Over | Under | Max | Median | p95 |
|---|---|---|---|---|---|---|---|
| dayD|graphDraggedDay | 94 | 96 | 95 | 1 | 735780 | 1 | 1 |
| after|graphDraggedDay | 3 | 3 | 3 | 0 | 318257 | 9460 | 318257 |

**P8 by category (sub-check | cause tag), 51 categories:**

| Category | Scenarios | Failed checks | Over | Under | Max | Median | p95 |
|---|---|---|---|---|---|---|---|
| verdict@most+1|d22Delete | 29 | 31 | 31 | 0 | – | – | – |
| verdict@most|cardCreditD21 | 26 | 26 | 0 | 26 | – | – | – |
| verdict@most|d22Delete | 25 | 27 | 0 | 27 | – | – | – |
| verdict@most+1|cardCreditD21 | 21 | 24 | 24 | 0 | – | – | – |
| verdict@most+1|d19Setup | 16 | 18 | 18 | 0 | – | – | – |
| verdict@most+1|partnerDuplicateTick | 15 | 16 | 16 | 0 | – | – | – |
| verdict@most+1|d19Unanswered | 14 | 16 | 16 | 0 | – | – | – |
| verdict@most|d19Setup | 14 | 15 | 0 | 15 | – | – | – |
| verdict@most|applePayReimport | 14 | 14 | 0 | 14 | – | – | – |
| verdict@most+1|applePayReimport | 12 | 12 | 12 | 0 | – | – | – |
| verdict@most|d7 | 11 | 14 | 0 | 14 | – | – | – |
| verdict@most+1|d19Yes | 11 | 11 | 11 | 0 | – | – | – |
| verdict@most|d19No | 11 | 11 | 0 | 11 | – | – | – |
| verdict@most|incomeAhead | 8 | 8 | 0 | 8 | – | – | – |
| verdict@most+1|d7 | 7 | 7 | 7 | 0 | – | – | – |
| verdict@most|d19Unanswered | 6 | 6 | 0 | 6 | – | – | – |
| verdict@most|migratedMidMonth | 6 | 6 | 0 | 6 | – | – | – |
| verdict@most|partnerDuplicateTick | 5 | 6 | 0 | 6 | – | – | – |
| verdict@most|d19Yes | 5 | 5 | 0 | 5 | – | – | – |
| verdict@todayLeft+1|d22Delete | 5 | 5 | 3 | 2 | – | – | – |
| verdict@most+1|cardRefundD21 | 4 | 5 | 5 | 0 | – | – | – |
| verdict@most+1|legacy | 4 | 5 | 5 | 0 | – | – | – |
| verdict@most+1|d19No | 4 | 4 | 4 | 0 | – | – | – |
| verdict@most+1|incomeAhead | 4 | 4 | 4 | 0 | – | – | – |
| verdict@most+1|migratedMidMonth | 3 | 3 | 3 | 0 | – | – | – |

**P9 by category (sub-check | cause tag), 1 categories:**

| Category | Scenarios | Failed checks | Over | Under | Max | Median | p95 |
|---|---|---|---|---|---|---|---|
| history|migration | 174 | 308 | 146 | 162 | 3654996 | 14379 | 367105 |

**P10 by category (sub-check | cause tag), 3 categories:**

| Category | Scenarios | Failed checks | Over | Under | Max | Median | p95 |
|---|---|---|---|---|---|---|---|
| delta|d22Add | 650 | 1702 | 1115 | 587 | 4982581 | 39538 | 926216 |
| delta|d22Delete | 11 | 38 | 4 | 34 | 29955 | 4444 | 29955 |
| B|d22Delete | 1 | 1 | 0 | 1 | 29955 | 29955 | 29955 |



### 1.4 After the final run

R7 (a deleted balance's "already in it" tick) was found among the final run's newly saved failures and fixed after it. Checked by: the two found files it explains now pass and are locked; tests/regressionsTriage1 R7 test; `npm test`; and a 1,000-scenario New York + 100 × 3 zones run (seed 20261216, 1,300 scenario runs: P1, P4, P6, P11 0 failures; P7 `before` 11,660 checks, 0 failed; P2 292 failing scenarios / 7,728 failed checks, P3 206 / 512, P5 6 / 9, P7 10 / 11, P8 49 / 52, P9 31 / 57, P10 116 / 293: the same rates as the final run on the same kinds of scenario, nothing new).


## 2. What changed

### 2.1 Reference models (model-changes.md t1-1 … t1-5; README rule, hand calculation there)

| # | Models | Rule | In one line |
|---|---|---|---|
| t1-1 | model2 | D7, D22 | an unanswered tick of a bill due on day(K) moves money no earlier than K (was: its hidden earlier moment, an earlier month) |
| t1-2 | both | D19 points 2 and 5 | a bill answered Yes leaves nothing Due, whatever its later tick's amount |
| t1-3 | both | §10.3 | the unpaid rest of a part-paid bill of an ended legacy month counts as paid on its day (never Due later) |
| t1-4 | both | §10.3, §10.5 point 4, MR-67 | one-off income entered ahead in a legacy month counts on its date (the released app's rule), on top of a version-1 balance of its day |
| t1-5 | both | §10.2 M3 (c), §10.5 | an entry inside a version-1 balance, deleted after it and before the migration, moved B in the released app; the anchor keeps that |

### 2.2 Harness (tests/money/properties.ts; test-changes.md rows "triage-1")

- P9 `history`: the reference is the model at the migration moment (the released app's figures), not the version-2 code on unmigrated data (fix-migrate NEEDS 4). (A first version read the model a minute before the migration; when the migration is at 00:00 of a month that minute is the previous month, before its saving is kept, which failed #36, #179, #338, #1007 and others for no reason; the migration moment itself is used.)
- P10 / P11: a balance deleted before the change governs nothing (D22 "most recent reconciled balance"). Fixes the two `modelB` files where the model failed too (fix-residue NEEDS 3).
- P3 add-then-delete / entry order: variants whose refused take-outs (§3 rulings, H3) differ are left out (4 found files; fix-residue NEEDS 3).
- P7 `dayD` / `after` on a day that showed the month's figure ("into your savings by", below zero but not short): only "below zero" is checked there, since README §4.2 shows the deeper of the cash shortfall and the over-by beyond the saving, which the graph alone cannot give. The D24 sub-check `before` is unchanged.

### 2.3 App fixes (each with an active regression test in tests/regressionsTriage1.test.mts, seen failing first)

| # | Root cause | Fix (file: function) | README | Direction before the fix | Test |
|---|---|---|---|---|---|
| A1 | A card payment typed ahead for a balance's day and read "not yet" there (moved to the next day's start) was read as an entered-ahead item of the NEXT day's balance and taken off again after it: B ≠ the typed figure | `balanceMoment.ts`: `insideOf` (an entry already read "not yet" at its own day is a plain entry for later balances) | D22 point 1, D19 point 4 | B under by the payment (P3 balanceB 4 scenarios in the triage run) | "card payment typed ahead for a balance's day, then a balance the next day" |
| A2 | Plan's tick of the rest of a bill a partner part-paid was grouped with the partner's payment as one D11 payment, so the part already paid was dropped | `recurring.ts`: `oneTickPerOccurrence` (a `paidRest` payment is never a partner duplicate) | §3 rulings (payments toward one occurrence add up), D11 | L under by the part paid | "the rest of a bill a partner part-paid…" |
| A4 | A late payment of an earlier bill typed and linked to it (Quick add, payment of the rest) was a bill of the pay period it was PAID in, shrinking that paycheck's saving share | `monthSummary.ts`: `cashInHand` `dueDayOf` reads `paidFor` | §3 SaveNow ("the bills of its own pay period", by due day) | SaveNow under, A over (#797: 23.58) | "a late payment of last month's bill does not shrink a paycheck's saving share" |
| A7 | The last paycheck before the D23 cap saw no bills after the last month the app read, so its pay period was cut short: its share, cash(t) near the cap, H and the run-out day differed | `monthSummary.ts`: `LATER_MONTHS` 13 → 14 (the cap is unchanged) | §3 SaveNow (pay period "across month end"), D23 point 2 | H and cash(t) only in the shrunk example; A equal | "the last paycheck before the D23 cap sees its whole pay period's bills" |
| R7 | A balance deleted kept its "already in it" tick settling the bill once the month had ended (`dueFromEarlier` read every payment, not the ones a balance still holds) | `monthSummary.ts`: `dueFromEarlier` uses `withoutReplacedSameDayTicks` (exported from `balanceMoment.ts`) | D19 point 3 (the answer is stored on the balance), D8 | Due under, L over by the bill (found P3_addThenDelete_d19Yes: 53,599) | "a balance deleted takes its 'already in it' answer with it in later months too" |
| A8 | A payment of a bill's rest typed for next month lowered the bill's rest at once but was in no Due until its day | `monthSummary.ts`: `summarizeMonth` `aheadDue` (also linked payments naming an occurrence of this month or before) | §3 Due, §3 rulings ("a payment of the rest moves money on its own date") | Due under, L over by the payment (#723: 482.58) | "a payment of a bill's rest typed for next month…" |

No new strings, screens, packages or stored fields.

## 3. Root causes of every remaining mismatch

**How each mismatch was attributed.** Every shrunk example of the final run (407 categories in New York, 203 in each other zone; the other zones repeat the New York pattern exactly) was replayed with the current code and then with counterfactual variants of its own events (script `/private/tmp/claude-501/s/765621734997/scratchpad/t1/classify.mts`, results `clsF2-NY.json`). A variant that makes the failure disappear names the root cause:
- **preMigration**: the failing moment is before `migratedAt` (the version-2 code reading unmigrated data, which no customer sees);
- **D**: the entries' hidden minutes replaced by what the app can know (same-day entries at the moment they were typed, other days at the start of the day);
- **F**: late ticks and card payments dated the day they were made (what Plan's circle and the Card screen record);
- **A3**: the unanswered spending entered ahead for a balance's day answered "No";
- **D11**: the second person's tick of an occurrence another person ticked dropped.
The rest ("unresolved" by variants) were traced by hand from their smallest examples.

| Root cause | Kind | Category examples (NY) / distinct scenarios | |diff| max / median / p95 (minor units, the shrunk example's failing check) | Direction | Severity | Smallest example |
|---|---|---|---|---|---|---|
| Pre-migration moments (P2/P5/P8 read v2 code on v1 data before M1-M4) | harness | 78 / 36 | 453,988 / 25,937 / 329,063 | both | none for customers (never shown); hides nothing after the migration, where P9 checks the same figures | #3078 P2 A (1 event) |
| **D** hidden minute / same-day order (incl. a same-day entry made after a balance, a refund entered ahead for a balance's day, a card purchase vs payment on one day) | README gap (P-1) | 58 / 30 | 788,203 / 9,373 / 129,572 | both | medium; high where pay ticked after a same-day balance is counted on top (#1943: 6,457.71) | #4684 P2 R (1 event) |
| **F** month of a late / early tick, card payment dated the day typed (Card screen has no date) | split: F-inside = app bug R2; F-outside and no-balance cases = README gap (P-2) | 52 / 22 | 1,587,321 / 25,024 / 382,429 | both; F-inside over (protected saving turned into this month's money) | medium–high | #2487 P2 R (1 event) |
| D11 two people's ticks of one occurrence with different amounts (also partner + Apple Pay) | app bug R3 (the D11 question is not built) | 24 / 10 | 10,000 / 784 / 10,000 | under (both payments count) | low | #4759 P2 A (2 events) |
| A3 unanswered spending entered ahead for a balance's day | app bug R1 | 15 / 7 | 9,355 / 4,500 / 9,355 | cash path and DueBeforeP/Ahead; across a month end the saving kept (over) | low | #3876 P2 DueBeforeP (2 events) |
| Unresolved by variants (traced by hand below) | mixed | 180 / 93 | 1,722,515 / 13,265 / 561,391 | both | – | #1908 P3 cardPayL (0 events) |

Traced by hand, smallest example each (the unresolved bucket was traced from its smallest examples only, not exhaustively):

| Root cause | Kind | Smallest example | Hand reading |
|---|---|---|---|
| A.4.10 card payment before card tracking (P3 cardPayL, 874 scenarios, 2,193 checks, all under, max 7,003, median 703, p95 7,003) | README gap (A.4.10) | #1908 (0 events, Auckland) | the probe's payment is before Dec 1, 2026 |
| R2 F-inside: pay ticked late, after a balance that came after its due day: the app counts it in the month it was ticked | **app bug** (D7 approved, and P-2 agrees for ticks inside the balance) | #1823 (2 events): Side job 458.47 due Sep 30, balance Oct 1 22:57, ticked Oct 2 with Quick add: README puts it in September (Rcv 138.31 in October); the app has Rcv 596.78 | over |
| R4 D10 link not made: an Apple Pay import of a bill is never matched (functions/applePay.js adds no link); a typed payment that fits two open occurrences waits for a question the framework cannot answer | app bug (Apple Pay) + harness (D10 answer) | #1947 (2 events), #2473 (2 events) | the bill stays Due and the payment counts too: under |
| R5 a late paycheck's saving share ignores the bills of its pay period that fell in the month before | **app bug** (§3 SaveNow) | #4436 (1 event): May 31 pay ticked Jun 1, rent 1,084.57 by autopay May 31: share capped at 133.42; the app holds 141.37 | under (A 7.95 low) |
| R6 a legacy bill left unpaid before a version-1 balance is taken again after it | **app bug** (§10.3 "for B as well", M3 (c)) | #1529 (1 event): Electric 124.48 due Jan 30, v1 balance 3,067.03 Jan 31, migration Feb 1: B 3,067.03; the app 2,942.55 | under |
| G-aheadTick: a payment typed ahead for a balance's day and linked to its bill: "paid by an entry made before K" (not asked, inside) or "spending entered ahead" (asked)? | README gap (D19 point 1 says both) | #1779 (2 events) | app asks (cautious): B 1,272.86 lower than the model until answered |
| G-payTickAhead: pay ticked (by a partner) before its day | README gap (D1 vs a tick) | #3672 (2 events) | app keeps it expected until its day is confirmed (cautious); model counts it received |
| G-refundAhead: a refund entered ahead for a balance's day (D19 lists income and spending, not refunds) | README gap | #1503 / found P8 delete #1706 | app treats it as inside (no B effect, cautious); model uses the hidden minute |
| G7 the dragged day when the overspend is covered by this month's saving held (A becomes exactly 0) | README gap (§5.5 / §3 SaveNow cap) | #1105 (P7 dayD; 94 of the 96 failed dayD checks) | app shows "nothing left until P" (0); the property wants the day's amount − x (below zero) |
| Legacy netting with an income typed late for a legacy month | not root-caused | #4690 (2 events) | app S +196.39, R −196.39 (L −196.39) |
| Card payment, amount-varies gym unpaid | not root-caused | #2539 (2 events) | B 38.38 lower in the app |
| G class (P-3 / P-7): typed or imported duplicate of a settled occurrence | README gap | P5 found #2026 | over (hides a 2,837.31 shortfall) |
| Rest payment dated later: DueBeforeP vs Ahead split (L and A equal after A8) | README gap (minor) | #723 | – |

**App-bug categories still failing at the end: 6** — R1 (A3), R2 (F-inside), R3 (D11 question), R4 (Apple Pay D10 link), R5 (late pay's previous-month bills), R6 (legacy unpaid bill before a v1 balance). Each is cautious-direction except R2 (over: a late paycheck counted in the current month instead of the month the balance already held it in) and A3 across a month end. None was fixed here: each needs a new stored state or a screen question (R1, R3, R4), or a change to which month an entry counts in (R2, R5, R6), larger than this stage's remaining time allowed with a verification run after it. Each has a smallest example above and a saved found/ file (todo until fixed).

**P9 `history`** (174 scenarios, 308 checks): the app right after the migration against the model at that moment (README §10.5). These are P2's differences at the migration moment, with P2's root causes (the classifier's smallest, #2194, is a legacy month with one event; not traced further).

**Oracle disagreements:** none left (0 of 41,386 check moments at 3,000 scenarios).

## 4. NEEDS FROM OTHER STAGES / the user

1. **The user (README gaps; cautious proposals, none built):**
   - **P-1 (class D)**, extended: an entry of a balance's own day made after the balance has no time; PROPOSED cautious: money in made after a same-day balance is cautiously *inside* it until answered (ask "Was this already in the balance you gave at <time>?"), money out after it (today's reading). Includes pay ticked after a same-day balance (#1943: today the app adds 6,457.71 on top).
   - **P-2 (class F)**: confirm "inside → due day; not inside → later of due day and entry day". Extension PROPOSED: a late tick with no balance between its due day and the tick counts on the due day (the circle records the day it was confirmed). And: should the Card screen take a date for a payment made on an earlier day (#774, #835)?
   - **A.4.10** card payments dated before card tracking (874 scenarios of P3 cardPayL).
   - **G-aheadTick, G-payTickAhead, G-refundAhead** (table above): PROPOSED cautious readings are the app's current ones (asked; expected until its day; refund inside, i.e. no bank effect, until answered).
   - **G7**: what the dragged day (and Today) show when an overspend is covered by this month's saving held and A is exactly 0. PROPOSED: "nothing left until P" plus the "saving behind" line (today's app); the P7 property would then accept 0 when Short is 0.
   - **P-3 / P-7 (class G)** as before.
2. **App stage (README-clear app bugs, smallest examples above):** R1 (A3: hold unanswered ahead spending in Due, not in B or the month's spending, until answered, carried as D8), R2 (F-inside: a late tick inside an intervening balance counts in its due day's month), R3 (D11 question and per-person ticks), R4 (Apple Pay imports matched to bills by D10 evidence, in functions/applePay.js or on read), R5 (a paycheck's pay period reaches into the month before for its bills), R6 (legacy unpaid bill dated before a version-1 balance is inside it).
3. **Harness:** pre-migration check moments (78 New York category examples) compare version-2 code on unmigrated data: they should read the app with M1–M4 applied at that moment, or be left out of P2/P5/P8 like P9 already handles the migration moment. The classifier `/private/tmp/claude-501/s/765621734997/scratchpad/t1/classify.mts` could become part of run.ts (root cause per failure, not only cause tags).
4. **Validation stage:** the 110,000 same-seed rerun and the fresh 100,000 were not run by this stage (its task was 5,000 × 4 zones).
5. **Contract:** `edit` events before the migration on a version-1 balance are not covered by model change t1-5 (edits are behind `MONEY_GEN_PENDING`).

## 5. Risks

- `LATER_MONTHS` 14: one more month is summarized for every Today, Spent, widget, Quick add and correction reading (about 7% more work there); the D23 cap is unchanged.
- `aheadDue` now also lists payments of a bill's rest typed for a later month; How Today / Spent show them as still to pay until their day (as other spending entered ahead).
- `oneTickPerOccurrence`: two partners each paying "the rest" of one bill offline both count (README: payments toward one occurrence add up); the D11 question is not built.
- R7: `dueFromEarlier` now drops a balance's "already in it" tick once no balance of its day holds the answer (as the month itself already did): a bill answered Yes on a balance that was later deleted is owed again in later months.
- Model t1-5 adds a look-back replay per delete before the migration on a version-1 budget (framework speed only).

## 6. Checks at the end

- `npx tsc --noEmit` (run as `./node_modules/.bin/tsc --noEmit`): clean.
- `npm test`: **1,015 tests, 973 pass, 0 fail, 42 todo** (start: 1,004 / 941 / 0 / 63). Todos: found/ files still failing (34, 3 of them new from the final run) and properties that fail by design (reported as todo).
- `tests/moneyOracles.test.mts` at 3,000 scenarios: 0 disagreements.
- `tests/moneyFound.test.mts` with `MONEY_STRICT=1`: 310 replayed, 276 pass (all locked), 34 fail (attributed in §1.2 and §3).
- `node scripts/verify-i18n-consistency.js`: clean. No strings added; no translations.
- Not touched: package.json, package-lock.json, functions/. Nothing committed, nothing deployed.

## 7. Files changed

- `tests/money/model.ts`, `tests/money/model2.ts` (t1-1 … t1-5, model-changes.md)
- `tests/money/properties.ts` (P3, P7, P9, P10, P11; test-changes.md)
- `src/services/balanceMoment.ts` (A1 `insideOf`; `withoutReplacedSameDayTicks` exported for R7)
- `src/services/recurring.ts` (A2 `oneTickPerOccurrence`)
- `src/services/monthSummary.ts` (A4 `dueDayOf`, A7 `LATER_MONTHS`, A8 `aheadDue`, R7 `dueFromEarlier`)
- `tests/regressionsTriage1.test.mts` (new: 6 tests, all active, each seen failing before its fix)
- `tests/money/found/fixed.json` (250 → 276), 5 new found files from the final run (`P3_addThenDelete_d19Yes`, `P3_addThenDelete_d19WrongAnswer` (both now fixed and locked), `P5_todayPositive_d19Setup`, `P5_noShortfall_d19Setup`, `P5_todayPositive_d19WrongAnswer`)
- docs: this file, `model-changes.md`, `test-changes.md`
