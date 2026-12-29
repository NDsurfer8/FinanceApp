# Validation report: Budget Geek money rules (round 2, final)

[← Money rules](README.md) · [Release readiness](release-readiness.md) · [Big runs](runs-r2.md) · [Reconciliation](reconciliation.md) · [Customer outcomes](customer-outcomes.md) · [Test changes](test-changes.md) · [Model changes](model-changes.md)

**Report stage, 2026-12-21.**
- **Branch:** `calculation-running-fixes`. Nothing was committed, staged or deployed by this work.
- **Final code:** freeze `008f20c6…ffaa501780`, which the user's commit `e6de588` records exactly.
- **Where the numbers come from:** every number on this page is from the last frozen run (`/private/tmp/claude-501/s/765621734997/scratchpad/final/it2/results.md` and its outputs). The round-1 report this page replaces, the pre-freeze Run A, the stopped Run B and iteration 1 appear only in §15 (HISTORY).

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


## 0. Summary

- **The six items the user named** were measured on the one frozen version:
  - reconciliation idempotent: 0 failures in 329,875 checks;
  - repeated migrations: 0 / 263,438;
  - several balances in a month: 0 / 596,403;
  - same-day answers persist: 4 / 483,530, two README gaps, both saved as todo tests;
  - historical entries against a reconciled balance: 0 / 593,879;
  - every new failure a permanent test: 435 / 435 records. One gap is outside C-6's count: root cause G7 has no saved example (release-readiness, first section).
  - In the big runs: P9 rerun, rerunNumbers, idempotent and interrupted have 0 failures in 192,302 checks; P11 B has 14 / 102,456; P10 B has 26 / 47,464. Every one of those failures is an open README item.
- **The original 110,000 budgets (Run A, seed 20261216) and 100,000 fresh ones (Run B, seed 762764649)** ran on the frozen version in New York, Auckland, Honolulu and UTC, with **0 harness errors** ([runs-r2.md](runs-r2.md)).
  - These are 0 in both runs: P1 (model self-check); P7 `before` (D24) and `frozen`; the P9 idempotency checks; every P3 invariant except the A.4.10 probe and 3 class-D add-then-delete scenarios.
  - **No new failure class was found.** Every remaining failure is (i) a README gap or a PROPOSED reading awaiting the user, or (ii) a harness item. None is an app bug under the approved rules.
- **All 72 audited bugs and the 11 found this round (MR-73 to MR-83) are fixed.** Each has an active regression test that passes with `REGRESSION_STRICT=1`.
  - MR-64 is finished.
  - MR-28's test is active, with its premise stated as legacy (README §8.5).
- **More bugs found by the frameworks this round:** big runs BR-1 to BR-6 (5 app bugs and 1 harness bug); six-checks SC-1 to SC-6; customer audit CUST-1 to CUST-12 and CF1/CF2; triage R1 to R10. All are fixed except the README gaps listed in [reconciliation.md](reconciliation.md).
- **The two reference calculators** disagree on 235 fields in 8 of 20,000 scenarios, in three known causes, each recorded as a reading for the user: R-6 = PROPOSED P-12; R-4; same-day share order (§6).
  - They agree on all 142,000 customer moments.
- **The checks are clean:** tsc clean; `npm test` 1,129 tests, 0 failures (71 todo); translations in sync; functions 50 / 50.
- **Overstated versus understated spending,** in failed checks:
  - Run A: 355,626 over / 316,629 under / 200 neither;
  - Run B: 320,638 / 294,527 / 216;
  - customers: 58,322 / 32,841 / 7,719.

## 1. The framework

Everything lives in `tests/money/`. It checks the app against the rules page (README.md, rules version 2), never against itself.

