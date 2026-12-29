# Release readiness: money calculations (round 2)

[← Money rules](README.md) · [Validation report](validation-report.md) · [Big runs](runs-r2.md) · [Reconciliation](reconciliation.md) · [Bug register](bugs.md)

**Report stage, 2026-12-21.** Nothing was committed, staged, stashed or deployed by this work. Every number below comes from the last frozen run (iteration 2, `/private/tmp/claude-501/s/765621734997/scratchpad/final/it2/results.md` and its outputs). Earlier runs are listed only as history in [runs-r2.md](runs-r2.md) §11.

> **After the freeze: stage fix-3 (2026-12-21).** Code changed after every result on this page was measured, so the working tree **no longer matches** the freeze `008f20c6…`. fix-3 built P-10 (approved 2026-12-21), fixed the MR-34 group (a "set savings" amount saved as a fixed difference: deleting a move made before it created money to spend), and added a permanent test for G7. See [fixlog-fix3.md](fixlog-fix3.md). The results below belong to the freeze. They must be measured again on a new freeze before they describe the current code.

> **Release blocker found and fixed: MR-84 (2026-12-21).** A budget kept by the released app showed, until its migration's writes were read back, a number that was neither the released app's nor the migrated one: every open while the live database rules refused the migration, and the open that migrated. On a phone: "−46,100.00 · Short until Jan 1", then 1,093.28 a day on the next open. Every figure now reads the budget's balances anchored in memory from the first render (README §10.7). Startup replay of 282 legacy-budget opens: 7 changing figures before, 0 after. See [fixlog-MR84.md](fixlog-MR84.md). The database-rules emulator suite (`npm run test:rules`, Java 21) runs here: 26 / 26 pass.


> **Round 3 Part A (2026-12-21).** The user's decisions P-1, P-2, P-11, P-12, P-13 and P-14 are built in the app and both calculators ([fixlog-round3A.md](fixlog-round3A.md)); P-12 ends the R-6 disagreement. The rules file gained `sameDayChanged` (deploy is the user's). The figures on this page are still those of the freeze `008f20c6…`; the final validation reruns on one new frozen version after Parts B and C.
---

## FINAL CODE VERSION AND THE SIX CHECKS

### The code version every result belongs to

| Item | Value |
|---|---|
| **Freeze hash** | **`008f20c6da16963ecb1fecf26e2166caca88beb44e98dec547e2a0ffaa501780`** (sha256 of the manifest) |
| **Manifest** | `/private/tmp/claude-501/s/765621734997/scratchpad/final/it2/FREEZE-manifest.txt`: 665 lines `<sha256>  <path>`. It covers `src/`, `tests/` (both reference models, every found, oracles and customers-found file, and `found/fixed.json`), `scripts/`, `functions/`, `app.json`, `tsconfig.json`, `package.json`, `package-lock.json`, `babel.config.js`, `index.ts` and `App.tsx`. `docs/` is not covered. |
| **git HEAD at the freeze** | `035155f472d0f27e872eac3cea5471c91e6d1a93`, plus uncommitted changes |
| **Diff hash** | sha256 of `git diff HEAD` at the freeze = **`66efc300ae9f5c41bb5bd35626973d242728206f6c2cd2ba05cf088a6c894259`**. There were also 11 untracked files; their per-file sha256 list hashes to `b995fc0340c6ddcd9e59bfc9ef591b551fc88a18aace4e8110198e027eea8373`. |
| **git HEAD now** | **`e6de588257d1eda8af6ee3b93cef4b2e8ce17195`** ("update", 2026-12-19 07:54 −1000, the user's own commit). It **commits exactly the frozen tree** (every manifest file except the git-ignored `functions/.env.vectorfi-888`, which is unchanged). The working tree has no changes outside `docs/money-rules/` (the report stage's own edits; corrected by the independent audit, 2026-12-21). |
| Re-checked by the report stage, 2026-12-21 | The working tree's manifest hashes to `008f20c6…ffaa501780`, and `git status --porcelain` prints 0 lines for every path the manifest covers (the report stage's `docs/money-rules/` edits are uncommitted; corrected by the independent audit, 2026-12-21) |
| `finalChecks.ts codeVersion` | `9994e27b87f4fb6d445472e1d71afc920cf17a04` (577 files) |
| `run.ts codeFingerprint` | `749d734e50818b07` |
| Where the suites ran | A frozen copy, `…/final/it2/code`, whose manifest also hashes to the freeze hash. After every suite and each run, the working tree and the copy were both hashed and both equalled the freeze (`hashchecks.txt`: 7 entries, 2026-12-19 02:24 to 2026-12-21 07:39). The same held at the start of classification (2026-12-21 07:15, `manifest-tree-D.txt` and `manifest-copy-D.txt`). |

The six checks ran on this one version, and so did suites 1–4 and both big runs. Nothing ran on a live tree while code was changing. The pre-freeze Run A and the stopped Run B are void, as is iteration 1 ([runs-r2.md](runs-r2.md) §11).

