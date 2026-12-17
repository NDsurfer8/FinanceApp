# Money validation framework: run 2

[← Money rules](README.md)

**Date:** 2026-12-16. **Seed:** 20261216. **Code:** working tree of `calculation-running-fixes`. No file under `src` was changed, no package was added, nothing was committed.

This page replaces the first run's report. Run 2 uses the v3 rules ([README](README.md) §3 with the "Rulings from the first framework run", U and LB in checks M and H and in cash(t), the §10 legacy rule with LB, and D18 as a total). It runs the updated reference model (`tests/money/model.ts`), generator, adapter and properties in `tests/money/` over **22,000 scenarios**: indices 0–19,999 in New York, plus indices 0–1,999 again in Auckland.

Every failure is sorted into one of four classes:
- **(a)** an app bug against an approved rule, with its MR id;
- **(b)** a rule that is not built yet: D3, D7, D10, D13, D14, D15, D16, D18 or the §10 legacy rule;
- **(c)** a suspected model or README problem;
- **(d)** a harness problem. Every (d) found in this run was fixed before the final run.

## 1. How to run it

| Command | What it does |
|---|---|
| `npm test` | Runs every test: 652 tests, 398 pass, 0 fail, 254 todo, in about 12.3 s. The property run uses 300 scenarios in New York and 30 in Auckland. A failing property, and every saved failure that still fails, is reported as a **todo** that names its MR, so the suite stays green. A harness crash still fails |
| `MONEY_SCENARIOS=20000 MONEY_SAVE_FAILURES=1 MONEY_CAUSE_SAMPLE=15 MONEY_COVERAGE=1 MONEY_REPORT_JSON=/path/r.json node --no-warnings --import ./tests/ts-loader.mjs --test tests/moneyProperties.test.mts` | The run on this page. It takes 11 min 55 s on 10 worker threads |
| `MONEY_STRICT=1 …` | Fails on any failing property, or on any saved failure that still fails |
| `node --no-warnings --import ./tests/ts-loader.mjs --test tests/moneyModel.test.mts` | The model's 55 hand-worked tests, all green |
| `node --no-warnings --import ./tests/ts-loader.mjs --test tests/moneyFound.test.mts` | Replays the 175 saved failures in `tests/money/found/` |

**New in run 2:**
- `MONEY_CAUSE_SAMPLE=n`. In each worker, the first n failing scenarios of every property and sub-check are shrunk, then tagged with a suspected cause (`causeOf` in `run.ts`). The tag is read from the **shrunk** scenario. The JSON report gets `causes` (counts per cause) and `causeExamples` (the smallest shrunk example of each sub-check and cause).
- `MONEY_SAVE_FAILURES=1` now uses the same sample (at least 6 per sub-check per worker). It keeps one file per property, sub-check and cause, up to 80 per property (the cap was 40).

**Type checking:**
- `npx tsc --noEmit` is clean.
- `tsconfig.json` excludes `tests/`. A scratch config that extends it, with `allowImportingTsExtensions` and node types, type-checks every file in `tests/money/` and the three `money*.test.mts` files. It is also clean.

## 2. Timing

| Measure | Value |
|---|---|
| The run on this page | **714.7 s** wall time: 565.0 s for 20,000 scenarios in New York, then 149.4 s for 2,000 in Auckland, on 10 threads |
| Per scenario, per core | 274 ms. This covers all 8 properties, cause sampling, shrinking and saving |
| CPU per property, summed over all threads | P2 1,425 s; P6 1,097 s; P3 887 s; P7 294 s; P4 270 s; P8 233 s; P1 106 s; P5 102 s |
| The generator alone | 0.43 ms per scenario. Scenarios average 102.4 events |
| A 1,100-scenario run with `MONEY_CAUSE_SAMPLE=10` | 134 s. The sample adds a fixed cost per worker: up to n shrinks for each sub-check |
| `npm test` (all 652 tests) | 12.3 s |

Run 2 was also made twice from the same seed, once before and once after the cause-tag refinements in §5.4. Every pass, fail, skip and check count came out identical; only the cause tags changed. The tables below are from the second run.