| Part | File | What it does |
|---|---|---|
| Contract | `types.ts` | The event and scenario shapes shared by the generator, both models and the adapter (contract stage R2: D19 answers, edits, version-1 phones, migrations, intervals) |
| Generator | `gen.ts` | A whole budget from a seed and index: every pay rhythm, bills, card use, refunds, partners, Apple Pay, typos, late and early ticks, balances (several a month, some typed wrong), D19, D21 and D7 answers, deletes and edits, savings moves, legacy budgets with migrations, and 0-, 2- and 3-decimal currencies. Generator fixes G1–G3 in stage fix-1 |
| Oracle 1 | `model.ts` | The reference ledger, written from the README only, in integer minor units. It never imports app code. `tests/moneyModel.test.mts` holds its hand-worked tests |
| Oracle 2 | `model2.ts` | A second, independent ledger: a day-by-day simulation, not a replay. `tests/moneyModel2Examples.test.mts` has 32 hand-worked tests; `tests/moneyOracles.test.mts` compares the two field by field |
| Adapter | `toApp.ts` | Saves the same events the way each screen saves them, then reads every number back from the app's own functions: `monthFigures`, `planCorrection`, `monthMoney`, `graphDays`, `affordCheck`, the calendar's `dayReader`, the migration steps |
| Properties | `properties.ts` | P1–P11 ([runs-r2.md](runs-r2.md) §1) |
| Runner | `run.ts` | Worker threads, checkpointed and resumable (`MONEY_RUN_DIR`), main time zone and split (`MONEY_TZ`, `MONEY_TZ_SPLIT`), exact denominators, a cause tag per failure, shrinking and saving |
| Shrinker | `shrink.ts` | Cuts a failing scenario to the fewest events and check days that still fail |
| Six checks | `finalChecks.ts`, `tests/finalChecks.test.mts` | The user's six items C-1 to C-6, with sub-checks, counted per check (release-readiness, first section) |
| Customer audit | `customer.ts`, `tests/customerOutcomes.test.mts` | Simulated customers living 12–36 months and spending exactly what Today shows, checked against the auditor's own ledger (C1–C9) |
| Replays | `found/` (353 files, locked in `found/fixed.json` when fixed: 304 entries), `found/oracles/` (8), `customers-found/` (13) | Every failure ever found, replayed forever by `tests/moneyFound.test.mts` and named regression tests. An open file is a todo naming its README item; `MONEY_STRICT=1` fails it |
| Regression tests | `tests/regressions`, `regressions1..8`, `regressionsFound`, `regressionsDecisions`, `regressionsBalance`, `regressionsCard`, `regressionsResidue`, `regressionsTriage1..3`, `regressionsCustomers`, `regressionsCustomerFix`, `regressionsCustomerFix2`, `regressionsBigRuns`, `regressionsSixChecks`, `regressionsFinalFix` (23 files, 281 tests) | One named test per bug and per finding. Expected values are worked by hand from the README. A new test starts failing in strict mode and becomes active when its fix lands |

## 2. Coverage

Counts of budgets that hit each item (`money coverage` in `A.txt` and `B.txt`): Run A of 110,000, then Run B of 100,000. These are the items the user asked to include.

| Area | Item | Run A | Run B |
|---|---|---|---|
| Existing customer data (D20) | legacy budget migrated within the horizon | 12,256 | 11,225 |
| | migration run again / twice again | 12,256 / 6,107 | 11,225 / 5,626 |
| | migrated mid-month / at a month's start | 8,183 / 8,285 | 7,449 / 7,481 |
| | version-1 balances | 12,718 | 11,615 |
| | balance from a version-1 phone after the migration | 3,560 | 3,276 |
| | new budget rerun | 7,240 | 6,600 |
| Shared budgets | partner entries | 100,923 | 91,733 |
| | partner entries arriving days late | 92,131 | 83,698 |
| | duplicate ticks, same / different amounts | 20,903 / 15,944 | 19,164 / 14,598 |
| | partner tick of an asked item | 7,070 | 6,296 |
| Apple Pay | Apple Pay entries | 104,687 | 95,119 |
| | across days | 68,473 | 62,492 |
| | re-imported within 2 minutes / later | 30,132 / 29,577 | 27,129 / 27,204 |
| | tick of an asked item by Apple Pay | 4,769 | 4,255 |
| Refunds and cards (D21) | refund before / after a payment | 18,283 / 13,831 | 16,330 / 12,564 |
| | refund beyond what was owed | 15,739 | 14,131 |
| | card credit | 30,360 | 27,467 |
| | payment above the verified debt: credit / older debt / unanswered | 19,633 / 6,726 / 17,494 | 17,744 / 6,173 / 15,894 |
| | payment while in credit | 7,884 | 7,043 |
| Same-day answers (D19) | bill Yes / No / unanswered | 5,578 / 19,933 / 7,860 | 5,017 / 18,001 / 7,041 |
| | pay Yes / No / unanswered | 5,267 / 3,725 / 2,337 | 4,748 / 3,391 / 2,170 |
| | direct deposit Yes / No / unanswered | 12,540 / 1,743 / 4,280 | 11,515 / 1,584 / 3,679 |
| | autopay Yes / No / unanswered | 14,056 / 1,184 / 4,737 | 12,877 / 1,022 / 4,217 |
| | later tick of an asked item | 30,768 | 27,959 |
| | asked again the same day | 1,790 | 1,685 |
| | deliberately wrong answers | 6,386 | 5,835 |
| Earlier entries after a balance (D22) | delete after a balance: spend / income / tick bill / tick pay / card payment / card spend / refund | 9,095 / 1,769 / 597 / 683 / 294 / 266 / 786 | 8,139 / 1,690 / 562 / 617 / 218 / 265 / 725 |
| | duplicate deleted after a balance | 13,581 | 12,057 |
| Horizon (D23) | income weekly / biweekly / twice-monthly / monthly / irregular / several | 12,020 / 25,129 / 22,084 / 26,488 / 8,827 / 15,452 | 10,914 / 22,629 / 20,053 / 24,126 / 8,104 / 14,174 |
| | a monthly bill larger than the pay, per rhythm (weekly … irregular) | 2,901 / 5,807 / 5,149 / 6,352 / 8,265 / 3,685 | 2,547 / 5,253 / 4,744 / 5,736 / 7,600 / 3,326 |
| Multi-month sequences | budgets of 1 / 2 / 3 / 4 months | 27,454 / 27,133 / 27,848 / 27,565 | 24,858 / 25,143 / 25,073 / 24,926 |
| Currencies | parsed amounts with rounding / with 3 decimals | 75,323 / 27,640 | 68,496 / 25,152 |