### The user's six items

Commands, run from the frozen copy (`s2/run.sh`):
- `node --no-warnings --import ./tests/ts-loader.mjs --test tests/finalChecks.test.mts`. Result: **7 tests, 7 pass, 0 fail**.
- `node --no-warnings --import ./tests/ts-loader.mjs tests/money/finalChecks.ts run --out s2/run --count 1000 --jobs 10`, then `… summary --out s2/run` and `… inventory`.
  - Seeds 20261216 and 762764649, each run in New York, Auckland, Honolulu and UTC, 1,000 per seed and zone: **8,000 scenarios**.
  - 33 min 53 s, 0 harness errors.

The same items are measured by properties P7, P9, P10 and P11 in Run A (seed 20261216, 110,000 budgets) and Run B (seed 762764649, 100,000 budgets).

| # | Item | Where measured | Denominator (checks made) | Pass | Fail |
|---|---|---|---|---|---|
| 1 | **Reconciliation is idempotent** | six-checks **C-1** | **329,875** | 329,875 | **0** |
| | | C-1 sub-checks: rederive 110,752; readOnly 110,752; retype 43,345; retypeTwice 43,345; retypeB 13,654; retypeMigrate 6,827; processRepeat 800; freshProcess 400 | (sum) | all | 0 in each |
| | | **P9** rerun + rerunNumbers + idempotent + interrupted, Run A | 100,610 | 100,610 | **0** |
| | | the same, Run B | 91,692 | 91,692 | **0** |
| 2 | **Repeated migrations never change financial results** | six-checks **C-2** | **263,438** | 263,438 | **0** |
| | | C-2 sub-checks: dailyReplay 118,752; afterReload 102,203; twiceReplay 17,978; interrupted 7,044; thrice 2,348; twoPhones 2,348; P9 version 4,255; P9 rerun 1,907; P9 rerunNumbers 1,907; P9 idempotent 1,174; P9 interrupted 2,348; P9 entries 1,174 | (sum) | all | 0 in each |
| | | **P9** rerun / rerunNumbers / idempotent / interrupted, Run A | 25,603 / 25,603 / 16,468 / 32,936 | all | **0 / 0 / 0 / 0** |
| | | the same, Run B | 23,451 / 23,451 / 14,930 / 29,860 | all | **0 / 0 / 0 / 0** |
| 3 | **Multiple balance updates within the same month work** | six-checks **C-3** | **596,403** | 596,403 | **0** |
| | | C-3 sub-checks: balanceB 41,487; balanceBMulti 26,424; pastDays 92,572; steps 26,424; migrateAfter 52,848; synthBalanceB 86,443; synthPastDays 110,521; synthSteps 82,014; synthMigrate 77,670 | (sum) | all | 0 in each |
| | | **P7 frozen** (past days stay fixed across a later balance), Run A / Run B | 484,450 / 440,130 | all | **0 / 0** |
| | | customers C3:B + C3:C + C8:B + C8:C (main run) | 1,660,714 | 1,660,714 | **0** |
| 4 | **Same-day Yes/No answers persist correctly** | six-checks **C-4** | **483,530** | 483,526 | **4** |
| | | C-4 sub-checks: stored 6,518 (**1 fail**); persist 5,525; reload 160,614; restart 160,614; storeFormat 8,000; flip 96,928 (**2 fail**); changeLater 41,448; P11 B 3,883 (**1 fail**) | (sum) | | 4 |
| | | **P11 B**, Run A | 53,726 | 53,718 | **8** |
| | | **P11 B**, Run B | 48,730 | 48,724 | **6** |
| 5 | **Historical entries cannot incorrectly alter a reconciled balance** | six-checks **C-5** | **593,879** | 593,879 | **0** |
| | | C-5 sub-checks: synthB 100,494; synthBeforeTyped 117,918; synthAddB 70,238; synthLegit 303,482; P10 B 1,747 | (sum) | all | 0 in each |
| | | **P10 B**, Run A | 24,964 | 24,950 | **14** |
| | | **P10 B**, Run B | 22,500 | 22,488 | **12** |
| 6 | **All newly discovered failures become permanent tests** | six-checks **C-6** (`finalChecks.ts inventory`) | **435** records: 353 found files, 8 oracles-found, 13 customers-found, 61 named findings | 435 | **0** (records without a permanent test: none) |
| | | By status | 303 locked (fixed, must pass), 50 open (README gaps, replayed as todo), 4 todo, 78 active | | |
| | | New failures in this final run | 0 NEW items | | |
| (D24) | The graph: a dragged day never moves earlier days | **P7 before**, Run A / Run B; customers **graphDragD24**, main / fresh | 1,065,812 / 964,713; 84,470 / 3,537 | all | **0** |