## 3. Results (22,000 scenarios)

**How to read the tables:**
- The rate is failing scenarios ÷ scenarios checked. Skipped scenarios are not counted.
- "Sampled" is the number of failing scenarios that were shrunk and tagged: up to 15 per worker per zone, so at most 300.
- The a, b and ? columns give the share of the sample in each class. A cause's share is its share of that sample.

### 3.1 By property

| Property | Pass | Fail | Skip | Rate | Checks | (a) | (b) | Main causes |
|---|---|---|---|---|---|---|---|---|
| P1 model self-check (M and H, by the model's own `checkM` and independent `checkH`) | 22,000 | **0** | 0 | 0.0% | 2,090,977 | – | – | Check H now compares A = min cash(t) with DueBeforeP and Ahead, each worked out separately. It is no longer a tautology, and it holds everywhere |
| P2 app vs model, exact | 141 | 21,859 | 0 | 99.4% | 5,237,355 | see 3.2 | see 3.2 | D3 after a month end, MR-22, MR-04, MR-03, MR-24, D10 |
| P3 app-only invariants | 1,211 | 20,789 | 0 | 94.5% | 2,378,197 | see 3.3 | see 3.3 | checkH: MR-04. most: MR-40. checkM: D3 and MR-24. addThenDelete: a deleted balance |
| P4 sustainability (feasible budgets) | 7,910 | 6,448 | 7,642 | 44.9% | 550,962 | 92% | 8% | MR-04 (D2) together with D13; D14 |
| P5 infeasible: shortfall shown | 15,506 | 6,494 | 0 | 29.5% | 238,232 | 80–88% | 12–20% | MR-05, MR-03; §10 legacy |
| P6 entry methods equal | 21,668 | 6 | 326 | 0.03% | 671,472 | 100% | – | MR-15 (partner order) |
| P7 graph = entering it | 4,973 | 12,767 | 4,260 | 72.0% | 390,584 | 100% | – | MR-21, MR-60 |
| P8 "Can I afford it?" verdict at the edges | 772 | 21,228 | 0 | 96.5% | 121,388 | 92–99% | 1–8% | MR-23 (no answer), MR-40 |

P4's skips are 7,636 infeasible budgets, plus 6 where the model's A is already below 0 at setup. P6's skips are 326 scenarios with no purchase to vary. P7's skips are 4,260 with no graph at the check moments.

### 3.2 P2, by field

"Moments" counts check moments that mismatch, across all scenarios.

| Field | Scenarios failing | Rate | Moments | Sampled | (a) | (b) | ? | Causes in the sample |
|---|---|---|---|---|---|---|---|---|
| A | 21,428 | 97.4% | 249,882 | 300 | 94.0% | 6.0% | 0 | MR-22 39.3%, MR-03 24.0%, MR-04 22.7%, MR-47 7.3%, D10 3.3%, D15 2.0%, D7 0.7%, deleted balance 0.7% |
| L | 19,698 | 89.5% | 229,170 | 300 | 38.7% | 56.7% | 4.7%† | D3 24.7%, MR-22 24.0%, D10 16.7%, D15 7.3%, D7 6.7%, Apple Pay re-import 4.7%, MR-28 3.3%, pre-setup history 2.0%, MR-18 1.3%, deleted balance 1.3%, D18, MR-01, MR-30, MR-47 (0.7% each) |
| most | 18,791 | 85.4% | 165,821 | 300 | 97.3% | 2.7% | 0 | MR-40 91.3%, MR-22 6.0%, D10 2.0%, D14 0.7% |
| B | 17,039 | 77.5% | 112,563 | 300 | 63.3% | 35.3% | 1.3%† | MR-24 32.0%, D15 16.7%, D7 14.7%, MR-28 8.0%, MR-67 4.7%, re-import 4.7%, deleted balance 4.0%, MR-18 4.0%, D3 3.3%, MR-30 2.7%, MR-01 2.0%, MR-47 1.3%, D18 0.7% |
| DueBeforeP | 16,787 | 76.3% | 126,497 | 300 | 92.0% | 8.0% | 0 | MR-70 31.3%, MR-24 20.0%, MR-03 19.3%, pre-setup history 17.3%, D10 5.3%, MR-47 2.0%, D14 2.0%, MR-67 1.3%, D10 (pay the rest) 0.7%, MR-56 0.7% |
| S | 16,348 | 74.3% | 201,881 | 300 | 0 | 100% | 0 | D3 96.0%, D18 4.0% |
| Short | 16,185 | 73.6% | 134,172 | 300 | 93.3% | 6.7% | 0 | MR-04 75.3%, MR-47 10.7%, deleted balance 3.3%, MR-22 2.0%, D10 2.0%, D15 2.0%, D7 1.3%, MR-01 1.3%, MR-28, D14, D18 (0.7% each) |
| R | 15,489 | 70.4% | 182,681 | 300 | 1.3% | 98.7% | 0 | D3 92.7%, D18 4.7%, D10, MR-28, D15, MR-30 (0.7% each) |
| Due | 13,319 | 60.5% | 105,595 | 300 | 54.0% | 46.0% | 0 | D10 43.3%, MR-24 33.3%, MR-61 14.7%, MR-47 4.0%, D10 (pay the rest) 2.7%, MR-30 1.3%, MR-18 0.7% |
| P | 12,255 | 55.7% | 45,897 | 300 | 100% | 0 | 0 | MR-03 82.0%, MR-67 13.3%, MR-56 4.7% |
| SaveNow | 9,369 | 42.6% | 55,691 | 300 | 93.3% | 6.7% | 0 | MR-22 67.3%, MR-57 22.7%, D10 2.7%, MR-67 2.0%, legacy 1.3%, D18, D3 take-out, deleted balance, D14, D16, MR-18 (0.7% each) |
| SaveHeld | 9,291 | 42.2% | 55,755 | 300 | 96.0% | 4.0% | 0 | as SaveNow (MR-22 71.3%, MR-57 21.3%) |
| Rcv | 9,289 | 42.2% | 31,617 | 300 | 100% | 0 | 0 | pre-setup history 50.7%, MR-67 36.0%, MR-18 10.0%, MR-30 1.3%, MR-47 1.3%, MR-07 0.7% |
| Ahead | 8,929 | 40.6% | 38,396 | 300 | 98.7% | 1.3% | 0 | MR-04 73.3%, MR-47 14.0%, MR-67 8.0%, MR-56 2.7%, D14 1.3%, MR-07 0.7% |
| Exp | 6,229 | 28.3% | 17,822 | 300 | 98.0% | 2.0% | 0 | MR-67 66.0%, MR-56 18.0%, MR-47 8.7%, MR-18 5.3%, D10 1.3%, D14 0.7% |
| SaveM | 4,853 | 22.1% | 25,527 | 300 | 100% | 0 | 0 | MR-22 55.3%, MR-54 41.3%, pre-setup history 2.0%, MR-57 1.3% |
| C | 3,487 | 15.8% | 23,257 | 300 | 27.3% | 72.7% | 0 | D15 (MR-29, MR-33) 72.7%, Apple Pay re-import 18.0%, MR-28 9.3% |
| LB | 2,292 | 10.4% | 13,467 | 300 | 0 | 100% | 0 | §10 legacy 99.3%, D14 0.7% |
| U | 457 | 2.1% | 1,622 | 180 | 0 | 100% | 0 | D14 (MR-14) 100% |

† The remaining "unclassified" samples were each shrunk and read by hand:
- L #151: a card purchase dated a later day is in Due. This is item c4 in §4.3, now tagged `laterDated`.
- B #16: a pay tick entered after a balance, for that day's occurrence. This is D7 for ticks, now tagged `d7`.

**Where the app has no figure** (not counted as failures):
- P, DueBeforeP and Ahead: 111,464 moments, when no pay is still to come this month;
- most: 103,762 moments, when `affordCheck` gives no answer (MR-23).

The app has no H, cash series or run-out day, so those are never compared.

### 3.3 Other sub-checks

| Property / check | Fail | Rate | Sampled | Causes in the sample, with a shrunk example (seed 20261216, index) |
|---|---|---|---|---|
| P3 checkH (app numbers) | 17,802 | 80.9% | 300 | MR-04 88.0%, MR-47 7.3%, D14 3.3%, deleted balance 0.7%, MR-67 0.7%. #10 is tagged MR-04 but is really MR-70: autopay rent taken on Feb 23 is still in the app's DueBeforeP (gap −182,720) |
| P3 most = max(0, min(L, A)) | 17,657 | 80.3% | 300 | MR-40 98.0% (#0: 323,357 vs 323,380), D10 1.3%, D14 0.7% |
| P3 checkM (app numbers) | 7,145 | 32.5% | 300 | D3 after a month end 42.7%, MR-24 33.3%, D7 14.7%, D18 2.7%, deleted balance 1.3%, D14 1.3%, and 0.7% each for MR-18, MR-07, legacy, MR-28, re-import and delete |
| P3 add-then-delete leaves no trace | 3,132 | 14.2% | 210 | **A deleted Update balance** 100%. #130: opening balance 822,928, a balance typed, then deleted. The app's B falls to 0 (the deleted correction also takes the opening one with it) |
| P3 todayLeft ≤ min(L, A) | 85 | 0.4% | 27 | D7 29.6% + MR-07 family 37.0%, MR-09 14.8%, D16 / MR-69 11.1%, D10 3.7%, deleted balance 3.7%. #1415: a 28,956 refund while short is spendable in full (MR-09) |
| P4 bank ≥ 0 | 6,441 | 44.9% | 300 | MR-04 / D13 92.0%, D14 8.0%. #170: the bank reaches −565,444 on Feb 1 after spending the app's amount every day |
| P4 committed at month end | 72 | 0.5% | 72 | MR-04 / D13 94.4%, D14 4.2%, legacy 1.4% |
| P5 no shortfall shown | 6,494 | 29.5% | 300 | MR-05 / MR-03 85.3%, legacy 7.3%, MR-28 2.0%, D10 2.0%, D15 2.0%, MR-01 0.7%, D14 0.7% |
| P5 positive while short | 5,509 | 25.0% | 300 | MR-05 / MR-03 75.3%, legacy 9.3%, D10 4.0%, D14 4.0%, MR-28 2.0%, D15 2.0%, MR-67 1.3%, MR-01 1.3%, D7 0.7% |
| P6 partner | 6 | 0.03% | 6 | MR-15 100%. #15280: a partner card purchase ordered by its purchase time against a card payment |
| P7 day+0 | 12,633 | 71.2% | 300 | MR-21 100%. #0: trying a spend for a later day leaves today's point at 196,840; entering it shows 114,681 |
| P7 graphShown | 101 | 0.6% | 101 | MR-60 / MR-21 |
| P7 a later day (day+1 … day+16) | 160 field failures | ≤ 0.2% each | all | MR-21 (day+1: 39, day+2: 26, day+4: 22, day+3: 20, the rest ≤ 13) |
| P8 verdict@todayLeft+1 | 12,341 | 56.1% | 300 | MR-23 (no answer) 74.0%, MR-40 22.0% |
| P8 verdict@most | 12,166 | 55.3% | 300 | MR-40 76.7%, MR-23 22.7% |
| P8 verdict@most+1 | 9,893 | 45.0% | 300 | MR-40 72.0%, MR-23 18.7%, legacy 2.7%, MR-67 2.0% |
| P8 verdict@todayLeft | 5,416 | 24.6% | 300 | MR-40 89.3%, D15 3.3% |

## 4. Classification

### 4.1 (a) App bugs against approved rules

**Filed MRs:**

| MR | Rule | Seen in (share of the field's sample) |
|---|---|---|
| MR-03 | D1 | P 82%, DueBeforeP 19%, A 24%; P5 |
| MR-04 | D2 (with D13) | Short 75%, Ahead 73%, A 23%; P3 checkH 88%; P4 92% |
| MR-05 / MR-23 | plain | P5 75–85%; P8 no answer 19–74% |
| MR-07 (pay variant unfiled) | plain | A tick of last month's occurrence made this month is dated in the ended month. Rcv #325: a Feb 29 pay ticked Mar 2 is income in neither month. P3 todayLeft |
| MR-09 | plain | P3 todayLeft #1415 |
| MR-15 | plain | P6, 6 scenarios |
| MR-18 | D11 | Rcv 10%, Exp 5%, B 4%. #63: pay ticked by Quick add and by the partner counts twice |
| MR-21, MR-60 | plain | P7 |
| MR-22 | D9 | SaveM 55%, SaveNow 67%, A 39%, L 24% |
| MR-24 | D8 | B 32%, Due 33%, DueBeforeP 20%; P3 checkM 33% |
| MR-28 | D17 + ruling | B 8%, C 9%. #92: a card "set" of 28,434 raises the app's B by 28,434 |
| MR-30 | plain | Next month's occurrence paid early in the last days of a month is dated on its due day. #60: a Dec 3 pay ticked Nov 29 is not in B on Nov 29 |
| MR-40 | plain | most 91%; P3 most 98%; P8 |
| MR-47 | plain | Now also bills and A/Short/Ahead (7–14%). #171: Water [29, 31] in Feb 2028 is due twice; the app counts it once |
| MR-54 | plain | SaveM 41% (3-decimal currencies) |
| MR-56 | plain | Exp 18%, P 5% |
| MR-57 | D9 | SaveNow 23% |
| MR-61 | plain | Due 15% (later-dated spending missing from Due) |
| MR-67 | D1 | Exp 66%, Rcv 36%, P 13% |
| MR-70 | plain | DueBeforeP 31%. #10: autopay rent taken at midnight is still in DueBeforeP |
| MR-01 / MR-06 | D6 | A balance typed on an autopay day without the D6 question. #195: the model subtracts the 393,925 rent after the balance, while the app counts it from midnight (see c3) |

**Not filed yet (proposed MRs):**

| Proposed | Rule | Evidence |
|---|---|---|
| **Pay and bills before the first day of use are counted** | Ruling "history" (README §3) | Rcv 51%, DueBeforeP 17%. #150: a direct deposit dated before setup gives Rcv 183,500 (model 0). #172: an autopay on Feb 1, setup Feb 5: DueBeforeP 519,491 (model 0). #263: SaveM 19,400 funded by pre-setup pay |
| **Deleting an Update balance also loses the balance it replaced** | Add-then-delete leaves no trace | P3 addThenDelete 14.2% of scenarios. #50: opening balance 35,182, a balance typed and then deleted. The app's B becomes 0 |
| **Apple Pay re-delivered after the 2-minute window counts twice** | Principle 4, §2.3 | C 18%, B and L 5%. #790: one 11,481 purchase delivered again 135 min later. The app's C is 22,962 (`functions/applePay.js` only dedupes within 120 s) |

### 4.2 (b) Rules not built yet

| Rule | What the run shows |
|---|---|
| D3 | Nearly every R and S mismatch: R 93% and S 96% of the sample, after a month end. Also L 25% and P3 checkM 43%. Take-outs (MR-12): SaveNow 0.7% |
| D7 | B 15%, L 7%, P3 checkM 15%, P3 todayLeft 30% (MR-25, MR-13). C #221: a card purchase dated before a card "set" but entered after it. The ruling says it is not in the set until answered; the app treats it as in it |
| D10 | Due 43%, L 17%, DueBeforeP 5%, A 3% (MR-08). Bills and pay entered by Quick add, a receipt, Apple Pay or with another amount are not linked to their occurrence. #190: an "amount varies" Water bill paid 10,067 of 16,482 stays due |
| D13 | P4, together with MR-04 |
| D14 | U 100% (457 scenarios), P4 8%, P5 4% (MR-14) |
| D15 | C 73%, B 17%, L 7% (MR-29, MR-33). #80: a card payment of 117,988 with nothing owed is ignored by the app |
| D16 | P3 todayLeft 11%; SaveNow 0.7% (MR-69) |
| D18 | R 5%, S 4%, P3 checkM 3% (MR-34). #71: setSavings 443,143 makes the app's B 0 |
| §10 legacy | LB 99% (2,292 scenarios), P5 7–9%, P8 3%, SaveNow 1% |

### 4.3 (c) Suspected model or README problems

No failure in this run shows the model contradicting the README as it is written:
- P1 holds on all 22,000 scenarios (2,090,977 checks).
- Every hand-shrunk P2 example read for this report (more than 60) is explained by a class (a) or (b) cause.

The items below are places where the model makes a choice the README doesn't spell out, and where that choice decides a failure. Each needs a ruling. All examples use seed 20261216.

| # | Model choice (`model.ts`, marked AMBIGUITY) | Shrunk example | Effect | Needs |
|---|---|---|---|---|
| c1 | **Legacy months: corrections, the opening balance included, join the legacy result**, so a positive month becomes protected savings. §10 says "a positive *result* is protected savings", and §3's result(m) excludes corrections. But §10 also says "every existing Savings figure stays exactly as the user sees it now", and the app's Savings today does include them | #196 (P5 noShortfall), KRW, no events. Setup Oct 23 2027 with 42,804,957; rolloverFrom 2027-11; one car loan of 97,046 on the 30th, unpaid. On Dec 1 at 23:59 the model has S = 42,804,957, LB = 0 (not the update month), DueBeforeP 291,138 and **A = −291,138 (short)**. The app shows no number | A legacy user whose whole balance became "savings" under the old rule is shown as short on bills from the month after the update. Under the literal §10 reading, the opening correction would be R and A would be 42,513,819 | A ruling on whether legacy-month corrections join the legacy savings, and whether this consequence after LB ends is intended |
| c2 | **D14 does not apply before rolloverFrom**: an automatic-only legacy month becomes legacy savings, not U | #36 (P5 todayPositive), JPY, no events. Setup Dec 31 2026, rolloverFrom 2027-02; direct deposits of 280,149 every two weeks and nothing typed in January. On Feb 14 at 23:59 the model has S = 1,190,736 (January's three deposits included), LB = 0 from the Feb 14 payday, and A = −75,181. The app has B 630,438 (it drops January) and shows 191,317 | Here A is the same either way (U isn't cash either), but S vs U and the Savings screen differ | A ruling for §10 + D14 |
| c3 | **An automatic item due on the day of an unanswered Update balance**: a direct deposit is taken as already in the balance, an autopay as not yet. This is D7's cautious default applied to D6 | #195 (P2 B), USD, 1 event. Opening −80,094; autopay rent 393,925 on Jun 19; balance 49,213 typed Jun 19 at 12:48. Model B −344,712 vs app 49,213. Also #41, #284, and P5 #213 | Large B, L and A gaps whenever the D6 answer is missing. The generator always writes it; only a shrunk scenario drops it | D6 should say what holds until the question is answered |
| c4 | **A card purchase dated a later day is in Due and in cash(t)**, like bank spending | #151 (P2 L), KWD, 1 event. A card purchase of 21,569 dated Jan 6 2027, entered Dec 29. On Dec 30 the model has Due 21,569 and L −76,288; the app has Due 0 and L −54,719 | Due and L in 4,302 scenarios with later-dated card purchases | §2.3 says "later-dated spending is in Due"; confirm that it covers card purchases (the reviewer's open point) |
| c5 | **Card D7**: only a purchase defaults to "not in the set". A refund or payment to the card defaults to "already in the set" (cautious for money in) | None isolated. 553 scenarios have a card entry entered after a "set" but dated before it. C #221 is a purchase, which the ruling covers | Not seen to decide any failure | A ruling for refunds and payments |
| c6 | **Card refunds and payments dated before card tracking** (model AMBIGUITY 1 and 2) | Not generated any more. The ruling says card payments before tracking do not exist, and card refunds are generated only after first card use | None | Nothing now; keep in mind if the generator changes |

The model owner's other open choices were seen in the run but decided no failure that could not be explained otherwise:
- the D18 netting of Behind;
- which balance a D7 answer refers to;
- the LB "what is left of the legacy savings" reading;
- `editTemplate` days only on monthly items.

### 4.4 (d) Harness problems, fixed in this run

| # | Problem | Effect before the fix | Fix |
|---|---|---|---|
| d1 | The generator paid the card before card tracking began, and kept pre-tracking card purchases owed on the real card. The ruling says those payments do not exist and the purchases were paid from the bank | False B, L and A gaps: a payment of 192,595 the model booked as older debt and the app ignored. Saved as `P2_L_preTrackingCard` and `P8_verdict@most+1_preTrackingCard` (removed) | `gen.ts`: no card payment before 2026-12-01. The real bank pays a pre-tracking card purchase on its day. Generated scenarios with pre-tracking card payments: 0 of 22,000 (1,143 still have pre-tracking card purchases, as the ruling covers) |
| d2 | Take-outs above the savings D9 allows. The generator's estimate used today's goal for earlier months; counted automatic-only months, whose result is U, as kept; ignored older card balance paid and card "sets", which lower a month's result; and counted this month's saving in infeasible budgets | 46 of 2,242 take-outs (2.1%) in scenarios 0–1,499 were above max(S, 0) + SaveHeld at their moment | All four fixed in `gen.ts`. Now 27 of 2,210 (1.2%). The rest is a known limit (§6) |
| d3 | The shrinker could make a take-out impossible by dropping the move or income it came from | Misleading shrunk examples, for example `P2_S_takeoutBeyondSavings` #561 (a take-out of 38,363 with no savings), which was removed | `shrink(…, valid)` and `takeoutsBeyondSavings` (`properties.ts`). A candidate with more impossible take-outs than the original is rejected |
| d4 | The adapter saved a jar move dated a later day at its exact minute, while the model and README §2.2–2.3 count a dated entry for its whole day | False S, L and A gaps at moments earlier that day. #112: a 28,230 move dated Aug 24 at 09:05, read at 00:05 | `appMomentOf`: saved at the start of its day |
| d5 | Save mode deduplicated on the cause of the **unshrunk** scenario. With about 100 events that is almost always "partner duplicate tick", so each worker shrank about one failure per sub-check | Little variety in `found/`. P2 was already at the 40-file cap with old tags | A per-sub-check sample (`SAVE_SHRINKS` = 6, or `MONEY_CAUSE_SAMPLE`), tagged after shrinking. The cap is now 80 per property |
| d6 | `causeOf` tags were too coarse | 29% of the L sample and 35% of the Due sample were "unclassified"; MR-47 was searched for only on pay; `editTemplate` was blamed whenever the edit was present | New tags: pre-setup history, MR-70, MR-47 on bills, MR-30, MR-07, D10, MR-01, MR-09, D7 for ticks by due day. Later money is now checked before the card tags. `editTemplate` is blamed only for the figures the template shows. The 3-decimal check comes first. Unclassified is now ≤ 4.7% of any field's sample, and every remaining case was read by hand |
| d7 | The `found/` files carried the old tags | Misleading todo texts | Every file was retagged with the new `causeOf`, and renamed. Eleven duplicates were removed, along with the three artifacts of d1 and d3 (copies in the scratchpad) |

The P1 inline M and H without U and LB, the action the model owner asked for, had already been fixed by the harness owner: P1 uses the model's `checkH`.

## 5. Coverage of the reviewer's gaps (scenarios hitting each, of 22,000)

| Gap in the oracle review | Now |
|---|---|
| Later-dated entries never generated | Spend 13,088; card spend 4,302; refund 2,445; move 4,412; take-out 2,811; card payment 2,493; bill tick 4,203; pay the rest 411 |
| §10 legacy never exercised | 3,312 legacy budgets: moves before the update 2,386; update inside the horizon 2,472; legacy for the whole horizon 840 |
| D14 automatic-only months never happen | 2,359: with no balance after 1,623; confirmed by a later balance 736 |
| D7 "No", D6 answers on balance days, balance typos | D7 asked 12,736: yes 12,209, no 5,428, unanswered 5,344. Direct deposit on a balance day 10,164. Typos 5,297, fixed later 5,295 |
| Income entered ahead can't be ticked | Entered ahead 8,971; confirmed 7,238: late 1,390, another amount 1,178 |
| Paying the rest | 3,550 |
| Take-outs only from moves | Take-outs 13,389; beyond what was moved 3,966 |
| Partner conflicts | Same-amount duplicates 4,184; different amounts 3,208, answered 2,255; synced days late 18,379; card entry after a "set" but dated before it 553. **Still a gap:** partners in another time zone |
| At most 2 pay sources; direct deposit variations | 3 sources 1,331. Direct deposit ticked by hand 3,373; another amount 2,289 (ticked 1,245); skipped 1,422; missing with no skip 1,464 |
| Only spending deleted | Deleted: spend 15,479; income 5,834; refund 5,247; move 5,238; goal 5,556; balance 7,082; pay tick 4,395; bill tick 3,759; take-out 3,228; card payment 1,821; card spend 1,803 |
| Verdict edges never checked | P8 checks the verdict at today's left, +1, most and most + 1 (121,388 checks) |
| Entry methods are labels only | Parsed amounts with a sub-unit remainder 15,156 (3 decimals 5,406). Apple Pay re-import within 2 min 6,105, later 5,880; imports across days 13,660 |
| Template edits, yearly items, time zones, currency | Edits: amount 1,923, day 823. **Still gaps:** yearly items, time-zone moves (MR-59), currency relabelling (types.ts can't express them) |
| Irregular income | **Still a gap:** only one-off income; no irregular repeating pay |
| Card before tracking; future card payments | Pre-tracking card payments: 0 (they don't exist, by the ruling). Card payments dated later: 2,493 |
| Minor harness issues (feasibleBudget, [1,1]) | Fixed by the harness owner |
| P1 check H a tautology | Fixed: an independent checkH. 0 failures in 2,090,977 checks |

## 6. The found/ regression set

The set now holds **175 files**: P2 80 (at the cap), P3 27, P4 5, P5 17, P6 1, P7 17, P8 28. `tests/moneyFound.test.mts` replays them all in about 2 s. All 175 still fail, so each shows as a todo naming its MR.

By suspected cause:

| Count | Cause |
|---|---|
| 16 | MR-21 |
| 14 | MR-14 |
| 11 | MR-08 / D10 |
| 9 each | MR-67, MR-25 / D7 |
| 8 each | deleted balance, MR-29, MR-28 |
| 7 | §10 legacy |
| 6 | MR-40 |
| 5 each | MR-47, MR-22 |
| 4 each | Apple Pay re-import, MR-56, MR-34, MR-30, MR-18, MR-04 |
| 3 each | pre-setup history, MR-69, MR-24, MR-23, MR-08 (pay the rest), MR-07, MR-03, MR-01, D3 |
| 1–2 each | the rest |

The first 20,000-scenario run produced 1,968 shrunk candidates and wrote 85 new files. The rerun after the tag refinements produced 1,972 and wrote 4 more.

## 7. Known limits

- **Cause shares are estimates.**
  - They come from the first 15 failing scenarios of each sub-check, per worker and zone.
  - They are read from shrunk scenarios. The shrinker keeps the *simplest* way the field still fails, so first-month causes (MR-22, MR-04, MR-03) are favoured over later causes in the same scenario.
  - Failure counts and rates are exact.
- **1.2% of generated take-outs** are still above the savings D9 allows at their moment. The generator never asks the model, so it can't know them exactly. The shrinker no longer adds more of them.
- **The app's A** is read from Update balance's "left to spend" (`planCorrection`), since the app has no single "until payday" figure.
- **A direct deposit that never arrives** on an Update balance day is still assumed to be in the balance. This is rare.
- **No feature in the app** (logged as `no-feature:` in the adapter, `APP_NO_FEATURE`): D7, D11 and D15 answers; D18 set amounts above 0; pay the rest; dated jar moves; rolloverFrom. These are stored the closest way the app allows.