The full list of 136 coverage items is in `A.txt` and `B.txt`.

The customer audit adds 1,200 customers over 12, 24 and 36 months: 803,957 customer-days, 853,451 events and 26,400 month ends, in 4 zones and 8 currencies. The six-checks suite adds 8,000 scenarios in the 4 zones.

## 3. The final big runs

Every statistic is in [runs-r2.md](runs-r2.md), with every category in [runs-r2-categories.md](runs-r2-categories.md) and the smallest example of each root cause in [runs-r2-examples.md](runs-r2-examples.md). In brief:

| Property | Run A (110,000): fail / evaluated; failed checks / checks | Run B (100,000): fail / evaluated; failed checks / checks |
|---|---|---|
| P1 | **0** / 110,000; 0 / 13,713,075 | **0** / 100,000; 0 / 12,440,475 |
| P2 | 23,306 / 110,000; 603,981 / 33,520,850 | 21,099 / 100,000; 553,316 / 30,410,050 |
| P3 | 13,452 / 110,000; 34,175 / 13,354,701 | 12,427 / 100,000; 31,561 / 12,122,918 |
| P4 | 8 / 71,564; 8 / 4,599,850 | 3 / 64,986; 3 / 4,172,656 |
| P5 | 658 / 110,000; 2,669 / 1,396,528 | 567 / 100,000; 2,373 / 1,267,582 |
| P6 | 1 / 108,371; 4 / 3,357,104 | 4 / 98,556; 30 / 3,052,656 |
| P7 | 1,602 / 110,000; 1,666 / 6,587,841 | 1,517 / 100,000; 1,566 / 5,996,585 |
| P8 | 4,541 / 110,000; 5,617 / 560,521 | 4,095 / 100,000; 4,985 / 509,823 |
| P9 | 2,932 / 23,708; 5,047 / 250,624 | 2,612 / 21,530; 4,485 / 228,174 |
| P10 | 8,564 / 75,810; 19,280 / 3,803,579 | 7,520 / 68,838; 17,056 / 3,430,329 |
| P11 | 8 / 36,319; 8 / 107,452 | 6 / 33,090; 6 / 97,460 |
| All failed checks | 672,455 / 81,252,125: 355,626 over, 316,629 under, 200 neither | 615,381 / 73,728,708: 320,638 over, 294,527 under, 216 neither |

**The largest root causes, as failing scenario-subchecks (Run A / Run B):**

| Root cause | Run A | Run B | Kind |
|---|---|---|---|
| preMigration | 36,754 | 43,259 | harness |
| P-1, class D | 32,937 | 28,784 | |
| P-1 with D19 for card payments entered ahead | 14,037 | 3,397 | |
| A.4.10 | 13,451 | 12,426 | |
| typed ticks with another amount | 12,214 | 208 | |
| P-2, class F | 12,017 | 16,800 | |
| G-aheadTick | 8,064 | 7,391 | |
| P-3 with D11 | 6,985 | 10,972 | |
| P-3 / P-7 | 6,329 | 3,473 | |
| G-legacyUnpaid (v1 emulation) | 5,262 | 2,209 | |

Each root cause's frequency, failed checks, over / under / neither, max / median / p95 in minor units, severity and smallest example: [runs-r2.md](runs-r2.md) §5.

## 4. The six checks

See the first section of this page and of [release-readiness.md](release-readiness.md). What each sub-check checks, with its README rule, is in `tests/money/finalChecks.ts` (`SUBCHECKS`).

Some sub-checks are informational and not counted: they compare the app with reference model 1, or the released app. All belong to known classes:
- C5.synthModel 1,894 / 572,160 (class D / P-1 and class F);
- P10 delta 1,419 / 269,144;
- P10 modelB 0 / 1,747;
- P11 modelB 0 / 3,883;
- P9 model 0 / 1,907;
- P9 history 362 / 3,522 (210 legacy budgets; class F and the legacy classes).

## 5. Customer outcomes (C1–C9)