**What the remaining failures in items 4 and 5 are.** None is an app bug under the approved rules. Each is a point the README does not settle, and each is saved as a permanent test.
- **C-4, 4 checks in 2 scenarios:**
  - seed 762764649 #50469, Honolulu (C4.stored 1, C4.flip 2): **P-3 with D11** (G-d11Settled). A twice-monthly pay falls on Feb 28 and Feb 29, 2028. Two people tick Feb 28, and D10 links the typed tick to Feb 29, so Feb 29's "Yes" is never asked and never stored. Todo test: "P-3 with D11 at a balance" in `tests/regressionsSixChecks.test.mts`.
  - seed 762764649 #75024, UTC (P11 B 1): **G-payTickAhead**. A partner's pay tick dated the day before its day reaches the budget after a balance that answered "No". The app keeps the pay expected, which understates. Saved as found `P11_B_d19-partnerPayTickAheadNo.json` and the todo test "G-payTickAhead with D19 No".
- **P11 B, 8 + 6:**
  - P-3 with D11: 11. Run A #5391 NY and AKL, 24824, 30139, 41702, 67071, 79346, 88620; Run B #5646, 30415, 76619.
  - G-payTickAhead: 2 (#70319 HNL, #75024 UTC).
  - PROPOSED **P-13**: 1 (#10750 NY, D19 Yes, then skip, then tick; the app understates).
- **P10 B, 14 + 12:**
  - PROPOSED **P-10**: 25. A direct deposit's early tick is deleted after a balance, and B rises by the pay on its day (app and model 1).
  - class D / P-1: 1 (#89152, 1,116 USD minor units).

The per-scenario list, with currency and amount, is in [runs-r2.md](runs-r2.md) §2.1.

**A gap in item 6 found by the report stage:** root cause **G7** (README gap; Run A 1,617 and Run B 1,528 failing scenario-subchecks of P7 `dayD` / `after`) has **no open found file and no todo test**. The locked files `P7_dayD_graphDraggedDay.json` and `P7_after_graphDraggedDay.json` are earlier examples that were fixed (seed 20261216 #27), not G7. C-6 does not see the gap, because it counts saved files and named finding ids, and G7 is neither. The smallest G7 examples are Run A #38624 (New York, 0 events, KWD) and Run B #8991 (New York, 0 events, USD) ([runs-r2-examples.md](runs-r2-examples.md)). Saving one as an open found file needs an edit under `tests/`, which this docs-only stage may not make. It is listed as a next step. The other root causes without a file of their own are harness items (preMigration; the adapter's goal-change delete) or are covered by their class's file: G-enteredAhead (cardPayment) by the class D / P-1 file `P10_delta_d22Add.json`.

The other suites on the same version:

| Suite | Command | Denominator | Pass | Fail |
|---|---|---|---|---|
| Type check | `npx tsc --noEmit` | whole project | clean | 0 errors |
| Unit and regression tests | `npm test` | 1,129 tests | 1,058 | **0** (71 todo) |
| Strict regressions | `REGRESSION_STRICT=1 node --test tests/regressions*.test.mts` (23 files) | 281 tests | 268 | 13 (exactly the 13 todos: Card 1, Customers 1, FinalFix 9, SixChecks 2) |
| Found-file replay, strict | `MONEY_STRICT=1 … tests/moneyFound.test.mts` | 355 tests (353 files + 2 meta) | 306 | 49 (the 49 open files; **0 of 303 locked files fail**) |
| Translations | `node scripts/verify-i18n-consistency.js` | 10 locales × 929 keys | 10 | 0 |
| Cloud Functions unit tests | `cd functions && npm test` | 50 tests | 50 | 0 |
| Reference models against each other | `MONEY_ORACLE_SCENARIOS=10000 MONEY_SEED=762764649 … moneyOracles.test.mts` | 137,984 check moments | 137,779 | 205 field disagreements in 6 scenarios (R-6 / P-12 ×5, same-day share order ×1) |
| | the same with `MONEY_SEED=20261216` | 137,922 | 137,892 | 30 in 2 scenarios (R-6 / P-12 ×1, R-4 ×1) |
| Customer outcomes, main | 1,200 customers × 12/24/36 months, 4 zones, seed 20261217 | 803,957 customer-days | see [validation-report.md](validation-report.md) §5 | 98,882 failed checks, all rule questions Q1–Q5, V1, B5/RQ-6 or the H1 harness threshold |
| Customer outcomes, fresh | 100 customers × 12 months, seed 20261218 | 36,556 customer-days | | 4,174 failed checks, all Q1–Q5 |

---

## VERIFIED FUNCTIONALITY

Each claim below is backed by a test or run on the frozen version above, with its exact denominator. "0 / n" means 0 failures in n checks.

**Money is exact and conserved**
1. **Integer money.** Every reference figure is a whole number of minor units: P1 `integers` 0 / 1,523,675 (Run A) and 0 / 1,382,275 (Run B). The thresholds are one minor unit.
2. **No money created or destroyed, for up to 36 months, in 4 zones and 8 currencies with 0, 2 and 3 decimals.** The app's bank figure B and card figure C equal the customer's real money at every customer-day: C3:B 0 / 803,957 and C3:C 0 / 803,957. They also hold at every month end, C8:B 0 / 26,400 and C8:C 0 / 26,400. Month turns: C3:monthTurnB 0 / 26,359, monthTurnC 0 / 26,359, monthDelta 0 / 25,200. The fresh seed gives C3:B/C 0 / 36,556 and C8:B/C 0 / 1,200.
3. **The two balance checks hold.**
   - Checks M and H on the app's own figures: P3 `checkM`, `checkH` 0 / 1,523,675 (A) and 0 / 1,382,275 (B).
   - The same for customers: C7:checkM, C7:checkH 0 / 803,957.
   - In model 1, every P1 sub-check is 0 (A 1,523,675 each, B 1,382,275 each).

**The daily number and the user's view**

4. **Following Today never overdraws a feasible customer:** C1:neverOverdrawn 0 / 452,769.
5. **Today is never above either limit.**
   - Today ≤ min(L, A): P3 `todayLeft` 0 / 1,483,431 (A) and 0 / 1,344,026 (B).
   - The same for customers: C4:todayWithinA and C4:todayWithinL 0 / 624,758 each.
   - most = max(0, min(L, A)): P3 `most` 0 / 1,523,675 (A); C7:most 0 / 803,957.
6. **Spending exactly what Today shows keeps every deadline funded** (feasible budgets):
   - P4 `B` 0 / 4,419,614 (A).
   - Run B has 1 failure in 4,009,245 checks: #59655, a check moment before the budget's migration, which is a harness item.
7. **How Today adds up:**
   - C7:howTodayAddsUp 0 / 799,716;
   - howLinesAddUp 0 / 799,716;
   - howNoResidualLine 0 / 3,233,193;
   - howInBank 0 / 388,677;
   - howCard 0 / 366,410;
   - howTodayIsToday 0 / 624,758.
8. **The graph (D24, the user's report):** a dragged day never moves today or an earlier day.
   - P7 `before` 0 / 1,065,812 (A) and 0 / 964,713 (B).
   - `dragToday` 0 / 2,990,367 and 0 / 2,734,270.
   - Customers: graphDragD24 0 / 84,470 (main) and 0 / 3,537 (fresh); graphToday 0 / 624,758; graphPredictsTomorrow 0 / 122,844.
   - Regression tests "D24 (E80)" and "D24 with a payday and short days in range" pass, in `tests/regressionsDecisions.test.mts`, 38 of 38 strict.

**The user's decisions D19 to D24**

9. **Balances and reconciliation (D22).** The correction is worked out each time it is read and is never stored:
   - C-1 0 / 329,875;
   - C-5 0 / 593,879;
   - P3 `balanceB` (Update balance gives B = X) 0 / 617,211 (A) and 0 / 560,229 (B).
10. **Several balances in a month:** C-3 0 / 596,403; P7 `frozen` 0 / 484,450 and 0 / 440,130.
11. **Migration of existing customer data (D20, §10):**
    - C-2 0 / 263,438.
    - P9 rerun, rerunNumbers, idempotent and interrupted are 0 in both runs; P9 `version` 0 / 58,539 (A) and 0 / 53,311 (B); P9 `entries` 0 / 16,468 and 0 / 14,930.
    - The regression tests "D20 (E72)" and "D20 point 8" pass.
    - The migration writes only fields that are absent. No amount, date, answer or category of an existing entry changes: P9 `entries` and C-2 byte-for-byte checks.
12. **Same-day answers (D19):**
    - C-4: 483,526 of 483,530 pass, and the 4 failures are README gaps (see above).
    - C4.reload 0 / 160,614, C4.restart 0 / 160,614 (the answer read back by a partner's phone), C4.persist 0 / 5,525, C4.storeFormat 0 / 8,000.
    - The tests "D19 (E70 cases Y, N, U1, U2)" and "D19 (E71)" pass.
13. **Card refunds, payments above the debt and card credits (D21):**
    - The tests "D21 (E73)", "D21 point 3" and "D21 point 6 (MR-33)" pass.
    - P3 `cardPayToday` 0 / 90,810 (A) and 0 / 82,272 (B).
    - A credit is never bank cash: MR-69's test.
    - The customer audit's card figure equals the card's real balance every day: C3:C, see item 2.
14. **Future bill protection (D23)** for weekly, biweekly, twice-monthly, monthly and irregular pay: the tests "D23 (E75)" to "D23 (E79)" pass. P4 `B` is under item 6.
15. **Entering a purchase another way gives the same numbers.**
    - P6 `quickAdd` and `receipt` 0 / 839,276 each (A).
    - `applePay` and `partner` 2 / 839,276 each (A, D-older) and 15 / 763,164 each (B, D-older).
    - Of the 11 failures of the previous run, 7 are fixed by D21. The 4 that remain (D-older) wait for the user.
16. **Shared budgets:**
    - partner ticks count once (MR-18's test);
    - partner and second-phone reads of the same data agree: C4.restart 0 / 160,614;
    - two phones migrating at once write the same: C2.twoPhones 0 / 2,348.
17. **Apple Pay:**
    - an import bought on a balance's day before it, answered Yes, counts once (BR-3, MR-75, active test);
    - an import entered by Apple Pay gives the same numbers as the same purchase typed by hand, except in D-older (P6 `applePay`, item 15);
    - an Apple Pay purchase made after a balance on its own day is after it, whatever the answer (triage-2 R8, active test).
    - Two open found files involve a re-imported Apple Pay purchase: `P5_noShortfall_applePayReimport.json` and `P8_verdict@most_applePayReimport.json`, filed "unfiled" (see REMAINING LIMITATIONS 12).
    - The server side is not tested here; see UNTESTED INTEGRATIONS.
18. **Time zones:**
    - Honolulu, Auckland, New York and UTC in the six checks (2,000 scenarios each);
    - Run B (25,000 each) and the customer audit (480 / 240 / 240 / 240 customers);
    - the regression test "time zones: D19, D22, D23 and D24 figures are the same in Honolulu, Auckland, New York and UTC" passes.
    - No failure class depends on the zone ([runs-r2.md](runs-r2.md) §4).

**Bugs and regressions**

19. **Every one of the 72 audited bugs (MR-01 to MR-72) and the 11 found in this round (MR-73 to MR-83) has an active regression test that passes in strict mode.** That includes MR-64, finished (its "bill settled lower" half: active, in regressionsDecisions), and MR-28, whose test is active, with its premise stated as legacy (§8.5).
20. **Every failure the frameworks found is a permanent test:** C-6 435 / 435. Fixed found files are locked in `found/fixed.json` (304 entries), and 0 of the 303 locked files fail.
21. **The build checks are clean:** tsc clean; npm test 0 failures in 1,129 tests; translations in sync (10 × 929 keys); Cloud Functions unit tests 50 / 50.

---

## REMAINING LIMITATIONS

1. **The app and reference model 1 still differ in many budgets, each for a known, recorded reason.** Run A: P2 fails in 23,306 of 110,000 budgets (603,981 of 33,520,850 checks). Run B: 21,099 of 100,000 (553,316 of 30,410,050).
   - Every failure is a README gap or PROPOSED reading awaiting the user, or a harness item. None is an app bug under the approved rules ([runs-r2.md](runs-r2.md) §5).
   - The largest groups in Run A, as failing scenario-subchecks:
     - preMigration (harness): 36,754;
     - P-1 (class D, an entry's time within its day): 32,937;
     - P-1 with D19 for card payments entered ahead: 14,037;
     - A.4.10: 13,451;
     - typed ticks with another amount: 12,214;
     - P-2 (class F, the month of a late tick): 12,017.
2. **Overstated versus understated money.** Of all failed checks:
   - Run A: 355,626 overstate spendable money, 316,629 understate it, and 200 are neither.
   - Run B: 320,638 overstate, 294,527 understate, 216 neither.
   - Customers (main run): 58,322 / 32,841 / 7,719.
   - Each overstating cause is an open README item. Until the user rules, the app keeps its current reading, which is the cautious one wherever the README points both ways (README §8.5).
3. **Shortfall not shown in some infeasible budgets (P5).**
   - Run A: 658 of 110,000 budgets (2,669 of 1,396,528 checks). Run B: 567 of 100,000.
   - All overstate. Their causes, as failing scenario-subchecks:
     - Run A: G-samePersonDuplicateTick (P-3/P-7) 337; preMigration (harness) 272; P-1 224 + 39; v1BalanceEmulation (G-legacyUnpaid) 172; P-2 55; G-d11Settled 54; G-heldLater 46.
     - Run B: G-samePersonDuplicateTick 483; P-2 343; legacy month (other) 100; P-1 97 + 2; v1BalanceEmulation 16; G-heldLater 4.
     - Smallest example: Run A #21663, 2 events (a pay tick made later on a balance's day, P-1).
4. **The graph's dragged day (G7).** P7 `dayD` fails 1,556 / 218,139 (A) and 1,471 / 198,151 (B); P7 `after` fails 110 / 1,829,073 and 95 / 1,659,321. The days before the dragged day never move.
   - The dragged day: when an overspend is covered by this month's held saving and A is exactly 0, it shows "nothing left" (0) where the property expects below zero.
   - G7 is not decided.
5. **The customer audit's rule outcomes** (all agree with the README as written; they are questions for the user):
   - Q1: the saving shown as held is not what a month keeps. C2:heldSavingKept fails 9,808 / 16,632 month ends with a goal.
   - Q2: irregular earners get no daily amount on most days.
   - Q3: the month of a late tick. It drives every C4 and C5 overstatement.
   - Q4: amount-varies bills (closed 2026-12-24: the real amount once known).
   - Q5: legacy savings above what the bank can spare. 68 customers, 2,227 failed checks (C1:dayEndCovered 870, C4:billsBeforeNextPay 1,357); max / median / p95 4,445.08 / 642.52 / 2,606.61 USD. Across all causes, C1:dayEndCovered fails 1,174 / 452,769 customer-days (97 of 679 customers): Q5 870, Q3 195, Q1 63, Q4 36, V1 10.
   - V1: varying bills above their schedule.
   - B5/RQ-6: which shortfall How Today shows.
6. **Reference-model independence.** About ten model-2 readings were aligned with model 1 after the two disagreed (oracle review). Each is backed by README text, but on those points the two models agreeing is not independent evidence.
   - Two latent differences are not exercised by any generator: the occurrence window (only quarterly or yearly pay, which nothing generates) and the order of same-day balances by moment against entry time.
7. **Coverage gaps of the generators:**
   - quarterly and yearly **pay** (D23 point 5 says supported; no test);
   - template edits, skips, partner conflicts, card sets and set-savings in the customer audit (the property framework covers them);
   - edits of entries inside a version-1 balance before the migration (`MONEY_GEN_PENDING`).
8. **Monetary errors are recorded in minor units with all currencies mixed** in the property runs. Only the customer audit converts to US dollars.
9. **The 13-month horizon cap (D23 point 4).** A yearly deficit beyond the cap is not caught. This is the reviewers' bound (A.7.8), not the user's.
10. **Repeating items store their start as a moment.** A template's day can shift on a phone in another time zone. MR-59 fixed entries only.
11. **Mixed app versions in a shared budget** (P-8, not approved). A partner on the released app writes corrections as differences and reads legacy savings as cash until both phones update.
12. **Three open found files have no README item named** (their reason is "unfiled"): `P5_noShortfall_applePayReimport.json`, `P8_verdict@most_applePayReimport.json` and `P8_verdict@most_delete.json`.
    - They come from round 1's triage and are replayed as todos (`MONEY_STRICT=1` fails them).
    - The final runs' classifier places every failing category under a named root cause ([runs-r2.md](runs-r2.md) §5), but these three files were not re-attributed one by one.
    - The final run's suite-1 notes (`final/it2/results.md` §1) attribute them to P-7 (a typed purchase matching an Apple Pay import).
13. **G7 has no saved example** (see the note under the six items above): the README gap is recorded in triage-1 §3/§4 and in this page, but no open found file or todo test replays it.

---

## UNRESOLVED DECISIONS

None of these is built. Each one's current behavior is the app's reading, the cautious one where the README points both ways. Each is saved as a found file and/or a todo test, and the README section is given.

**PROPOSED rules (README §8.5), awaiting the user**

| Id | Question | Current behavior | Evidence in the final runs |
|---|---|---|---|
| P-1 (class D) | The moment within its day of an entry typed for another day | Purchase at the start of the day; refund, then payment at the end | Run A 32,937 + 224 scenario-subchecks; Run B 28,784 + 106 |
| P-2 (class F) | The month of a late tick not inside a balance | The day it was entered (app); the due day (models) | A 12,017; B 16,800; P9 `history` |
| P-3 | A typed entry matching an already settled occurrence: ask "Is this the Rent you already ticked?" | Counted as a new entry (spending), linked by D10 | G-samePersonDuplicateTick A 6,329, B 3,473; P-3 with D11 A 6,985, B 10,972 |
| P-4 | Also ask about late pay and overdue bills at a balance | Not asked | – |
| P-5 | Horizon with no repeating pay | **Decided 2026-12-21, built in round 3 Part B**: a planning period (today ⊕ 1 month, or the optional expected income day if later), A over it, a projected gap after it on Plan; see README §8.5 P-5 | regressionsRound3B 9/9; open P7_after_planningPeriodSlide-r3b (1) |
| P-6 | "Part of it was older debt" | All or nothing | – |
| P-7 | A typed purchase matching an Apple Pay import | Both count | with P-3 |
| P-8 | A notice to partners still on version 1 | None | P5/P8 `v1PhoneBalance` found files |
| P-9 | No "skip" on the D19 question | The question can be left open (asked again on each opening) | customers B3 |
| P-10 | A direct deposit whose early tick is deleted | **Approved 2026-12-21 and built in fix-3** (in question from its day); the frozen runs had B rising by the pay | P10 B: 13 (A) + 12 (B) on the frozen code |
| P-11 | A pay due on a balance's day whose earlier tick is deleted | "In question" (app and model 1) | six-checks |
| P-12 (R-6) | A part-paid bill on a version-1 balance's day in a legacy month | The rest leaves B after the balance (app = model 1; model 2 differs) | 229 + 6 oracle disagreements in 8 scenarios of 20,000 |
| P-13 | An item answered Yes, then skipped (then ticked) | The skip withdraws the Yes; a later bill tick lowers B | P11 B #10750 |
| P-14 | A card payment that becomes "extra" after it was entered | Stays a credit, no new question | – |

**Readings awaiting the user's review** (README Appendix A, A.1 to A.8):
- A.1.1 to A.1.19, A.2.1 to A.2.5, A.3.1 to A.3.4, A.4.1 to A.4.11, A.5 and A.7.1 to A.7.11.
- A.8 lists this round's model readings (R-1 to R-6, o1-R1 to o1-R6) and changes (t1-1 to t1-5, cf1-1), and the documentation gaps the oracle review found. It was added by this stage, as A.3.5 requires.
- **A.4.10** in particular: a card payment dated before card tracking. It is all of P3's `cardPayL` failures (13,451 in A, 12,426 in B).

**Rule questions from the customer audit** ([customer-outcomes.md](customer-outcomes.md) §10):

| Id | Question |
|---|---|
| Q1 | Should a month keep exactly what Savings showed as held at its close? |
| Q2 | Irregular income: keep the strict 13-month rule, or let people state a typical income (P-5)? | **Answered by P-5 (2026-12-21).**
| Q3 | Is a pay or bill ticked after its day money of its own day (models) or of the day it was ticked (app)? |
| Q4 | Once a varying bill's real amount is known, does it replace the scheduled amount in the saving cap and in Due? **Closed 2026-12-24: yes, the real amount** (app unchanged; models r4-7, r4-8) |
| Q5 | Should legacy savings at the update be only what the bank can spare after the bills before the next payday? |
| RQ-6 (B5) | When the month is over and money until payday is short too, which shortfall do Today and How Today show: the deeper of Short and the over-by beyond the saving (app), or min(A, L) (D4 read literally)? Todo test CUST-12 |

**README gaps found by the triage stages** (each saved as an open found file):

| Gap | What is undecided | Current behavior |
|---|---|---|
| G-heldLater | Spending entered ahead for a balance's day, left unanswered, then a later balance: still held (D19 point 4), or inside the later balance (D7/D22)? | Inside the later balance |
| G-d11Settled | A typed entry for an occurrence the other person already ticked. This is P-3 with D11 | Linked to the next occurrence |
| G-d11Shown | A second person ticks an occurrence already shown ticked, with another amount | The app has no way to take the second amount |
| G-d11Rest | The other person pays no more than the rest of a part-paid bill: the rest, or the same payment? | Adds up (the rest) |
| G-aheadTick | A bill's payment typed ahead for a balance's day: settled before K, or entered ahead and asked? | Asked (cautious) |
| G-payTickAhead | Pay ticked before its day | Expected until its day (cautious) |
| G-restAhead | A payment of an overdue bill's rest, typed for a later day | The paid-ahead part stays due on the payment's day |
| G-legacyUnpaid (R6) | A legacy bill left unpaid before a version-1 balance of the same month | The released app's figure |
| G-D19NoThenD7 | Answered No at one balance, then "already in" a later one | The newest balance's answer |
| Same-day share order | Which of two pays on one day comes first in the cumulative rounding of saving shares (1 minor unit) | The app's order |
| G7 | What the dragged day shows when the overspend is covered by this month's held saving | "Nothing left" (0) |
| D-older | The order within a day once a payment's extra was answered "older debt" | Depends on the entry method (todo) |
| M3 (b) for entries | How a version-1 balance reads an entry made ahead for its day | The released app's reading |
| R-4 | A pay tick, then a "didn't come" skip of the same occurrence | The tick counts (model 2); model 1 lets the skip win |

**Class D, F and G** of the old validation report are P-1, P-2 and P-3 above.

**The §10 / D20 migration needs the user's confirmation before release.** The migration is idempotent and preserves history (C-2 0 / 263,438). At the update, though, it changes what some existing customers see. Each change is required by a decision, and each is shown, never silent (README §10.5):
1. Legacy savings no longer count as cash until payday (LB = 0). On the day of the update, A and today's amount can fall by up to the legacy savings. Q5, in the customer audit: 68 of the 1,200 customers, 2,227 failed checks, median 642.52 and max 4,445.08 USD.
2. A card payment above what was owed, never answered, becomes a card credit.
3. Readings recorded by M3 in the current month are asked about once.
4. D1, D3, D13, D19 and D23 apply from the update on.

The rules-version Firebase fields must be deployed first. Until they are, every budget stays on the legacy rule.

---

## UNTESTED INTEGRATIONS

Everything above was tested in Node against the app's own calculation functions. The rendered screens, devices, servers and stores were not exercised. None of the following was run or deployed by this work.

1. **Firebase (Realtime Database) security rules and the emulator rule tests.**
   - `tests/rules/rules.emulator.mjs` exists but was not run here: it needs the Firebase emulator.
   - The new fields have not been deployed or tested against the real database: `budgetPlan/rolloverFrom`, `rulesVersion`, `legacy` and `currency`; `transactions/…/savedAt` (server time), `localDate`, `balanceAnchor`, `sameDayIn`, `inBalance`, `cardExcess`, `cardPastAt`, `balanceSteps` anchors and `tickChosenAt` (README §11).
   - Real Firestore or Database writes, offline queues and two phones writing at once were simulated only (C2.twoPhones and C4.restart read the data the way a phone reads it from the database).
2. **Deployed Cloud Functions, Apple Pay included.**
   - The `functions/` unit tests pass (50 / 50) locally.
   - The deployed functions were not exercised: the Apple Pay import (`functions/applePay.js`), dedupe by purchase time, `purchasedAt`, the `day` in the ask link, and the AI Quick add amount decimals (MR-55's AI half needs the functions deploy).
   - The Apple Pay App Intent (v2) is not built.
3. **RevenueCat** (subscriptions, the paywall, restore purchases): not part of this validation.
4. **Notifications:** push and local reminders (bill reminders, payday, "short until"), their scheduling and their text on a device. Their amounts come from the tested functions (MR-05, MR-71, MR-72 tests), but delivery was not tested.
5. **The iOS widget** (`widgets/`): its figures come from the same functions (MR-69), but the widget extension, its timeline and its refresh were not run.
6. **Real devices and builds:** no iOS or Android build, device run or screen test was made. How Today, the calendar and the graph were checked through `tests/money/toApp.ts`, which calls the screens' functions, not the rendered screens.
7. **Locales needing human review.** The 9 non-English versions of these strings have not been reviewed by a person:
   - Added in this round:
     - `home.same_day_question` ("Already in this balance?", stage fix-balance);
     - `home.tick_conflict_question` ("Two amounts were entered for {{name}}. Which is right?", stage triage-3).
   - From round 1, still unreviewed:
     - `add_transaction.amount_varies`;
     - `common.yes`, `common.no`;
     - `home.in_balance_question`, `home.is_this_bill`, `home.catch_up_undo_over`, `home.catch_up_undo_short`;
     - `how.runs_out`;
     - `notify.bill_overdue`, `notify.bill_overdue_title`, `notify.short_until`;
     - `savings.set_title`, `savings.set_desc`, `savings.set_confirm`, `savings.this_month_of`;
     - `spent.planned`;
     - `export.transfers`, `export.net`.
   - (`cell.short`, listed in round 1, is no longer in `en.json`.)
   - The card-question strings `home.card_excess_question`, `home.card_excess_older` and `home.card_credit` predate this round, and their review status is not recorded.
8. **Real bank data:** none was used. Customers and budgets are generated.

**Round 3 Part B (2026-12-21, after the final freeze):** P-5 built (README §8.5). The code no longer matches freeze `008f20c6…`; the final validation must run on a new freeze. Needs the user: deploy the database rule for `expectedIncomeOn` (until then the expected date cannot be saved and the app plans one month ahead).

- **Round 3 Part D2 (2026-12-21):** the legacy-balance decision built (M3 (a), step M5, rules version 3); 3 open findings MR-85 to MR-87 as todo tests. See [fixlog-round3D2.md](fixlog-round3D2.md).
- **Round 3 Part D3b (2026-12-21):** MR-88 fixed (the user's decision: spending entered ahead for a released-app balance's day lowers B); the early-pay one-day bound pinned; both calculators let the person's own answer decide over a released-app reading (r3-26/27) and order bank entries by what the app is told (r3-28/29, #771); MR-85 #1974 classified as a harness item. Open: **MR-90** (real data: the update reads 1.1.1's one-off income entered ahead as still expected, so a later released-app balance's anchor is too low by it; recommended fix in fixlog-round3D3b.md) and **MR-89** (a question for the user: D20 or P-2 for the month of a late tick made in the released app). See [fixlog-round3D3b.md](fixlog-round3D3b.md).
- **Round 3 Part D3c (2026-12-22):** MR-89 and MR-90 fixed by the user's decisions (the released app's late ticks count in the month the money moved; its one-off income entered ahead and dated before the update's day is received on its date) in the app and both calculators; the adapter and both calculators no longer replay a confirmation of one-off income made before the update (1.1.1 had none), which resolves MR-85 #1974 and the #225/#691 pre-update todos. New open finding **MR-91** (#1995: a legacy month's unpaid bills and part-paid rests that a later released-app balance holds are taken out of B again at the month's end, 69.73 USD; todo). See [fixlog-round3D3c.md](fixlog-round3D3c.md).
- **Round 3 Part D3d (2026-12-22):** MR-91 fixed (savings.carryOf, legacy branch): a legacy month's unpaid bills and part-paid rests due before the month's newest balance are inside it and no longer leave B again at the month's end. App = both models on #1995 (B −160,382 from Apr 1 2027). Details: [fixlog-round3D3d.md](fixlog-round3D3d.md). The freeze of round 2 no longer matches the tree.
- **Round 3 Part D4 (2026-12-22):** graph verification. All 57 P7 checks that failed before D4 verified one by one against the month-plus-bill-deadlines rule ([graph-verification.md](graph-verification.md)): 50 justified (preview = Today with the purchase recorded), 7 app bug MR-93 (fixed). MR-92 found by the new forecast check (fixed). P7 strengthened (preview = recorded purchase, forecast = Today, a day ≤ A); 10 permanent graph tests. Details: [fixlog-round3D4.md](fixlog-round3D4.md).