The method is the customer audit's ([customer-outcomes.md](customer-outcomes.md) §1). It was rerun on the frozen version:
- Command per shard: `CUSTOMER_TZ=<zone> CUSTOMER_SHARD=k/n CUSTOMER_FROM=0 CUSTOMER_COUNT=<n> CUSTOMER_SEED=<seed> CUSTOMER_RUN_DIR=<dir> node --no-warnings --import ./tests/ts-loader.mjs --test --test-timeout=0 tests/customerOutcomes.test.mts`.
- It ran as 10 processes (New York 4, Honolulu 2, Auckland 2, UTC 2), with 0 harness errors.
- Classified with `final/it2/bin/classify-cust.mts`.

**Main run.** Seed 20261217, 1,200 customers:
- 500 customers × 12 months, 400 × 24 and 300 × 36;
- New York 480, Honolulu 240, Auckland 240, UTC 240.

That makes 803,957 customer-days, 853,451 events, 26,400 month ends and 142,000 model moments (3,124,000 field comparisons).

| Check | What it checks | Checks made | Failed | Customers failing / checked | Over / under / neither | Max / median / p95 (USD) |
|---|---|---|---|---|---|---|
| C1 | feasible obligations covered | 905,538 | 1,174 | 97 / 679 | 1,174 / 0 / 0 | 4,445.08 / 463.04 / 2,357.77 |
| C2 | protected savings protected | 819,389 | 9,808 | 630 / 1,200 | 9,808 / 0 / 0 | 3,779.86 / 318.61 / 961.63 |
| C3 | conservation | 2,516,148 | 24,658 | 68 / 1,200 | 12,676 / 11,982 / 0 | 6,056.93 / 82.19 / 1,460.70 |
| C4 | no future income early | 3,131,000 | 9,546 | 131 / 1,200 | 9,546 / 0 / 0 | 5,873.39 / 254.84 / 3,881.00 |
| C5 | shortfalls detected | 161,956 | 397 | 18 / 588 | 397 / 0 / 0 | 1,402.59 / 131.87 / 608.77 |
| C6 | sustainability | 942,818 | 54 | 6 / 679 | 0 / 54 / 0 | 904.68 / 141.71 / 904.68 |
| C7 | explainability | 13,746,539 | 50,412 | 361 / 1,200 | 22,749 / 20,443 / 7,220 | 6,506.76 / 28.21 / 834.71 |
| C8 | no rounding drift | 79,200 | 752 | 63 / 1,200 | 390 / 362 / 0 | 6,056.93 / 83.02 / 1,460.70 |
| C9 | infeasible budgets told clearly | 488,330 | 2,081 | 46 / 673 | 1,582 / 0 / 499 | 2,502.08 / 28.72 / 492.93 |
| All | | | 98,882 | | 58,322 / 32,841 / 7,719 | |

**The checks that must be 0 are all 0:**

| Area | Sub-check | Failed / checks |
|---|---|---|
| Money conserved | C3:B, C3:C | 0 / 803,957 each |
| | C3:monthTurnB, C3:monthTurnC | 0 / 26,359 each |
| | C3:monthDelta | 0 / 25,200 |
| | C8:B, C8:C | 0 / 26,400 each |
| Never overdrawn | C1:neverOverdrawn | 0 / 452,769 |
| Savings never fall silently | C2:noSilentFall | 0 / 802,757 |
| Today within its limits | C4:todayWithinA, C4:todayWithinL | 0 / 624,758 each |
| Balance checks | C7:checkM, C7:checkH, C7:most | 0 / 803,957 each |
| How Today | C7:howTodayAddsUp, C7:howLinesAddUp | 0 / 799,716 each |
| | C7:howNoResidualLine | 0 / 3,233,193 |
| | C7:howInBank | 0 / 388,677 |
| | C7:howCard | 0 / 366,410 |
| | C7:howTodayIsToday | 0 / 624,758 |
| App against model 1 | C7:appVsModel B, C, Exp, H, P, LB, U | 0 / 142,000 each |
| Graph | C7:graphDragD24 | 0 / 84,470 |
| | C7:graphToday | 0 / 624,758 |
| | C7:graphPredictsTomorrow | 0 / 122,844 |
| Sustainability | C6:days | 0 / 452,769 |
| | C6:zeroDays | 0 / 37,280 |
| Reference models | disagreements | **0** in 142,000 moments |

**Every failure, by cause.** All are known items: rule questions or a harness threshold. None is unattributed.

| Cause | Kind | Failed checks | Customers | Over / under / neither | Max / median / p95 (USD) | Smallest example |
|---|---|---|---|---|---|---|
| Q3 late tick month | rule question | 65,167 | 120 | 37,699 / 24,387 / 3,081 | 6,506.76 / 91.66 / 1,619.20 | #14 C7:appVsModel:Rcv 2027-07-06 |
| Q4 amount-varies amounts | rule question | 21,305 | 264 | 8,341 / 8,428 / 4,536 | 2,357.17 / 12.36 / 90.40 | #103 C7:appVsModel:SaveNow 2027-01-31 |
| Q1 held vs kept saving | rule question | 10,054 | 630 | 9,952 / 0 / 102 | 3,779.86 / 313.13 / 961.63 | #10 C2:heldSavingKept 2027-04-01 |
| Q5 legacy savings above what the bank can spare | rule question | 2,227 | 68 | 2,227 / 0 / 0 | 4,445.08 / 642.52 / 2,606.61 | #176 C1:dayEndCovered 2026-12-17 |
| V1 varying bill above its schedule | not foreseeable | 59 | 4 | 59 / 0 / 0 | 185.16 / 95.73 / 185.16 | #239 C4:billsBeforeNextPay 2028-02-01 |
| B5 / RQ-6 deeper shortfall | rule question | 27 | 2 | 27 / 0 / 0 | 104.40 / 8.86 / 104.40 | #3 C7:howTotalIsMinAL 2027-08-06 (CUST-12) |
| H1 C6 threshold | harness | 26 | 3 | 0 / 26 / 0 | 904.68 / 326.64 / 904.68 | #391 C6:zeroWhileMoneyFree 2027-11-24 |
| Q2 irregular income timing | rule question | 17 | 3 | 17 / 0 / 0 | 781.26 / 603.65 / 781.26 | #1156 C4:billsBeforeNextPay 2027-04-01 |

C1:dayEndCovered fails 1,174 / 452,769: Q5 870, Q3 195, Q1 63, Q4 36, V1 10.

**Fresh run.** Seed 20261218, 100 customers × 12 months: 36,556 customer-days, 37,312 events, 1,200 month ends and 6,500 model moments (143,000 comparisons).

| Check | Failed / checks made |
|---|---|
| C1 | 183 / 35,824 |
| C2 | 430 / 37,150 |
| C3 | 726 / 114,359 |
| C4 | 524 / 130,488 |
| C5 | 35 / 11,018 |
| C6 | 0 / 38,355 |
| C7 | 2,151 / 617,752 |
| C8 | 21 / 3,600 |
| C9 | 104 / 33,152 |
| **All** | **4,174**: 2,927 over / 864 under / 383 neither |

These must-be-0 checks are 0: C3:B and C3:C (0 / 36,556), C8:B and C8:C (0 / 1,200), C2:noSilentFall (0 / 36,456), graphDragD24 (0 / 3,537), and the model disagreements.

The fresh run's failures by cause:

| Cause | Failed checks | Customers | Max / median / p95 (USD) |
|---|---|---|---|
| Q3 | 2,108 | 4 | 5,138.00 / 320.28 / 745.55 |
| Q4 | 1,251 | 28 | 150.13 / 12.93 / 57.32 |
| Q1 | 430 | 47 | 1,088.33 / 343.71 / 864.49 |
| Q2 | 202 | 2 | 4,585.87 / 1,908.86 / 3,851.79 |
| Q5 | 183 | 6 | 2,470.78 / 765.30 / 2,470.78 |

Customer by customer, the main run's 1,200 of 1,200 and the fresh run's 100 of 100 are **identical** to iteration 1 (`cls/cmpcust-*.txt`).

**The audit's B1–B5 and M1.**
- B1 (CUST-1), B2 (CUST-2, CUST-11), B4 (CUST-10) and M1 (CUST-9, a model-2 fix, cf1-1) are fixed.
- B3 was the adapter (customer-fix-1).
- B5 is rule question RQ-6 (CUST-12, todo).

## 6. Disagreements between the two reference calculators

Command: `MONEY_ORACLE_SCENARIOS=10000 MONEY_SEED=<seed> MONEY_ORACLE_PRINT=all node --no-warnings --import ./tests/ts-loader.mjs --test tests/moneyOracles.test.mts`, New York.

| Seed | Scenarios | Check moments | Field disagreements | Scenarios with any |
|---|---|---|---|---|
| 762764649 | 10,000 | 137,984 | 205 | 6 (#749 12, #1403 32, #3101 64, #3740 71, #6328 5, #6421 21) |
| 20261216 | 10,000 | 137,922 | 30 | 2 (#4378 1, #4835 29) |

Every disagreement is listed below, **including where the app agrees with one model.**

| Cause | Disagreements | Scenarios | \|diff\| max / median / p95 (minor units) | App agrees with | Status |
|---|---|---|---|---|---|
| R-6: a bill paid by hand, part-paid before a version-1 balance on its own day, in a legacy month | 229 (B 20, S 42, L 36, A 36, cash 36, most 13, Short 23, R 22, runOut 1) | 6 (762764649 #749, #1403, #3101, #3740, #6421; 20261216 #4835) | 185,290 / 386 / 185,290 | model.ts | **PROPOSED P-12** (README §8.5). Saved as 6 `found/oracles/ORA_R6_*` files; FF-5 active, FF-6 todo |
| R-4: a pay tick, then a "didn't come" skip of the same occurrence | 1 (Rcv) | 1 (20261216 #4378) | 47,227 | model2.ts | open reading R-4 (model-changes.md). `ORA_R4_payTickThenSkip-20261216-4378.json`, FF-6 todo |
| Same-day saving-share order | 5 (SaveNow, SaveHeld, A, most, cash) | 1 (762764649 #6328) | 1 / 1 / 1 | model.ts | README gap "same-day share order". `ORA_shareOrder_samePayDay-762764649-6328.json`, FF-6 todo |

These are the same 235 disagreements, in the same 8 scenarios, as in iteration 1. **No reference model was changed** after the oracle review: `model.ts` and `model2.ts` are byte-identical to iteration 1's freeze.

The customer audit's models agree on every one of its 142,000 moments (main run) and 6,500 moments (fresh run). Its only earlier disagreement, M1 (model 2 counting weekly occurrences before a rhythm's start), was fixed in model 2 under Appendix A.4.1 (cf1-1).

## 7. Performance

| Suite | Wall time |
|---|---|
| Suite 1 (tsc, npm test, strict regressions, found replay, translations, functions) | 1 min 43 s (npm test 82.6 s) |
| Six checks, 8,000 scenarios | 33 min 53 s; 19,503 CPU-s |
| Oracle comparison, 2 × 10,000 scenarios | 2 min 2 s |
| Customer audit | 2 h 12 min (main) + 3 min (fresh) |
| Run A, 110,000 | 4 h 44 min 51 s (17,091 s on 10 threads; 1,509 / 1,514 ms per scenario per core) |
| Run B, 100,000 | 4 h 20 min 35 s (15,635 s; 1,447–1,567 ms) |

The previous 110,000-budget run needed 3,580 ms per scenario per core, with eight properties. The harness stage made the same results faster. Every run is resumable from its checkpoints.

## 8. Remaining risks

1. **Open readings change figures in many budgets.** The PROPOSED rules and README gaps decide 0.6 million failed checks per big run.
   - More of those checks overstate spendable money than understate it (Run A 355,626 against 316,629).
   - Until the user rules, the app keeps its current reading. That is the cautious one wherever the README points both ways, but not in every case: P-1, P-2 and the D11 gaps can overstate either way.
2. **A shortfall not shown** in 658 (A) and 567 (B) infeasible budgets, all from the open items above ([release-readiness.md](release-readiness.md), REMAINING LIMITATIONS 3).
3. **G7:** the dragged day on the graph, when the overspend is covered by the held saving.
4. **The customer rule questions Q1–Q5:**
   - Q1: the saving shown as held is not what the month keeps, at 9,808 of 16,632 month ends with a goal.
   - Q3: the month of a late tick drives every C4 and C5 overstatement.
   - Q5: legacy customers below protected savings after the update.
5. **Reference-model independence:**
   - About ten model-2 readings were aligned with model 1 after a disagreement (§13).
   - Quarterly and yearly pay are untested.
   - The two models' occurrence windows differ in size.
6. **Untested integrations:** Firebase rules and the emulator, deployed functions (Apple Pay), RevenueCat, notifications, the widget, devices ([release-readiness.md](release-readiness.md), UNTESTED INTEGRATIONS).
7. **Deploy order:** the new Firebase fields (§11 of the README) must be deployed before the migration can write them. Until then, every budget stays on the legacy rule.
8. **Repeating items store their start as a moment** (time-zone shift of a template's day; MR-59 fixed entries only).

## 9. Assumptions

1. The README (rules version 2, D1–D24) is the specification. Where it is silent or points both ways, the reviewers' reading that never overstates spendable money is used, and each such reading is listed in README Appendix A for the user's review.
2. Legacy months keep the released app's figures exactly (D20). Branch `main`, commit 53c6481, is "the released app".
3. Days are local calendar days. Entries keep their local date (MR-59).
4. A balance is authoritative at its own moment (D19, D22). Its correction is worked out when read (D22 point 1).
5. The customer audit's customers answer truthfully and forget nothing for good (late entries within 3 days). Wrong answers, forgotten entries and typo balances are covered by the property framework instead.
6. The app's screens are read through `tests/money/toApp.ts`, which calls the functions the screens call, not the rendered screens.
7. Check moments before a budget's migration (preMigration) are a harness artifact: a phone runs the migration when it opens the budget.
8. Errors are measured in minor units (property runs) or converted to US dollars at each persona's rate (customer audit).

## 10. PROPOSED rules and readings awaiting the user

All are listed, with their current behavior and their evidence in these runs, under UNRESOLVED DECISIONS in [release-readiness.md](release-readiness.md):
- PROPOSED P-1 to P-14 (README §8.5);
- Appendix A readings A.1 to A.8. A.8 was added by this stage: this round's model readings and changes, per A.3.5;
- customer rule questions Q1–Q5 and RQ-6 (B5);
- the triage README gaps (G-heldLater, G-d11Settled, G-d11Shown, G-d11Rest, G-aheadTick, G-payTickAhead, G-restAhead, G-legacyUnpaid, G-D19NoThenD7, same-day share order, G7, D-older, M3 (b) for entries, R-4);
- classes D, F and G (= P-1, P-2, P-3);
- the §10 / D20 migration confirmation.

## 11. Translations to review

Two strings were added in this round, both in all 10 locales and both checked by `node scripts/verify-i18n-consistency.js` (10 × 929 keys, 0 issues):
- `home.same_day_question` (stage fix-balance);
- `home.tick_conflict_question` (stage triage-3).

Their non-English versions are **unreviewed**, as are round 1's money strings. The full list is in [release-readiness.md](release-readiness.md), UNTESTED INTEGRATIONS 7.

The non-English text of `home.tick_conflict_question`:
- es "Se anotaron dos importes para {{name}}. ¿Cuál es el correcto?"
- fr "Deux montants ont été saisis pour {{name}}. Lequel est le bon ?"
- de "Für {{name}} wurden zwei Beträge eingetragen. Welcher stimmt?"
- pt "Foram registrados dois valores para {{name}}. Qual está certo?"
- ru "Для «{{name}}» введены две суммы. Какая верная?"
- zh "{{name}} 记录了两个金额。哪个是对的？"
- ja "{{name}}に2つの金額が入力されています。どちらが正しいですか？"
- hi "{{name}} के लिए दो राशियाँ दर्ज की गईं। सही कौन-सी है?"
- ar "أُدخل مبلغان لـ {{name}}. أيهما الصحيح؟"

## 12. Changes to older tests

[test-changes.md](test-changes.md) has every row: **147 rows over 32 files** (38 distinct labels in the File column, because `properties.ts` rows are labelled by property; corrected by the independent audit, 2026-12-21). Each row changes an expected value or a check because an approved decision or rule intentionally changed behavior, and each names that decision.

By the decision cited (rows citing several decisions are counted under their combination):

| Decision | Rows |
|---|---|
| D23 | 35 |
| D21 | 15 |
| D2 | 11 |
| D13 | 9 |
| D20 | 7 |
| D8 | 5 |
| D24 | 5 |
| D15 | 4 |
| §3 | 4 |
| harness | 4 |
| D9 | 3 |
| §6 | 3 |
| D19 + D22 | 2 |
| D1, D3, D12, D19, D22, §4, §5, §10 | 2 each |
| other | 6 |
| each remaining combination | 1 |

The last rows come from the later stages:
- customer-fix-1/2: the adapter's `tick` of an autopay, and the CUST tests activated with their expected values unchanged;
- fix-1: the generator fixes G1–G3 in `gen.ts`, the shrinker's `validFor` in `run.ts`, and C-6's `inventory` also counting `found/oracles/`.

These are harness and activation rows. finish-fixes, six-checks and both freeze iterations added none. No expected value was changed to make production code pass.

## 13. Changes to the reference models, and the oracle review's verdicts

[model-changes.md](model-changes.md) logs **47 change rows**:
- contract 2;
- model 2: m2-1 to m2-22;
- model 1: o1-1 to o1-17;
- triage-1: t1-1 to t1-5;
- customer-fix-1: cf1-1.

It also logs the readings kept without a change: R-1 to R-6 (model 2 and fix-1) and o1-R1 to o1-R6 (model 1).

**No model changed after the oracle review.** finish-fixes, six-checks, fix-1 and both freezes left `model.ts` and `model2.ts` untouched. R-6 was recorded as a reading, not a change.

**The oracle review** (stage oracle-review) compared the Dec 16 baseline of each model with the current one: 47 diff hunks in model.ts and 28 in model2.ts, grouped into 26 logical changes. It checked each against README §3, §4.2, D19–D23, §10, §11, Appendix A and E70–E79, without reading app source. **It reverted nothing.**

| Change | Rule | Verdict |
|---|---|---|
| Quarterly / yearly monthly intervals (o1-1, o1-2, m2-1, m2-2) | D23 point 5; contract R2 | justified |
| A template day edit keeps the interval (o1-3) | D23 point 5; A.4.2 | justified |
| `edit` events: the latest edit sets the amount (o1-4, m2-3); E74 hand check | D22 points 1–2 | justified |
| `edit` added to model 1's META set | D14 | **unlogged** (justified, no figure risk), logged now |
| D19 same-day items (o1-5 to o1-10, m2-4); E70 and E71 hand checks | D19 points 1–5, §11, A.7.1–2 | justified |
| m2-13, m2-15: Yes inside every later balance; the newest asking balance | D19 points 1, 3 | justified |
| m2-16, t1-1: an unanswered same-day bill tick never earlier than the balance | D7, D22 point 1, D19 point 5 | justified (R-5's note was stale; now marked resolved) |
| m2-22: a "No" tick at the later of its moment and the balance | D19 point 6, D7 | justified |
| m2-17: partners' ticks share one answer | D11, D19 point 6 | justified |
| M3 for version-1 balances (o1-5, o1-10, m2-5, m2-8) | §10.2 M3 (a)(b) | justified |
| t1-5: v1Shift (#1566: 2,135.56) | §10.2 M3 (c), §10.5 | justified (README §10.2's framework sentence needed a qualifier; added as a note) |
| Legacy months netted (o1-12, m2-6); E72 | D20 point 3, §10.3 | justified |
| LB retired (o1-13, m2-7) | D20 point 4 | justified |
| First-day-of-use not applied to legacy months (o1-11, m2-12) | §10.3, A.1.2 | justified |
| t1-3: the rest of a part-paid legacy bill counts as paid (#1620) | §10.3 | justified |
| t1-4: legacy one-off income entered ahead counts on its date (#1528) | §10.3, D20 point 3, §10.5 | justified (§10.3 did not list A.1.12 among the rules skipped in legacy months; noted in README A.8) |
| t1-2: a bill answered Yes leaves nothing due (#397) | D19 points 2, 5 | justified |
| D21 credit by default (o1-14, m2-9); E73 | D21 points 1–3, A.2.1 | justified |
| D23 window (o1-15, m2-10); E79 | D23 points 1–5, §4.2 | justified |
| model 1's occurrence window 400 → 430 days | D23 point 4 | **unlogged** (justified; quarterly/yearly pay untested), logged now |
| Pay in question in SaveM and shares (o1-16, m2-11); E70 | §3, D19 point 4 | justified |
| m2-18, m2-19: take-out judged by the reading moment; nested readings | §3 ruling, D18 | justified |
| m2-20: a tick of an occurrence an edit removed moves money once | §2.3, D10, D11, principle 1 | justified |
| m2-21: an edit does not change a settled occurrence | A.1.16, A.2.4, A.4.4 | justified |
| cf1-1: no weekly occurrence before the rhythm's start (CUST-9) | A.4.1, D23 point 5 | justified |
| Speed only (o1-17, m2-14) and model 2's refactor of the D7 date check and its `0 − x` | none | justified (the refactor and `0 − x` were **unlogged**, behavior-equivalent; logged now) |
| Comments and headers | n/a | justified |

**Independence.**
- The two models still share no code. Each imports only types from `types.ts`, and their designs differ: a replayed ledger against a daily simulation.
- The review's caveat is that about ten model-2 readings (m2-13, m2-15 to m2-22, t1-1, cf1-1) moved to model 1's reading after a disagreement. Each is backed by README text, but on those points the two models agreeing is not independent evidence.
- Two latent differences remain, neither exercised today: the occurrence window size, and the order of same-day balances (by moment against by entry time).

The review's tests:
- `moneyModel.test.mts` 97 / 97;
- `moneyOracles` at 2,000 scenarios: 27,532 moments, 0 disagreements;
- `moneyModel2Examples` 32 / 32;
- `MONEY_GEN_PENDING=all` at 500 scenarios: 7,032 moments, 0 disagreements.

The four items it found unlogged are now logged in model-changes.md (section "Report stage"), with no change to either model.

## 14. What is not covered

1. Rendered screens, devices and builds. The adapter calls the screens' functions.
2. The Firebase database, its rules and the emulator tests, deployed Cloud Functions (Apple Pay), RevenueCat, push and local notifications, and the iOS widget.
3. Quarterly and yearly **pay**. Bills on those rhythms are covered.
4. Edits of entries inside a version-1 balance before the migration (`MONEY_GEN_PENDING`).
5. In the customer audit: template edits, skips, partner tick conflicts, card sets after setup, set-savings, and wrong answers. The property framework covers them.
6. A currency-group split of the property runs' monetary errors (§3).
7. Real bank data.
8. Mixed app versions in a shared budget beyond the generated version-1 phone balances (P-8).

## 15. HISTORY (superseded; not the final results)

- **The round-1 report (2026-12-16)** that this page replaces. It covered:
  - the previous 110,000-budget run (P2 47,315 failing budgets; P7 0 under the old definition);
  - classes A to I (A, B, C, E and H were later settled by D19–D23);
  - 71 of 72 bugs fixed, with MR-64 partial and MR-28 todo.
  - Compared in [runs-r2.md](runs-r2.md) §7.
- **The pre-freeze Run A** (runs-r2/A.txt) ran on the live tree while code changed, so its numbers mix code versions. Compared in [runs-r2.md](runs-r2.md) §8.1.
- **Run B on a stale snapshot** (started 2026-12-18 07:06, stopped within 2 hours). Its results are void.
- **Iteration 1** (freeze `2d9b5a90…`). It found R-6, #10750 and the generator faults, which were handled by stage fix-1. Compared in [runs-r2.md](runs-r2.md) §8.2.
