# The final big runs (round 2): 110,000 original budgets and 100,000 fresh ones

[← Money rules](README.md) · [Validation report](validation-report.md) · [Release readiness](release-readiness.md) · [Every failure category](runs-r2-categories.md) · [Smallest examples](runs-r2-examples.md) · [Reconciliation](reconciliation.md)

**Report stage, 2026-12-21.** Every number on this page comes from the last frozen run, iteration 2 (`/private/tmp/claude-501/s/765621734997/scratchpad/final/it2/results.md` and the files next to it). Earlier runs appear only in §11 (HISTORY), and are marked as superseded there. Nothing was committed or deployed.

## 0. The code version tested

| Item | Value |
|---|---|
| **Freeze hash** | **`008f20c6da16963ecb1fecf26e2166caca88beb44e98dec547e2a0ffaa501780`**. This is the sha256 of the manifest. |
| Manifest | `/private/tmp/claude-501/s/765621734997/scratchpad/final/it2/FREEZE-manifest.txt`: 665 lines of `<sha256>  <path>`, sorted with LC_ALL=C. It covers `src/`, `tests/` (including `tests/money/model.ts`, `model2.ts`, every found / oracles / customers-found file and `found/fixed.json`), `scripts/`, `functions/` (without node_modules and lib), `app.json`, `tsconfig.json`, `package.json`, `package-lock.json`, `babel.config.js`, `index.ts` and `App.tsx`. `docs/` is not covered. |
| Frozen at | 2026-12-19 02:20:22 HST |
| git HEAD at the freeze | `035155f472d0f27e872eac3cea5471c91e6d1a93` (Noah Duran, 2026-12-18 17:29 −1000, "u"), plus uncommitted changes. sha256 of `git diff HEAD` = **`66efc300ae9f5c41bb5bd35626973d242728206f6c2cd2ba05cf088a6c894259`**. There were 11 untracked files; their per-file sha256 list hashes to `b995fc0340c6ddcd9e59bfc9ef591b551fc88a18aace4e8110198e027eea8373`. |
| git HEAD now | **`e6de588257d1eda8af6ee3b93cef4b2e8ce17195`** (Noah Duran, 2026-12-19 07:54 −1000, "update"). It commits exactly the frozen tree (every manifest file except the git-ignored `functions/.env.vectorfi-888`, which is unchanged); the working tree has no changes outside `docs/money-rules/` (the report stage's own edits; corrected by the independent audit, 2026-12-21). |
| Re-check by this stage (2026-12-21) | The working tree's manifest hashes to `008f20c6…ffaa501780`, the same as the freeze. `git status --porcelain`: 0 lines for every path the manifest covers (the report stage's `docs/money-rules/` edits are uncommitted; corrected by the independent audit, 2026-12-21). The docs hashed to `64722995…a6a2d` before this stage edited them, the same as at the freeze. |
| `finalChecks.ts codeVersion()` | `9994e27b87f4fb6d445472e1d71afc920cf17a04` (577 files) |
| `run.ts codeFingerprint()` | `749d734e50818b07`, printed in the headers of Run A and Run B |
| Frozen copy every suite ran from | `/private/tmp/claude-501/s/765621734997/scratchpad/final/it2/code`. Its manifest also hashes to the freeze hash. A 50-scenario smoke run gave the same report from the copy and from the working tree (timings excluded). |
| Hash checks | After every suite and after each run, from 2026-12-19 02:24 to 2026-12-21 07:39, the tree and the copy both equalled the freeze hash (`hashchecks.txt`). A 5-minute watcher ran from 02:22 to 14:17 on Dec 19 and recorded no change. |
| Changed since iteration 1 (freeze `2d9b5a90…`) | Only test code: the generator fixes G1–G3 in `tests/money/gen.ts`, plus `run.ts`, `finalChecks.ts`, `tests/regressionsFinalFix.test.mts`, one found file and 8 `found/oracles` files. **`src/`, `model.ts` and `model2.ts` are byte-identical to iteration 1.** |

## 1. What was run

| Run | Seed | Budgets (time zone: indices) | Command |
|---|---|---|---|
| **Run A**, the original 110,000 | 20261216 (the seed of the previous 110,000-budget run) | New York #0–99,999; Auckland #0–9,999 (the same 10,000 indices again) | `FREEZE_HASH=… RUN_TS=…/final/it2/code/tests/money/run.ts SEED=20261216 SPEC='[{"tz":"America/New_York","from":0,"count":100000},{"tz":"Pacific/Auckland","from":0,"count":10000}]' RUN_DIR=…/final/it2/A OUT_JSON=…/final/it2/A.json node --no-warnings --import ./tests/ts-loader.mjs …/final/it2/driver.mts` (`runA.sh`) |
| **Run B**, 100,000 fresh | 762764649 (independent of 20261216) | New York #0–24,999; Auckland #25,000–49,999; Honolulu #50,000–74,999; UTC #75,000–99,999 | the same command with `SEED=762764649` and the four-zone `SPEC` (`runB.sh`) |

Each scenario is a whole budget generated from its seed and index (`tests/money/gen.ts`). Every scenario of both runs covers:
- several months of entries;
- migrations of existing (legacy) customer data;
- shared budgets (partner entries and ticks);
- Apple Pay imports;
- refunds;
- credit cards (purchases, payments, sets, D21 answers);
- balances (several per month), D19 same-day answers, D22 edits and deletes of earlier entries;
- every pay rhythm (weekly, biweekly, twice-monthly, monthly, irregular).

Coverage counts per feature are in `A.txt` and `B.txt` (`money coverage`).

The eleven properties (README §9, `tests/money/properties.ts`):

| | Property | What it checks |
|---|---|---|
| P1 | Model self-check | Checks M and H, L, most, Short, SaveHeld, integers, the six-part identity |
| P2 | App vs model 1, exact | Every field: B, Rcv, Exp, Due, C, SaveM, SaveNow, SaveHeld, S, R, L, P, H, DueBeforeP, Ahead, A, Short, cash(t), most, runOut |
| P3 | App-only invariants | Checks M and H; today ≤ min(L, A); most; the purchase, tick and card-payment probes; Update balance gives B = X; add-then-delete leaves no trace; entry order |
| P4 | Sustainability | Spending exactly today's amount every day keeps every deadline funded (`B`), and the committed saving and card stay fundable (`committed`) |
| P5 | Infeasible budgets | A shortfall is shown and no positive amount is offered whenever model A < 0 |
| P6 | Entry-method equivalence | Manual, Quick add, receipt, Apple Pay and partner entries of one purchase give the same numbers |
| P7 | Graph | D24: earlier days never move (`before`, `dragToday`); past days stay frozen across a later balance (`frozen`); the dragged day and later days show the purchase made that day (`dayD`, `after`) |
| P8 | Can I afford it? | The verdict at today's left, +1, most and most+1 |
| P9 | Migration | Writes the version; a rerun writes nothing and changes no number (`rerun`, `rerunNumbers`, `idempotent`); an interrupted run is finished the same (`interrupted`); entries unchanged; history equals the model at the migration moment (`history`) |
| P10 | D22, earlier entries after a balance | B stays the typed balance (`B`); model 1 under the same check (`modelB`); every other figure moves as model 1 says (`delta`) |
| P11 | D19 same-day answers | A later tick of an item answered Yes, No or left open moves B exactly as D19 says (`B`; `modelB` for model 1) |

## 2. Results at a glance

| Property | Run A: evaluated / pass / **fail** / skip | Run A checks: failed / made | Run B: evaluated / pass / **fail** / skip | Run B checks: failed / made |
|---|---|---|---|---|
| P1 | 110,000 / 110,000 / **0** / 0 | 0 / 13,713,075 | 100,000 / 100,000 / **0** / 0 | 0 / 12,440,475 |
| P2 | 110,000 / 86,694 / **23,306** / 0 | 603,981 / 33,520,850 | 100,000 / 78,901 / **21,099** / 0 | 553,316 / 30,410,050 |
| P3 | 110,000 / 96,548 / **13,452** / 0 | 34,175 / 13,354,701 | 100,000 / 87,573 / **12,427** / 0 | 31,561 / 12,122,918 |
| P4 | 71,564 / 71,556 / **8** / 38,436 | 8 / 4,599,850 | 64,986 / 64,983 / **3** / 35,014 | 3 / 4,172,656 |
| P5 | 110,000 / 109,342 / **658** / 0 | 2,669 / 1,396,528 | 100,000 / 99,433 / **567** / 0 | 2,373 / 1,267,582 |
| P6 | 108,371 / 108,370 / **1** / 1,629 | 4 / 3,357,104 | 98,556 / 98,552 / **4** / 1,444 | 30 / 3,052,656 |
| P7 | 110,000 / 108,398 / **1,602** / 0 | 1,666 / 6,587,841 | 100,000 / 98,483 / **1,517** / 0 | 1,566 / 5,996,585 |
| P8 | 110,000 / 105,459 / **4,541** / 0 | 5,617 / 560,521 | 100,000 / 95,905 / **4,095** / 0 | 4,985 / 509,823 |
| P9 | 23,708 / 20,776 / **2,932** / 86,292 | 5,047 / 250,624 | 21,530 / 18,918 / **2,612** / 78,470 | 4,485 / 228,174 |
| P10 | 75,810 / 67,246 / **8,564** / 34,190 | 19,280 / 3,803,579 | 68,838 / 61,318 / **7,520** / 31,162 | 17,056 / 3,430,329 |
| P11 | 36,319 / 36,311 / **8** / 73,681 | 8 / 107,452 | 33,090 / 33,084 / **6** / 66,910 | 6 / 97,460 |
| **All** | | **672,455 / 81,252,125** | | **615,381 / 73,728,708** |

What "skip" means. A skipped scenario has nothing the property can test. The reasons and their counts are in [runs-r2-categories.md](runs-r2-categories.md):
- P4 skips infeasible budgets.
- P6 skips budgets with no purchase to vary.
- P9 skips budgets with no migration.
- P10 skips budgets with no change to an entry dated before a version-2 balance.
- P11 skips budgets with no later tick of a same-day item.

**Both runs had 0 harness errors.** Run A computed 130 chunks with 0 resumed and made 1,071 shrinks. Run B computed 120 chunks with 0 resumed and made 2,168 shrinks.

### 2.1 The checks that must be 0, and what is left in them

| Check | Run A: failed / checks (failing scenarios) | Run B: failed / checks (failing scenarios) | What the failures are |
|---|---|---|---|
| P1, every sub-check | 0 / 1,523,675 each | 0 / 1,382,275 each | – |
| P7 `before` (D24: a day before the dragged day never moves) | **0 / 1,065,812** | **0 / 964,713** | – |
| P7 `dragToday` | 0 / 2,990,367 | 0 / 2,734,270 | – |
| P7 `frozen` (past days stay fixed across a later balance) | **0 / 484,450** | **0 / 440,130** | – |
| P9 `rerun` | **0 / 25,603** | **0 / 23,451** | – |
| P9 `rerunNumbers` | **0 / 25,603** | **0 / 23,451** | – |
| P9 `idempotent` | **0 / 16,468** | **0 / 14,930** | – |
| P9 `interrupted` | **0 / 32,936** | **0 / 29,860** | – |
| P9 `entries` | 0 / 16,468 | 0 / 14,930 | – |
| P9 `version` | 0 / 58,539 | 0 / 53,311 | – |
| P9 `model` | 0 / 25,603 | 0 / 23,451 | – |
| P3 `checkM`, `checkH`, `balanceB`, `entryOrder`, `todayLeft`, `most`, `tickL`, `purchaseL`, `cardPayToday` | 0 in every one | 0 in every one | – |
| P4 `B` (following today's amount keeps deadlines funded) | 0 / 4,419,614 | **1** / 4,009,245 (1) | #59655 Honolulu (USD, 15,414): (ii) **preMigration**, a check moment before the budget's migration (harness, triage-2 §5.3a) |
| P4 `committed` | **8** / 180,236 (8) | **2** / 163,411 (2) | Run A: all 8 are (i) **Q5**. The shrinker puts 4 of them at (ii) preMigration moments. Run B: #20885 NY is Q5; #74205 HNL is preMigration |
| P6 (`applePay` + `partner`) | **4** checks (1 scenario) | **30** checks (4 scenarios) | (i) **D-older** (todo test in regressionsCard) |
| P10 `B` (D22: B stays the typed balance) | **14** / 24,964 (14) | **12** / 22,500 (12) | 13 + 12 are (i) **PROPOSED P-10**. Run A #89152 is (i) class D / P-1 (G-enteredAhead, cardPayment, 1,116 USD minor units) |
| P10 `modelB` (model 1 under the same check) | 14 / 24,964 | 13 / 22,500 | The same P-10 scenarios, plus #12321 (A) and #64538 (B), which are (i) G-d11Shown with D22 |
| P11 `B` (D19 answers) | **8** / 53,726 (8) | **6** / 48,730 (6) | A: all 8 are (i) **P-3 with D11** (G-d11Settled). B: 3 are P-3 with D11; #70319 and #75024 are (i) **G-payTickAhead**; #10750 is (i) **PROPOSED P-13** |
| P11 `modelB` | 0 / 53,726 | 0 / 48,730 | – |
| P3 `addThenDelete` | 28 / 2,798,798 (2) | 12 / 2,543,994 (1) | (i) class D / P-1: a dated take-out has no time of day |

The failing scenarios of these checks were each read again on the frozen copy (`cls/zd-summary.txt`): 27,668 scenarios for Run A (every scenario of the 29 chunks holding such a failure) and the 26 named scenarios of Run B. The rereads match the run's per-chunk counts exactly. Every one of them, with its currency and |difference| (o = overstates spendable money, u = understates, n = model-only check):

| Check | Run | Scenario, zone, currency, \|diff\| in minor units |
|---|---|---|
| P10 B | A | #13023 NY KWD 72,651 o; #15742 NY JPY 436,061 o; #21789 NY BHD 1,293,786 o; #35836 NY KWD 806,301 o; #40893 NY USD 734,410 o; #50770 NY JPY 306,590 o; #54336 NY KWD 959,593 o; #59127 NY USD 54,521 o; #71735 NY KWD 815,251 o; #76401 NY JPY 152,783 o; #76607 NY KWD 502,327 o; #87032 NY KWD 363,042 o; #89152 NY USD 1,116 o; #94196 NY JPY 480,055 o |
| P10 B | B | #13923 NY JPY 63,651 o; #22056 NY USD 144,409 o; #22586 NY USD 95,754 o; #8004 NY USD 260,974 o; #34880 AKL USD 142,545 o; #51834 HNL USD 306,259 o; #66398 HNL USD 71,994 o; #70770 HNL USD 280,506 o; #73588 HNL KWD 383,819 o; #74135 HNL USD 710,188 o; #85625 UTC USD 450,246 o; #92747 UTC USD 159,062 o |
| P10 modelB | A | the 13 P-10 scenarios above with the same differences, plus #12321 NY KWD 54,056 |
| P10 modelB | B | the 12 above, plus #64538 HNL KRW 164,846 |
| P11 B | A | #24824 NY EUR 39,864 u; #30139 NY JPY 8,389 o; #41702 NY GBP 52,791 u; #5391 NY KRW 284,337 o; #67071 NY KWD 402,291 o; #79346 NY JPY 13,103 o; #88620 NY OMR 45,520 o; #5391 AKL KRW 284,337 o |
| P11 B | B | #10750 NY KWD 13,059 u; #5646 NY GBP 25,630 u; #30415 AKL GBP 6,969 o; #70319 HNL KRW 8,091,764 u; #75024 UTC USD 174,455 u; #76619 UTC USD 9,993 o |
| P4 committed | A | #10204 NY JPY 4,219 o; #14495 NY KWD 5,802 o; #44988 NY OMR 24,226 o; #6073 NY USD 2,621 o; #75378 NY OMR 11,773 o; #76553 NY USD 1,023 o; #90791 NY GBP 981 o; #6073 AKL USD 2,621 o |
| P4 B / committed | B | B: #59655 HNL USD 15,414 o. committed: #20885 NY USD 8,232 o; #74205 HNL USD 1,574 o |
| P6 | A | #24514 NY KRW: 3,586 o on 2 checks for each of the Apple Pay and partner methods |
| P6 | B | #24783 NY USD 179, 15, 179; #26884 AKL GBP 1,506, 355, 1,506, 377; #33735 AKL BHD 24,976 ×3, 12,503; #97539 UTC EUR 643 ×4. All overstate; each method (Apple Pay, partner) gives the same values |

**A gap in item 6 found by the report stage:** root cause **G7** (README gap; Run A 1,617 and Run B 1,528 failing scenario-subchecks of P7 `dayD` / `after`) has **no open found file and no todo test**. The locked files `P7_dayD_graphDraggedDay.json` and `P7_after_graphDraggedDay.json` are earlier examples that were fixed (seed 20261216 #27), not G7. C-6 does not see the gap, because it counts saved files and named finding ids, and G7 is neither. The smallest G7 examples are Run A #38624 (New York, 0 events, KWD) and Run B #8991 (New York, 0 events, USD) ([runs-r2-examples.md](runs-r2-examples.md)). Saving one as an open found file needs an edit under `tests/`, which this docs-only stage may not make. It is listed as a next step. The other root causes without a file of their own are harness items (preMigration; the adapter's goal-change delete) or are covered by their class's file: G-enteredAhead (cardPayment) by the class D / P-1 file `P10_delta_d22Add.json`.

**New items found in this iteration: none.** Every failure in every check is either (i) a known README gap or a PROPOSED reading awaiting the user, or (ii) a known harness item (§5). Each is saved as a found file and/or a todo test (C-6: 435 of 435 items have a permanent test).

## 3. Overstated versus understated spending

Every failed check is counted once, by the sign of the app's error against the reference:
- **over**: the app shows more spendable money than the reference, or less of an obligation or saving;
- **under**: the opposite;
- **neither**: not a money amount, for example a date, a count or a verdict.

| Run | Failed checks | Overstate | Understate | Neither |
|---|---|---|---|---|
| Run A (110,000) | 672,455 | **355,626** | **316,629** | 200 |
| Run B (100,000) | 615,381 | **320,638** | **294,527** | 216 |

The same split for each property (failed checks, over / under / neither):

| Property | Run A | Run B |
|---|---|---|
| P1 | 0 / 0 / 0 | 0 / 0 / 0 |
| P2 | 333,145 / 270,652 / 184 | 300,737 / 252,376 / 203 |
| P3 | 26 / 34,149 / 0 | 12 / 31,549 / 0 |
| P4 | 8 / 0 / 0 | 3 / 0 / 0 |
| P5 | 2,669 / 0 / 0 | 2,373 / 0 / 0 |
| P6 | 4 / 0 / 0 | 30 / 0 / 0 |
| P7 | 1,654 / 10 / 2 | 1,559 / 7 / 0 |
| P8 | 3,044 / 2,573 / 0 | 2,633 / 2,352 / 0 |
| P9 | 2,328 / 2,719 / 0 | 2,069 / 2,416 / 0 |
| P10 | 12,742 / 6,524 / 14 | 11,220 / 5,823 / 13 |
| P11 | 6 / 2 / 0 | 2 / 4 / 0 |

The size of the errors: |app − reference| in minor units, as max / median / p95 over the failed checks.

| Property | Run A | Run B |
|---|---|---|
| P2 | 11,686,831 / 18,819 / 496,161 | 15,388,749 / 18,318 / 494,376 |
| P3 | 119,888 / 703 / 7,003 | 38,979 / 703 / 7,003 |
| P4 | 24,226 / 2,621 / 24,226 | 15,414 / 8,232 / 15,414 |
| P5 | 3,254,236 / 31,176 / 442,004 | 2,476,171 / 34,130 / 468,464 |
| P6 | 3,586 / 3,586 / 3,586 | 24,976 / 643 / 24,976 |
| P7 | 24,878,247 / 1 / 2,070 | 33,156,882 / 1 / 1,490 |
| P8 | verdicts (no amount) | verdicts (no amount) |
| P9 | 5,923,139 / 21,322 / 624,555 | 6,059,627 / 17,756 / 562,283 |
| P10 | 9,896,241 / 20,496 / 542,415 | 11,269,456 / 20,493 / 587,755 |
| P11 | 402,291 / 45,520 / 402,291 | 8,091,764 / 13,059 / 8,091,764 |

The runs record differences in minor units with every currency mixed together. A 0-decimal currency (JPY, KRW), a 2-decimal one (USD, EUR, GBP) and a 3-decimal one (KWD, BHD, OMR) all count 1 minor unit the same, so a large maximum is often a yen or won amount.

**The runs did not record a split by currency group.** That split is available in two places:
- the per-scenario currencies of every failure in a must-be-0 check (§2.1);
- the currency of each root cause's smallest example (§5 and [runs-r2-examples.md](runs-r2-examples.md)).

The customer audit converts every error to US dollars and checks each currency group separately (C8, [validation-report.md](validation-report.md) §5).

## 4. Time zones

Run A ran New York and Auckland. Run B ran New York, Auckland, Honolulu and UTC.

The six-checks suite ran all four zones for both seeds (§1 of [validation-report.md](validation-report.md)). The customer audit ran New York 480, Honolulu 240, Auckland 240 and UTC 240 customers.

Per zone, the counts below are summed from the run's chunk files. These sums equal the run totals above exactly. Each cell is evaluated scenarios: pass / fail / skip.

| Property | A: New York (100,000) | A: Auckland (10,000) | B: New York (25,000) | B: Auckland (25,000) | B: Honolulu (25,000) | B: UTC (25,000) |
|---|---|---|---|---|---|---|
| P1 | 100,000 / 0 / 0 | 10,000 / 0 / 0 | 25,000 / 0 / 0 | 25,000 / 0 / 0 | 25,000 / 0 / 0 | 25,000 / 0 / 0 |
| P2 | 78,859 / 21,141 / 0 | 7,835 / 2,165 / 0 | 19,670 / 5,330 / 0 | 19,717 / 5,283 / 0 | 19,730 / 5,270 / 0 | 19,784 / 5,216 / 0 |
| P3 | 87,782 / 12,218 / 0 | 8,766 / 1,234 / 0 | 21,901 / 3,099 / 0 | 21,896 / 3,104 / 0 | 21,825 / 3,175 / 0 | 21,951 / 3,049 / 0 |
| P4 | 65,041 / 7 / 34,952 | 6,515 / 1 / 3,484 | 16,329 / 1 / 8,670 | 16,188 / 0 / 8,812 | 16,239 / 2 / 8,759 | 16,227 / 0 / 8,773 |
| P5 | 99,386 / 614 / 0 | 9,956 / 44 / 0 | 24,873 / 127 / 0 | 24,850 / 150 / 0 | 24,850 / 150 / 0 | 24,860 / 140 / 0 |
| P6 | 98,509 / 1 / 1,490 | 9,861 / 0 / 139 | 24,631 / 1 / 368 | 24,620 / 2 / 378 | 24,650 / 0 / 350 | 24,651 / 1 / 348 |
| P7 | 98,534 / 1,466 / 0 | 9,864 / 136 / 0 | 24,661 / 339 / 0 | 24,595 / 405 / 0 | 24,632 / 368 / 0 | 24,595 / 405 / 0 |
| P8 | 95,864 / 4,136 / 0 | 9,595 / 405 / 0 | 23,967 / 1,033 / 0 | 24,003 / 997 / 0 | 23,955 / 1,045 / 0 | 23,980 / 1,020 / 0 |
| P9 | 18,837 / 2,649 / 78,514 | 1,939 / 283 / 7,778 | 4,610 / 660 / 19,730 | 4,821 / 644 / 19,535 | 4,703 / 667 / 19,630 | 4,784 / 641 / 19,575 |
| P10 | 61,152 / 7,752 / 31,096 | 6,094 / 812 / 3,094 | 15,300 / 1,958 / 7,742 | 15,246 / 1,916 / 7,838 | 15,302 / 1,815 / 7,883 | 15,470 / 1,831 / 7,699 |
| P11 | 32,986 / 7 / 67,007 | 3,325 / 1 / 6,674 | 8,403 / 2 / 16,595 | 8,253 / 1 / 16,746 | 8,227 / 1 / 16,772 | 8,201 / 2 / 16,797 |

The checks named in the user's request, by zone (failed / checks):

| Check | A: NY | A: AKL | B: NY | B: AKL | B: HNL | B: UTC |
|---|---|---|---|---|---|---|
| P7 before (D24) | 0 / 969,785 | 0 / 96,027 | 0 / 241,010 | 0 / 240,422 | 0 / 238,614 | 0 / 244,667 |
| P7 frozen | 0 / 440,566 | 0 / 43,884 | 0 / 109,982 | 0 / 109,534 | 0 / 110,045 | 0 / 110,569 |
| P9 rerun | 0 / 23,181 | 0 / 2,422 | 0 / 5,717 | 0 / 5,946 | 0 / 5,851 | 0 / 5,937 |
| P9 rerunNumbers | 0 / 23,181 | 0 / 2,422 | 0 / 5,717 | 0 / 5,946 | 0 / 5,851 | 0 / 5,937 |
| P9 idempotent | 0 / 14,937 | 0 / 1,531 | 0 / 3,612 | 0 / 3,774 | 0 / 3,772 | 0 / 3,772 |
| P9 interrupted | 0 / 29,874 | 0 / 3,062 | 0 / 7,224 | 0 / 7,548 | 0 / 7,544 | 0 / 7,544 |
| P10 B | 14 / 22,753 | 0 / 2,211 | 4 / 5,660 | 1 / 5,629 | 5 / 5,617 | 2 / 5,594 |
| P11 B | 7 / 48,798 | 1 / 4,928 | 2 / 12,478 | 1 / 12,132 | 1 / 12,036 | 2 / 12,084 |
| P4 B | 0 / 4,020,573 | 0 / 399,041 | 0 / 1,008,371 | 0 / 1,002,342 | 1 / 992,966 | 0 / 1,005,566 |

**No failure class depends on the time zone.**
- The same causes appear in every zone, at the same rates within each run's sampling.
- Run A's Auckland indices are the same budgets as New York #0–9,999. Auckland #5391 fails P11 B exactly as New York #5391 does.
- Entries keep their local day (MR-59).
- The six-checks suite's C-4 failure #50469 ran in Honolulu. Its cause is the calendar, not the zone: a twice-monthly pay falls on both Feb 28 and Feb 29, 2028, and two people tick the first. That is a README gap (P-3 with D11).

## 5. Root causes: frequency, money, severity and the smallest example

### 5.1 What each root cause is

Every failed check of both runs falls into one of these causes. None is an app bug under the current rules.
- **(i)** a known README gap, or a PROPOSED reading awaiting the user;
- **(ii)** a known harness item: a limit of the test framework, not of the app.

| Root cause | Kind | What differs | Where it is recorded | Permanent test |
|---|---|---|---|---|
| preMigration | (ii) harness | The check moment is before the budget's migration. The version-2 app is read on data that has not been migrated yet, which never happens on a phone (the migration runs when the app opens) | triage-1 §3, triage-2 §5.3a | – (harness) |
| D:hiddenMinute (class D, P-1) | (i) PROPOSED P-1 | An entry typed for another day has no time of day in the app. Model 1 knows the generator's hidden real minute | README §8.5 class D | found files (class D), D-older todo |
| D:hiddenMinute, a tick made later the same day | (i) P-1 | The same, for a tick made later on a balance's day | README §8.5 | as above |
| F:tickOrCardDate (class F, P-2) | (i) PROPOSED P-2 / Q3 | Which month a late tick (or a card date) counts in: the day it was entered (app) or the occurrence's own day (models). P9 `history` is this difference at the migration moment | README §8.5 class F; customer-outcomes Q3 | CUST-4 (pinned reading) |
| tick with another amount (typed, D10 link) | (i) | A typed payment with another amount, linked by D10. It is mostly the same-day share order (1 minor unit) and the D11 cases | triage-2/3 | found `P2_SaveHeld_sameDayShareOrder-t2` |
| G-enteredAhead (cardPayment) | (i) P-1 with D19 point 4 | A card payment entered ahead for a balance's day keeps the "not yet" reading; the models use the hidden minute | finish-fixes §2 | – (P-1) |
| G-enteredAhead (tickBill) = G-aheadTick | (i) | A payment typed ahead for a balance's day and linked to its bill. D19 point 1 says both "settled before K" and "entered ahead, asked". The app asks (the cautious side) | triage-1/2 | found `P2_B_aheadTickLinked-t2`, `P2_R_aheadTickLinked-t2` (open) |
| G-enteredAhead (tickPay) = G-payTickAhead | (i) | Pay ticked before its day. The app keeps it expected until its day (cautious); the models count it received | triage-1 | found `P2_Exp_payTickAhead-t2`, `P11_B_d19-partnerPayTickAheadNo` (open); six-checks todo #75024 |
| G-enteredAhead (payRest) = G-restAhead | (i) | A payment of an overdue bill's rest, typed for a later day | triage-2 | found `P2_cash_restPaidAhead-t2` (open) |
| G-enteredAhead (combinations) | (i) | The cases above, mixed with income, savings moves or spending entered ahead in one example | finish-fixes §2 | as above |
| v1BalanceEmulation = G-legacyUnpaid | (i) R6 / PROPOSED P-12 | A legacy bill left unpaid (or part-paid) before a version-1 balance of the same month | triage-2 R6; README §8.5 P-12 | found `P2_S_legacyUnpaidBeforeV1Balance-t2` (open); FF-5 (active), FF-6 (todo) |
| A.4.10 card payment before card tracking | (i) Appendix A.4.10 | The P3 probe makes a card payment dated before Dec 1, 2026. The app books it as a credit (D21); the probe expects A.4.10's "older balance". It always understates (max 7,003) | README A.4.10 | found `P3_cardPayL_cardCreditD21` (open) |
| D11:G-d11Settled (P-3 with D11) | (i) | A typed entry for an occurrence the other person already ticked. D10 links it to the next occurrence | triage-3 R3 d | found `P2_P_d11TypedForSettled-t3`, `P11_B_d11-typedForSettledNextOccurrence` (open); six-checks todo #50469 |
| D11:G-d11Shown | (i) | The second person ticks an occurrence already shown ticked, with another amount | triage-3 R3 b | found `P2_R_d11TickAfterShownTicked-t3`, `P10_modelB_d11-shownDuplicateCountsAfterDelete` (open) |
| D11:G-d11Rest | (i) | The other person pays no more than the rest of a part-paid bill | triage-3 R3 c | found `P2_Due_d11RestOrSame-t3` (open) |
| G-samePersonDuplicateTick | (i) P-3 / P-7 | One person ticks the same occurrence twice, or types an entry that repeats a tick or an Apple Pay import | README §8.5 class G | found `P8_verdict@most+1_samePersonPayTwice-t2` (open) |
| D19 answer at a balance | (i) | The generator's deliberately wrong answers (the answer contradicts the bank), and D19 Yes then skip (P-13) | triage-2 | found `P5_noShortfall_d19WrongAnswer`, `P8_verdict@most_d19YesThenSkip-t2` (open) |
| D19 Yes then skip (P-13) | (i) PROPOSED P-13 | An item answered Yes, then skipped, then ticked. The app takes the tick out of B again (cautious for a bill) | README §8.5 P-13 | found `P11_B_d19-billYesSkipThenTick` (open); FF-4 (todo) |
| G-heldLater | (i) | Spending entered ahead for a balance's day, left unanswered, then a balance on a later day | triage-3 | found `P2_L_heldThenLaterBalance-t3` (open) |
| G-D19NoThenD7 | (i) | An item answered No at one balance, ticked after a later balance and answered "already in" it | triage-2 | found `P2_most_d19NoThenLaterBalance-t2` (open) |
| direct deposit reading (P-10, A.7.3) | (i) PROPOSED P-10 | A direct deposit's early tick is deleted after a balance. B rises by the pay on its day (app and model 1). The cautious reading keeps it "in question" | README §8.5 P-10 | found `P10_B_…`, `P10_modelB_d22-ddReexpectedAfterEarlyTickDeleted` (open) |
| G7 graph dragged day / later days | (i) G7 | The dragged day, when an overspend is covered by this month's held saving (A exactly 0), shows "nothing left" (0) where the property wants below zero; later days move by the dragged amount. **D24's own check (`before`) is 0** | triage-1 §3 | **none**: no open found file or todo test. The locked P7_dayD / P7_after files are earlier fixed examples (#27). Gap reported in release-readiness |
| MR-34 set savings as reset + move | (i) | "Set savings to" is stored as a reset and a move; deleting the earlier move leaves the take-out | MR-34 | found `P5_noShortfall_setSavings` (open) |
| legacy month (other) | (i) | Other legacy-month readings (§10.3) | triage-2/3 | found files (D20) |
| rounding 1 unit (same-day share order) | (i) | The order of two pays on one day in the cumulative rounding of saving shares | triage-2 | found `P2_SaveHeld_sameDayShareOrder-t2` (open); FF-6 (todo) |
| R-4 tick then skip | (i) R-4 | A pay tick, then a "didn't come" skip of the same occurrence | model-changes.md R-4 | `ORA_R4_payTickThenSkip-20261216-4378` (FF-6 todo) |
| adapter: goal-change delete | (ii) harness | The adapter's delete of an earlier goal change (`toApp.ts`) | triage-2 | – (harness) |
| Q5 | (i) customer question Q5 | A legacy leftover kept as savings, then a short month: the committed saving is not fundable | customer-outcomes Q5 | found `P4_committed_q5-legacyLeftoverThenShortMonth` (open) |
| D-older | (i) | The order within a day once a card payment's extra was answered "older debt" | README §8.5 class D | regressionsCard "D-older" (todo) |

### 5.2 Run A (seed 20261216), per root cause

The table is the classifier's `final/it2/clsA/roots3-A.md`. Its last column is replaced by the smallest example from `final/it2/clsA/examples-A.md`: the fewest events, then the lowest index. The events of each example are in [runs-r2-examples.md](runs-r2-examples.md).

Column notes:
- "Failing scenario-subchecks" counts one scenario per failed sub-check.
- **Severity** follows the task's scale, per category:
  - critical: the error overstates spendable money (known open readings included);
  - high: a wrong shortfall or deadline field that does not overstate;
  - medium: understates only;
  - low: harness.
- The worst severity is given first. The numbers in brackets split the scenario-subchecks by severity.

| Root cause | Categories | Failing scenario-subchecks | Failed checks | Over / under / neither | \|diff\| max / median / p95 (minor units) | Worst severity (scenario-subchecks by severity) | Failing scenario-subchecks per property | Smallest example (fewest events, then lowest index) |
|---|---|---|---|---|---|---|---|---|
| preMigration | 115 | 36,754 | 163,872 | 85,414 / 78,458 / 0 | 10,797,586 / 24,030 / 615,111 | low (harness) (low (harness) 36,754) | P2 35,013, P4 4, P5 272, P8 1,465 | #532 Auckland, 1 events, JPY (0 dec.), P2_Exp_legacy |
| D:hiddenMinute | 132 | 32,937 | 130,842 | 66,794 / 64,048 / 0 | 11,686,831 / 17,331 / 459,859 | critical (critical 32,362, medium 563, high 12) | P10 8,478, P2 23,151, P3 2, P5 39, P8 1,267 | #4684 Auckland, 1 events, KWD (3 dec.), P2_R_rollover |
| G-enteredAhead (cardPayment) | 22 | 14,037 | 67,336 | 39,618 / 27,718 / 0 | 7,463,989 / 17,472 / 375,550 | critical (critical 13,647, medium 390) | P2 13,209, P8 828 | #64978 New_York, 2 events, EUR (2 dec.), P2_S_cardCreditD21 |
| F:tickOrCardDate | 76 | 12,017 | 52,038 | 28,507 / 23,531 / 0 | 10,466,017 / 22,850 / 566,074 | critical (critical 11,999, medium 18) | P2 8,926, P5 55, P8 104, P9 2,932 | #2684 Auckland, 1 events, KWD (3 dec.), P2_runOut_migratedMidMonth |
| tick with another amount (typed, D10 link) | 30 | 12,214 | 49,572 | 25,320 / 24,252 / 0 | 4,154,615 / 13,294 / 296,475 | critical (critical 12,214) | P2 12,214 | #79401 New_York, 1 events, USD (2 dec.), P2_cash_unlinkedPayment |
| G-enteredAhead (tickBill) | 50 | 8,064 | 39,808 | 29,531 / 10,277 / 0 | 4,999,765 / 9,650 / 275,145 | critical (critical 8,050, medium 14) | P2 8,062, P8 2 | #934 Auckland, 2 events, USD (2 dec.), P2_B_unclassified |
| v1BalanceEmulation | 20 | 5,262 | 34,554 | 20,309 / 14,245 / 0 | 7,729,527 / 27,714 / 701,224 | critical (medium 83, critical 5,177, high 2) | P2 4,932, P5 172, P8 158 | #54606 New_York, 1 events, JPY (0 dec.), P2_B_autoOnlyMonth |
| A.4.10 card payment before card tracking | 1 | 13,451 | 34,147 | 0 / 34,147 / 0 | 7,003 / 703 / 7,003 | medium (medium 13,451) | P3 13,451 | #8953 Auckland, 0 events, JPY (0 dec.), P3_cardPayL_cardCreditD21 |
| D11:G-d11Settled(P-3) | 21 | 6,985 | 31,544 | 17,175 / 14,185 / 184 | 7,337,645 / 19,431 / 517,815 | critical (critical 6,698, high 122, medium 165) | P2 6,766, P5 54, P8 165 | #6082 Auckland, 2 events, USD (2 dec.), P2_Ahead_horizonD23 |
| G-samePersonDuplicateTick (a second tick of one occurrence by the same person; P-3/P-7) | 32 | 6,329 | 27,704 | 16,553 / 11,151 / 0 | 9,896,241 / 18,650 / 516,347 | critical (critical 6,246, medium 83) | P2 5,235, P5 337, P8 757 | #3803 Auckland, 2 events, JPY (0 dec.), P8_verdict@most+1_partnerDuplicateTick |
| G-enteredAhead (tickPay) | 12 | 2,827 | 11,685 | 6,920 / 4,765 / 0 | 6,125,682 / 31,918 / 678,359 | critical (critical 2,616, medium 211) | P2 2,616, P8 211 | #69013 New_York, 1 events, JPY (0 dec.), P2_B_unlinkedPayment |
| D11:G-d11Shown | 9 | 2,518 | 10,895 | 5,931 / 4,964 / 0 | 6,556,806 / 15,412 / 441,092 | critical (critical 2,516, medium 2) | P11 8, P2 2,393, P8 117 | #2428 Auckland, 2 events, JPY (0 dec.), P2_Rcv_d19WrongAnswer |
| D19 answer at a balance (reading with the answer) | 13 | 1,206 | 3,605 | 2,240 / 1,365 / 0 | 6,588,532 / 42,658 / 914,299 | critical (critical 1,144, medium 62) | P2 1,107, P8 99 | #4495 Auckland, 2 events, USD (2 dec.), P2_SaveHeld_d19WrongAnswer |
| G-heldLater | 25 | 796 | 3,539 | 3,139 / 400 / 0 | 2,641,484 / 6,915 / 207,320 | critical (critical 796) | P2 700, P5 46, P8 50 | #864 Auckland, 3 events, EUR (2 dec.), P8_verdict@most+1_v1PhoneBalance |
| D11:G-d11Rest | 2 | 480 | 2,908 | 2,724 / 184 / 0 | 1,898,768 / 5,861 / 57,434 | critical (critical 480) | P2 480 | #32469 New_York, 3 events, USD (2 dec.), P2_DueBeforeP_d19Yes |
| G-enteredAhead (payRest) | 10 | 704 | 2,740 | 1,781 / 959 / 0 | 3,736,167 / 8,459 / 253,252 | critical (critical 702, medium 2) | P2 704 | #797 Auckland, 1 events, EUR (2 dec.), P2_cash_payRest |
| direct deposit reading (D19/D22 with a direct deposit) | 15 | 673 | 2,562 | 1,153 / 1,395 / 14 | 1,341,916 / 12,567 / 165,353 | critical (critical 659, low 14) | P10 28, P2 645 | #72994 New_York, 1 events, USD (2 dec.), P2_S_rollover |
| G7 graph dragged day / later days | 2 | 1,617 | 1,666 | 1,654 / 10 / 2 | 24,878,247 / 1 / 2,070 | critical (critical 1,617) | P7 1,617 | #38624 New_York, 0 events, KWD (3 dec.), P7_dayD_graphDraggedDay |
| D:hiddenMinute (a tick made later the same day; P-1) | 4 | 224 | 458 | 458 / 0 / 0 | 2,529,131 / 33,328 / 535,676 | critical (critical 224) | P5 224 | #21663 New_York, 2 events, JPY (0 dec.), P5_noShortfall_d19Unanswered |
| MR-34 set savings represented as reset + move (open; found P5_noShortfall_setSavings.json) | 1 | 73 | 347 | 128 / 219 / 0 | 518,864 / 6,440 / 230,187 | critical (critical 73) | P10 73 | #11808 New_York, 3 events, EUR (2 dec.), P2_L_setSavings |
| legacy month (other) | 1 | 40 | 312 | 132 / 180 / 0 | 2,600,124 / 13,721 / 411,033 | critical (critical 40) | P2 40 | #74138 New_York, 2 events, JPY (0 dec.), P2_S_v1PhoneBalance |
| rounding 1 unit (saving-share order) | 6 | 29 | 173 | 74 / 99 / 0 | 973,250 / 13,674 / 973,249 | critical (critical 29) | P2 29 | #49551 New_York, 1 events, GBP (2 dec.), P2_A_lateTickLastMonth |
| adapter: delete of an earlier goal change (toApp.ts) | 10 | 26 | 140 | 63 / 77 / 0 | 1,585,143 / 42,244 / 338,057 | low (harness) (low (harness) 26) | P2 26 | #2798 Auckland, 3 events, OMR (3 dec.), P2_SaveM_d19Setup |
| Q5 legacy leftover kept as savings, next month short | 4 | 4 | 4 | 4 / 0 / 0 | 24,226 / 5,802 / 24,226 | critical (critical 4) | P4 4 | #44988 New_York, 0 events, OMR (3 dec.), P4_committed_migratedMidMonth |
| D-older (card payment answered older debt; order within a day) | 2 | 2 | 4 | 4 / 0 / 0 | 3,586 / 3,586 / 3,586 | critical (critical 2) | P6 2 | #24514 New_York, 3 events, KRW (0 dec.), P6_applePay_entryMethod |

### 5.3 Run B (seed 762764649), per root cause

Source: `final/it2/clsB/roots3-B.md`, with the smallest examples from `final/it2/clsB/examples-B.md`.

| Root cause | Categories | Failing scenario-subchecks | Failed checks | Over / under / neither | \|diff\| max / median / p95 (minor units) | Worst severity (scenario-subchecks by severity) | Failing scenario-subchecks per property | Smallest example (fewest events, then lowest index) |
|---|---|---|---|---|---|---|---|---|
| preMigration | 118 | 43,259 | 188,309 | 98,572 / 89,737 / 0 | 10,496,921 / 20,913 / 562,831 | low (harness) (low (harness) 43,259) | P2 42,063, P4 2, P8 1,194 | #4633 New_York, 1 events, JPY (0 dec.), P2_Exp_legacy |
| D:hiddenMinute | 132 | 28,784 | 139,960 | 70,812 / 69,148 / 0 | 15,388,749 / 18,943 / 466,543 | critical (critical 28,127, medium 649, high 8) | P2 28,117, P3 1, P5 2, P8 664 | #2598 New_York, 1 events, KWD (3 dec.), P2_L_preSetupHistory |
| F:tickOrCardDate | 100 | 16,800 | 63,359 | 37,530 / 25,829 / 0 | 11,269,456 / 23,494 / 624,150 | critical (critical 16,799, medium 1) | P10 7,450, P2 6,106, P5 343, P8 289, P9 2,612 | #731 New_York, 1 events, USD (2 dec.), P2_Rcv_directDeposit |
| D11:G-d11Settled(P-3) | 30 | 10,972 | 48,613 | 27,237 / 21,273 / 103 | 7,389,395 / 15,550 / 480,523 | critical (critical 10,700, high 65, medium 207) | P2 10,765, P8 207 | #1293 New_York, 2 events, EUR (2 dec.), P2_DueBeforeP_partnerDuplicateTick |
| G-enteredAhead (tickBill) | 60 | 7,391 | 34,023 | 24,047 / 9,976 / 0 | 9,723,494 / 8,970 / 217,402 | critical (critical 7,040, medium 344, high 7) | P2 7,043, P8 348 | #2546 New_York, 2 events, USD (2 dec.), P2_cash_unclassified |
| A.4.10 card payment before card tracking | 1 | 12,426 | 31,549 | 0 / 31,549 / 0 | 7,003 / 703 / 7,003 | medium (medium 12,426) | P3 12,426 | #16375 New_York, 0 events, USD (2 dec.), P3_cardPayL_cardCreditD21 |
| D11:G-d11Shown | 12 | 4,705 | 19,689 | 11,166 / 8,523 / 0 | 10,364,664 / 27,900 / 649,311 | critical (critical 4,705) | P11 2, P2 4,145, P8 558 | #4806 New_York, 2 events, BHD (3 dec.), P2_Rcv_partnerDuplicateTick |
| v1BalanceEmulation | 23 | 2,209 | 16,333 | 8,481 / 7,852 / 0 | 5,748,175 / 23,987 / 447,766 | critical (critical 2,168, medium 41) | P2 1,885, P5 16, P8 308 | #6569 New_York, 1 events, BHD (3 dec.), P8_verdict@most_migratedMidMonth |
| G-samePersonDuplicateTick (a second tick of one occurrence by the same person; P-3/P-7) | 20 | 3,473 | 15,020 | 9,288 / 5,732 / 0 | 9,405,469 / 22,621 / 602,492 | critical (critical 3,473) | P2 2,505, P5 483, P8 485 | #1271 New_York, 2 events, JPY (0 dec.), P2_S_partnerDuplicateTick |
| rounding 1 unit (saving-share order) | 10 | 3,330 | 15,010 | 7,775 / 7,235 / 0 | 4,717,619 / 10,428 / 218,223 | critical (critical 3,330) | P2 3,330 | #6035 New_York, 1 events, USD (2 dec.), P2_A_d19Yes |
| G-enteredAhead (cardPayment) | 13 | 3,397 | 14,273 | 8,998 / 5,275 / 0 | 8,878,097 / 13,404 / 349,478 | critical (critical 3,397) | P2 3,335, P8 62 | #15151 New_York, 2 events, KWD (3 dec.), P2_C_migratedMidMonth |
| direct deposit reading (D19/D22 with a direct deposit) | 33 | 3,353 | 12,872 | 6,194 / 6,665 / 13 | 4,717,619 / 11,300 / 233,036 | critical (critical 2,971, low 13, medium 369) | P10 25, P2 2,805, P8 523 | #6035 New_York, 1 events, USD (2 dec.), P2_cash_d19Yes |
| D19 answer at a balance (reading with the answer) | 4 | 983 | 4,868 | 3,011 / 1,857 / 0 | 9,405,469 / 17,086 / 515,409 | critical (critical 983) | P2 983 | #26644 Auckland, 2 events, USD (2 dec.), P2_Short_d19WrongAnswer |
| G-enteredAhead (payRest) | 9 | 790 | 3,117 | 2,370 / 747 / 0 | 1,000,466 / 7,779 / 189,073 | critical (critical 788, high 2) | P2 790 | #28306 Auckland, 1 events, USD (2 dec.), P2_DueBeforeP_payRest |
| G-heldLater | 16 | 333 | 1,567 | 1,167 / 400 / 0 | 2,568,667 / 6,439 / 171,260 | critical (critical 333) | P2 322, P5 4, P8 7 | #6323 New_York, 3 events, GBP (2 dec.), P2_DueBeforeP_v1PhoneBalance |
| G7 graph dragged day / later days | 2 | 1,528 | 1,566 | 1,559 / 7 / 0 | 33,156,882 / 1 / 1,490 | critical (critical 1,528) | P7 1,528 | #8991 New_York, 0 events, USD (2 dec.), P7_dayD_graphDraggedDay |
| G-enteredAhead (income+cardPayment) | 1 | 291 | 1,497 | 804 / 693 / 0 | 2,573,151 / 16,801 / 435,321 | critical (critical 291) | P2 291 | #22941 New_York, 5 events, USD (2 dec.), P2_cash_cardRefundD21 |
| G-enteredAhead (tickPay) | 11 | 333 | 1,257 | 468 / 789 / 0 | 1,172,620 / 25,124 / 536,255 | critical (critical 309, medium 24) | P2 309, P8 24 | #1247 New_York, 1 events, USD (2 dec.), P2_Exp_d19Setup |
| G-enteredAhead (takeFromSavings+moveToSavings) | 2 | 70 | 614 | 130 / 484 / 0 | 739,790 / 19,523 / 190,301 | critical (critical 70) | P2 70 | #77371 UTC, 2 events, USD (2 dec.), P2_A_takeout |
| legacy month (other) | 2 | 150 | 488 | 341 / 147 / 0 | 1,300,935 / 44,168 / 412,000 | critical (critical 150) | P2 50, P5 100 | #51017 Honolulu, 1 events, JPY (0 dec.), P5_noShortfall_cardCreditD21 |
| tick with another amount (typed, D10 link) | 7 | 208 | 418 | 95 / 223 / 100 | 52,682 / 279 / 52,682 | critical (high 59, critical 149) | P2 207, P8 1 | #568 New_York, 1 events, USD (2 dec.), P2_H_horizonD23 |
| MR-34 set savings represented as reset + move (open; found P5_noShortfall_setSavings.json) | 1 | 59 | 245 | 107 / 138 / 0 | 2,361,632 / 7,974 / 352,291 | critical (critical 59) | P10 59 | #31286 Auckland, 3 events, USD (2 dec.), P2_R_setSavings |
| G-enteredAhead (tickBill+spend) | 1 | 124 | 245 | 99 / 146 / 0 | – / – / – | critical (critical 124) | P2 124 | #45884 Auckland, 3 events, KRW (0 dec.), P2_DueBeforeP_d19No |
| D:hiddenMinute (a tick made later the same day; P-1) | 6 | 106 | 238 | 238 / 0 / 0 | 1,412,497 / 44,510 / 569,018 | critical (critical 106) | P5 97, P8 9 | #62832 Honolulu, 2 events, KRW (0 dec.), P5_noShortfall_d7 |
| adapter: delete of an earlier goal change (toApp.ts) | 11 | 21 | 169 | 91 / 78 / 0 | 1,157,679 / 88,440 / 734,998 | low (harness) (low (harness) 21) | P2 21 | #8916 New_York, 3 events, USD (2 dec.), P2_SaveM_d19Setup |
| G-enteredAhead (spend+tickPay) | 1 | 14 | 31 | 26 / 5 / 0 | 2,490,719 / 174,311 / 2,490,719 | critical (critical 14) | P2 14 | #1928 New_York, 3 events, USD (2 dec.), P2_Exp_d19No |
| D-older (card payment answered older debt; order within a day) | 2 | 8 | 30 | 30 / 0 / 0 | 24,976 / 643 / 24,976 | critical (critical 8) | P6 8 | #24783 New_York, 3 events, USD (2 dec.), P6_applePay_entryMethod |
| R-4 tick then 'didn't come' skip of one pay occurrence (model-changes.md R-4, README gap) | 1 | 3 | 16 | 1 / 15 / 0 | 44,711 / 44,711 / 44,711 | critical (critical 3) | P2 3 | #44014 Auckland, 3 events, USD (2 dec.), P2_SaveM_cardCreditD21 |
| G-payTickAhead (README gap, triage-1; as six-checks #75024) | 1 | 3 | 3 | 0 / 3 / 0 | 8,091,764 / 174,455 / 8,091,764 | medium (medium 3) | P11 3 | #70319 Honolulu, 2 events, KRW (0 dec.), P11_B_d19-payNo |
| D19 Yes then skip (README gap, triage-2 #4495), variant: a bill answered Yes at setup, skipped, then ticked: the app takes the tick out of B again (models: B unchanged) | 1 | 1 | 1 | 0 / 1 / 0 | 13,059 / 13,059 / 13,059 | medium (medium 1) | P11 1 | #10750 New_York, 2 events, KWD (3 dec.), P11_B_d19-billYes |
| Q5 legacy leftover kept as savings, next month short | 1 | 1 | 1 | 1 / 0 / 0 | 8,232 / 8,232 / 8,232 | critical (critical 1) | P4 1 | #20885 New_York, 1 events, USD (2 dec.), P4_committed_migratedMidMonth |

**Run B: smallest examples of root causes that have no row above.** The classifier puts each category under the root of its smallest shrunk example, so these combinations appear only as examples. Each is a case of the G-enteredAhead family, G-D19NoThenD7 or class F (§5.1):

| Root cause | Smallest example | Events | Currency | Category |
|---|---|---|---|---|
| G-D19NoThenD7 (README gap, triage-2 #4956) | #54269 Honolulu | 4 | KWD (3 dec.) | P2_B_d19Setup |
| G-enteredAhead (cardPayment+income) | #5663 New_York | 21 | JPY (0 dec.) | P2_C_incomeAhead |
| G-enteredAhead (cardSpend+cardPayment) | #62805 Honolulu | 9 | KWD (3 dec.) | P2_C_d19Unanswered |
| G-enteredAhead (income) | #55213 Honolulu | 3 | USD (2 dec.) | P2_A_v1PhoneBalance |
| G-enteredAhead (income+payRest) | #47686 Auckland | 5 | USD (2 dec.) | P2_Ahead_d22Delete |
| G-enteredAhead (income+tickBill) | #50374 Honolulu | 34 | USD (2 dec.) | P2_runOut_incomeAhead |
| G-enteredAhead (spend): the automatic label. The hand trace (`final/it2/bin/remapB.cjs`) attributes this example to **F:tickOrCardDate (class F / P-2)**: a pay of Jan 31 ticked after the Feb 1 balance and answered No; dating the tick in its due month makes it pass. It is **not** BR-6 (fixed, MR-77) | #99844 UTC | 5 | USD (2 dec.) | P2_Ahead_d19Unanswered |
| G-enteredAhead (takeFromSavings+tickBill) | #45662 Auckland | 4 | JPY (0 dec.) | P2_DueBeforeP_takeout |
| G-enteredAhead (tickBill+takeFromSavings) | #74554 Honolulu | 4 | BHD (3 dec.) | P2_B_takeout |

## 6. Timings and performance

| Run | Wall time (HST, 2026-12-19) | Seconds | Per scenario per core | Threads |
|---|---|---|---|---|
| Run A | 05:16:29 – 10:01:20 | 17,091 (New York 15,461; Auckland 1,630) | 1,509 ms (NY), 1,514 ms (AKL) | 10 |
| Run B | 10:01:35 – 14:22:10 | 15,635 (New York 4,008; Auckland 4,108; Honolulu 3,724; UTC 3,794) | 1,530 / 1,567 / 1,447 / 1,459 ms | 10 |

Each figure includes all eleven properties and the shrinking of the reported examples.

Classification on 2026-12-21:
- the classifier took 17 s;
- the targeted rereads of 27,694 scenarios took 16 min on 10 processes.

The previous 110,000-budget run needed 3,580 ms per scenario per core, with eight properties.

## 7. Comparison with the previous 110,000-budget run (2026-12-16, before this round)

Source: `/private/tmp/claude-501/s/765621734997/scratchpad/baseline-1217/p100k.txt`, the run reported in the old validation report §4. It used the same seed (20261216) and the same indices: New York #0–99,999 plus Auckland #0–9,999.

The generated budgets are **not identical** to Run A's, for two reasons:
- The contract stage added the rules-version-2 events to `gen.ts`: D19 answers, edits, version-1 phones and migrations. In fixlog-R2-regressions' words, "the contract stage's generator changes events for half of the seeds".
- The fix-1 stage then fixed G1–G3.

So the comparison is by property totals only, not budget by budget.

| Property | 2026-12-16: pass / fail / skip (checks) | Final Run A: pass / fail / skip (checks) | Why it moved |
|---|---|---|---|
| P1 | 110,000 / **0** / 0 (13,457,754) | 110,000 / **0** / 0 (13,713,075) | – |
| P2 | 62,685 / **47,315** / 0 (32,312,416) | 86,694 / **23,306** / 0 (33,520,850) | Classes A, B, C, E and H were settled by D19–D23 and built. The regression tests of all 83 MR rows pass in strict mode. What remains is the README gaps of §5 |
| P3 | 105,443 / **4,557** / 0 (13,087,908) | 96,548 / **13,452** / 0 (13,354,701) | 13,451 of the 13,452 are the `cardPayL` probe, rewritten for D21 (test-changes.md, row "P3 cardPayL", D21 point 3). It now meets card payments dated before card tracking: Appendix A.4.10, always understating, max 7,003. The old failures (class C, todayLeft, tickL, balanceB, checkM/H) are 0 |
| P4 | 70,901 / **750** / 38,349 (4,569,670) | 71,556 / **8** / 38,436 (4,599,850) | P4 `B` 740 → 0; `committed` 12 → 8 (Q5) |
| P5 | 107,082 / **2,918** / 0 (1,183,722) | 109,342 / **658** / 0 (1,396,528) | Classes A and B are gone; what remains is §5's gaps (P-1, P-2, G-d11, v1 emulation) |
| P6 | 108,361 / **11** / 1,628 (3,357,328) | 108,370 / **1** / 1,629 (3,357,104) | Of the 11, 7 are fixed by D21 (credit by default); 1 remains in this run (#24514, D-older) |
| P7 | 110,000 / **0** / 0 (5,218,059) | 108,398 / **1,602** / 0 (6,587,841) | P7 was redefined by D24 (`before`, `frozen`, `dayD`, `after`). Its D24 checks are 0. The 1,602 are `dayD` and `after`, README gap G7 |
| P8 | 97,477 / **12,523** / 0 (598,453) | 105,459 / **4,541** / 0 (560,521) | They follow L and A (class I) |
| P9, P10, P11 | not in that run | §2 | New properties of this round (D20, D22, D19) |
| Time | 35,939.9 s + 781.7 s (3,580 ms per scenario per core) | 15,461 s + 1,630 s (1,509 / 1,514 ms) | Harness stage (g) |

## 8. Comparison with the pre-freeze Run A and with iteration 1

### 8.1 Against the pre-freeze Run A (superseded; it mixed code versions)

Sources: `runs-r2/A.json` against `final/it2/A.json` (`cls/cmpruns-preA.txt`, `cls/cmpchunks-preA.txt`). Same seed and indices.

**Failing scenarios** went down or stayed the same in every property:

| Property | Pre-freeze → final |
|---|---|
| P2 | 24,650 → 23,306 |
| P3 | 13,470 → 13,452 |
| P5 | 665 → 658 |
| P8 | 4,741 → 4,541 |
| P9 | 2,935 → 2,932 |
| P10 | 8,630 → 8,564 |
| P10 B | 31 → 14 |
| P11 | 19 → 8 |
| P1, P4, P6, P7 | unchanged |

**Failed checks** also went down or stayed: P2 623,106 → 603,981; P3 34,365 → 34,175; P8 5,849 → 5,617; P10 19,582 → 19,280; P11 19 → 8; P9 `rerun` 1 → 0.

- Categories: 0 new, 10 up (all in scenarios the generator fix changed), 221 down, 7 gone.
- Chunk × sub-check cells: 8,014 the same, 1,343 fewer, and **3 that rose by one scenario**:
  - New York chunk 15000, P8 `verdict@most+1` (#15066), and Auckland chunk 7682, P2 `runOut` (#7827). Both were traced in iteration 1 with the old and the new code; neither newly fails.
  - New York chunk 96000, P7 `dayD`: #96598, a scenario the generator fix changed, G7.
- **No scenario newly fails.**

### 8.2 Against iteration 1 (freeze `2d9b5a90…`, superseded)

`src/`, `model.ts` and `model2.ts` are byte-identical between the two iterations. Only the generator changed (G1–G3).

**An exact identity check, cell by cell.** For every 1,000-scenario chunk, property and sub-check:

iteration 2 = iteration 1 + (after − before), summed over the generator-changed scenarios of that chunk.

| Comparison | Cells | Identity holds | Differs |
|---|---|---|---|
| Run A, chunk × property × sub-check and pass/fail/skip (`cls/predict-A.txt`) | 13,650 | 13,650 | **0** |
| Run B, the same (`cls/predict-B.txt`) | 12,600 | 12,600 | **0** |
| Both runs, chunk × property × sub-check × cause tag (`cls/predictcat.txt`) | 67,472 | 67,472 | **0** |

**What the generator fix changed.** It changed 398 scenario-zone pairs. Among them:
- 6 newly fail a sub-check: 20261216 NY #60428 (P10 delta, class D), NY #96598 (P7 dayD, G7), 762764649 AKL #26941 (P2, D21), #32283 (P5, P8, P9 history, D20), #36791 (P2 most, D21) and #45837 (P2 R, P10 delta, class D). None is in a must-be-0 check.
- Many more newly pass.

**Property totals, iteration 1 → iteration 2:**
- Run A: P2 23,344 → 23,306; P5 662 → 658; P8 4,556 → 4,541; P9 2,933 → 2,932; P10 8,577 → 8,564; P11 8 → 8.
- Run B: P2 21,133 → 21,099; P5 568 → 567; P7 1,518 → 1,517; P8 4,107 → 4,095; P10 7,525 → 7,520.

**Root causes:** 0 new. Two are gone: generator #64801 and generator #46, both removed by G1–G3.

**Shrunk examples:** 3,207 of 3,239 are the same as in iteration 1 (`cls/shrinkcmp.txt`).

## 9. The user's items, in these runs

| Item | Measured by | Run A: failed / checks | Run B: failed / checks |
|---|---|---|---|
| Reconciliation is idempotent | P9 `rerun` + `rerunNumbers` + `idempotent` + `interrupted` (also C-1 in the six-checks suite) | 0 / 100,610 | 0 / 91,692 |
| Repeated migrations never change financial results | the same four P9 sub-checks (`rerunNumbers` compares every number) | 0 / 100,610 | 0 / 91,692 |
| Multiple balance updates within the same month | P7 `frozen` (past days stay fixed across a later balance) | 0 / 484,450 | 0 / 440,130 |
| Same-day Yes/No answers persist correctly | P11 `B` | 8 / 53,726 | 6 / 48,730 |
| Historical entries cannot incorrectly alter a reconciled balance | P10 `B` | 14 / 24,964 | 12 / 22,500 |
| All newly discovered failures become permanent tests | C-6 inventory, 435 records | 0 without a test | (same) |
| The graph (D24) | P7 `before` | 0 / 1,065,812 | 0 / 964,713 |

The P10 B and P11 B failures:
- P-3 with D11: 11;
- P-10: 25;
- G-payTickAhead: 2;
- P-13: 1;
- class D: 1.

Each is a README item awaiting the user (§5.1), saved as a found file and/or a todo test.

The dedicated six-checks suite gives the same verdict on 8,000 scenarios in four zones ([release-readiness.md](release-readiness.md), first section).

## 10. Appendix: every sub-check of both runs

The classifier's per-sub-check tables (`final/it2/clsA/tables-A.md`, `final/it2/clsB/tables-B.md`), verbatim. The per-category tables (sub-check × cause tag) are in [runs-r2-categories.md](runs-r2-categories.md).

#### Run A, P1 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| A | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkH | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkL | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkM | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| integers | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| most | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| SaveHeld | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| Short | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| sixIdentity | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### Run A, P2 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| cash | 1,523,675 | 110,000 | 88,064 | 17,953 | 45,849 / 42,215 / 0 | 9,653 / 10,579 | 10,797,586 | 16,443 | 400,069 |
| A | 1,523,675 | 110,000 | 86,199 | 17,056 | 44,173 / 42,026 / 0 | 8,598 / 10,549 | 10,797,586 | 16,699 | 400,454 |
| L | 1,523,675 | 110,000 | 85,384 | 15,985 | 47,534 / 37,850 / 0 | 8,834 / 8,968 | 11,686,831 | 18,802 | 476,759 |
| B | 1,523,675 | 110,000 | 36,478 | 12,118 | 11,317 / 25,161 / 0 | 4,241 / 8,730 | 9,320,744 | 18,712 | 538,576 |
| R | 1,523,675 | 110,000 | 84,050 | 12,016 | 49,334 / 34,716 / 0 | 7,571 / 5,281 | 9,896,241 | 27,303 | 682,739 |
| Short | 1,523,675 | 110,000 | 46,832 | 10,184 | 22,666 / 24,166 / 0 | 4,925 / 6,365 | 8,646,271 | 18,369 | 457,268 |
| most | 1,523,675 | 110,000 | 41,623 | 9,849 | 22,799 / 18,824 / 0 | 5,072 / 5,714 | 10,797,586 | 16,082 | 312,973 |
| Rcv | 1,523,675 | 110,000 | 21,464 | 5,775 | 14,543 / 6,921 / 0 | 3,330 / 2,575 | 10,466,017 | 170,815 | 1,281,552 |
| S | 1,523,675 | 110,000 | 39,958 | 4,532 | 19,988 / 19,970 / 0 | 2,537 / 2,422 | 8,646,271 | 25,872 | 459,448 |
| Due | 1,523,675 | 110,000 | 16,594 | 3,336 | 14,817 / 1,777 / 0 | 2,224 / 1,161 | 4,818,208 | 6,640 | 122,508 |
| DueBeforeP | 1,523,675 | 110,000 | 16,630 | 3,328 | 14,877 / 1,753 / 0 | 2,294 / 1,079 | 4,336,504 | 6,660 | 123,604 |
| runOut | 1,523,675 | 110,000 | 7,422 | 3,253 | 3,223 / 4,199 / 0 | 1,398 / 2,052 | – | – | – |
| SaveHeld | 1,523,675 | 110,000 | 9,184 | 3,181 | 4,239 / 4,945 / 0 | 1,714 / 1,710 | 1,482,593 | 10,367 | 134,874 |
| SaveNow | 1,523,675 | 110,000 | 8,860 | 3,107 | 4,048 / 4,812 / 0 | 1,643 / 1,653 | 1,482,593 | 10,502 | 135,853 |
| Exp | 1,523,675 | 110,000 | 6,652 | 2,551 | 6,575 / 77 / 0 | 2,521 / 44 | 7,365,849 | 87,799 | 1,081,428 |
| C | 1,523,675 | 110,000 | 7,109 | 1,324 | 6,194 / 915 / 0 | 947 / 389 | 4,296,448 | 11,429 | 298,080 |
| Ahead | 1,523,675 | 110,000 | 1,131 | 548 | 888 / 243 / 0 | 377 / 180 | 1,666,319 | 4,066 | 182,268 |
| H | 1,523,675 | 110,000 | 99 | 63 | 0 / 0 / 99 | 0 / 0 | – | – | – |
| P | 1,523,675 | 110,000 | 85 | 59 | 0 / 0 / 85 | 0 / 0 | – | – | – |
| SaveM | 1,523,675 | 110,000 | 163 | 30 | 81 / 82 / 0 | 15 / 20 | 1,585,143 | 42,124 | 338,057 |
| LB | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| U | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### Run A, P3 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| cardPayL | 318,559 | 110,000 | 34,147 | 13,451 | 0 / 34,147 / 0 | 0 / 13,451 | 7,003 | 703 | 7,003 |
| addThenDelete | 2,798,798 | 92,039 | 28 | 2 | 26 / 2 / 0 | 2 / 1 | 119,888 | 28,324 | 119,888 |
| balanceB | 617,211 | 99,235 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| cardPayToday | 90,810 | 40,623 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkH | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkM | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| entryOrder | 2,921,068 | 102,274 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| most | 1,523,675 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| purchaseL | 318,559 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| tickL | 235,240 | 94,999 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| todayLeft | 1,483,431 | 109,563 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### Run A, P4 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| committed | 180,236 | 71,564 | 8 | 8 | 8 / 0 / 0 | 8 / 0 | 24,226 | 2,621 | 24,226 |
| B | 4,419,614 | 71,564 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### Run A, P5 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| noShortfall | 698,264 | 66,732 | 1,442 | 658 | 1,442 / 0 / 0 | 658 / 0 | 3,254,236 | 75,868 | 581,678 |
| todayPositive | 698,264 | 66,732 | 1,227 | 541 | 1,227 / 0 / 0 | 541 / 0 | 1,102,748 | 9,416 | 118,686 |

#### Run A, P6 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| applePay | 839,276 | 106,357 | 2 | 1 | 2 / 0 / 0 | 1 / 0 | 3,586 | 3,586 | 3,586 |
| partner | 839,276 | 106,357 | 2 | 1 | 2 / 0 / 0 | 1 / 0 | 3,586 | 3,586 | 3,586 |
| quickAdd | 839,276 | 106,357 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| receipt | 839,276 | 106,357 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### Run A, P7 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| dayD | 218,139 | 102,000 | 1,556 | 1,507 | 1,544 / 10 / 2 | 1,495 / 10 | 24,878,247 | 1 | 1 |
| after | 1,829,073 | 94,116 | 110 | 110 | 110 / 0 / 0 | 110 / 0 | 451,051 | 5,191 | 111,172 |
| before | 1,065,812 | 102,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| dragToday | 2,990,367 | 110,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| frozen | 484,450 | 79,605 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### Run A, P8 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| verdict@most+1 | 116,848 | 67,567 | 2,598 | 2,360 | 2,598 / 0 / 0 | 2,360 / 0 | – | – | – |
| verdict@most | 116,677 | 67,469 | 2,385 | 2,243 | 0 / 2,385 / 0 | 0 / 2,243 | – | – | – |
| verdict@todayLeft+1 | 216,178 | 110,000 | 420 | 409 | 232 / 188 / 0 | 228 / 187 | – | – | – |
| verdict@todayLeft | 110,818 | 65,182 | 214 | 211 | 214 / 0 / 0 | 211 / 0 | – | – | – |

#### Run A, P9 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| history | 49,404 | 16,468 | 5,047 | 2,932 | 2,328 / 2,719 / 0 | 1,992 / 2,190 | 5,923,139 | 21,322 | 624,555 |
| entries | 16,468 | 16,468 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| idempotent | 16,468 | 16,468 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| interrupted | 32,936 | 16,468 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| model | 25,603 | 19,496 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| rerun | 25,603 | 19,496 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| rerunNumbers | 25,603 | 19,496 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| version | 58,539 | 23,708 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### Run A, P10 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| delta | 3,753,651 | 75,810 | 19,252 | 8,551 | 12,728 / 6,524 / 0 | 7,689 / 1,868 | 9,896,241 | 20,434 | 537,091 |
| B | 24,964 | 22,568 | 14 | 14 | 14 / 0 / 0 | 14 / 0 | 1,293,786 | 436,061 | 1,293,786 |
| modelB | 24,964 | 22,568 | 14 | 14 | 0 / 0 / 14 | 0 / 0 | 1,293,786 | 436,061 | 1,293,786 |

#### Run A, P11 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| B | 53,726 | 36,319 | 8 | 8 | 6 / 2 / 0 | 6 / 2 | 402,291 | 45,520 | 402,291 |
| modelB | 53,726 | 36,319 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |


#### Run B, P1 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| A | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkH | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkL | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkM | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| integers | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| most | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| SaveHeld | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| Short | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| sixIdentity | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### Run B, P2 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| cash | 1,382,275 | 100,000 | 80,596 | 16,342 | 41,283 / 39,313 / 0 | 8,750 / 9,653 | 10,392,788 | 16,088 | 403,725 |
| A | 1,382,275 | 100,000 | 78,946 | 15,546 | 39,794 / 39,152 / 0 | 7,805 / 9,625 | 10,392,788 | 16,249 | 406,703 |
| L | 1,382,275 | 100,000 | 78,254 | 14,562 | 42,987 / 35,267 / 0 | 8,098 / 8,182 | 10,392,788 | 18,299 | 467,202 |
| B | 1,382,275 | 100,000 | 33,452 | 11,104 | 10,294 / 23,158 / 0 | 3,955 / 7,891 | 10,392,788 | 18,556 | 564,860 |
| R | 1,382,275 | 100,000 | 75,005 | 10,725 | 42,943 / 32,062 / 0 | 6,579 / 4,821 | 15,388,749 | 26,454 | 702,532 |
| Short | 1,382,275 | 100,000 | 42,651 | 9,270 | 20,313 / 22,338 / 0 | 4,414 / 5,862 | 7,389,395 | 18,286 | 435,228 |
| most | 1,382,275 | 100,000 | 38,312 | 8,992 | 20,612 / 17,700 / 0 | 4,713 / 5,166 | 10,392,788 | 15,243 | 340,727 |
| Rcv | 1,382,275 | 100,000 | 19,563 | 5,284 | 13,118 / 6,445 / 0 | 3,004 / 2,384 | 10,496,921 | 173,442 | 1,366,014 |
| S | 1,382,275 | 100,000 | 37,098 | 4,145 | 18,261 / 18,837 / 0 | 2,285 / 2,277 | 8,344,636 | 25,555 | 440,967 |
| DueBeforeP | 1,382,275 | 100,000 | 16,005 | 3,129 | 14,199 / 1,806 / 0 | 2,147 / 1,011 | 9,723,494 | 6,492 | 100,568 |
| Due | 1,382,275 | 100,000 | 15,917 | 3,101 | 14,143 / 1,774 / 0 | 2,084 / 1,045 | 6,911,767 | 6,492 | 100,568 |
| runOut | 1,382,275 | 100,000 | 7,031 | 3,006 | 2,886 / 4,145 / 0 | 1,247 / 1,965 | – | – | – |
| SaveHeld | 1,382,275 | 100,000 | 8,555 | 2,969 | 3,993 / 4,562 / 0 | 1,587 / 1,618 | 1,280,984 | 10,493 | 116,443 |
| SaveNow | 1,382,275 | 100,000 | 8,283 | 2,913 | 3,797 / 4,486 / 0 | 1,523 / 1,566 | 1,280,984 | 10,431 | 117,200 |
| Exp | 1,382,275 | 100,000 | 6,162 | 2,362 | 6,101 / 61 / 0 | 2,334 / 40 | 8,177,829 | 78,790 | 1,026,905 |
| C | 1,382,275 | 100,000 | 6,106 | 1,202 | 5,172 / 934 / 0 | 822 / 398 | 3,485,639 | 11,110 | 251,046 |
| Ahead | 1,382,275 | 100,000 | 970 | 480 | 730 / 240 / 0 | 330 / 157 | 7,686,734 | 4,587 | 233,975 |
| P | 1,382,275 | 100,000 | 105 | 66 | 0 / 0 / 105 | 0 / 0 | – | – | – |
| H | 1,382,275 | 100,000 | 98 | 58 | 0 / 0 / 98 | 0 / 0 | – | – | – |
| SaveM | 1,382,275 | 100,000 | 207 | 27 | 111 / 96 / 0 | 18 / 13 | 1,157,679 | 72,551 | 275,825 |
| LB | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| U | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### Run B, P3 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| cardPayL | 289,576 | 100,000 | 31,549 | 12,426 | 0 / 31,549 / 0 | 0 / 12,426 | 7,003 | 703 | 7,003 |
| addThenDelete | 2,543,994 | 83,925 | 12 | 1 | 12 / 0 / 0 | 1 / 0 | 38,979 | 38,979 | 38,979 |
| balanceB | 560,229 | 90,251 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| cardPayToday | 82,272 | 36,914 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkH | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| checkM | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| entryOrder | 2,652,926 | 93,145 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| most | 1,382,275 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| purchaseL | 289,576 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| tickL | 213,494 | 86,173 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| todayLeft | 1,344,026 | 99,546 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### Run B, P4 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| committed | 163,411 | 64,986 | 2 | 2 | 2 / 0 / 0 | 2 / 0 | 8,232 | 1,574 | 8,232 |
| B | 4,009,245 | 64,986 | 1 | 1 | 1 / 0 / 0 | 1 / 0 | 15,414 | 15,414 | 15,414 |

#### Run B, P5 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| noShortfall | 633,791 | 60,598 | 1,274 | 567 | 1,274 / 0 / 0 | 567 / 0 | 2,476,171 | 90,706 | 580,258 |
| todayPositive | 633,791 | 60,598 | 1,099 | 478 | 1,099 / 0 / 0 | 478 / 0 | 897,277 | 9,836 | 158,603 |

#### Run B, P6 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| applePay | 763,164 | 96,707 | 15 | 4 | 15 / 0 / 0 | 4 / 0 | 24,976 | 643 | 24,976 |
| partner | 763,164 | 96,707 | 15 | 4 | 15 / 0 / 0 | 4 / 0 | 24,976 | 643 | 24,976 |
| quickAdd | 763,164 | 96,707 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| receipt | 763,164 | 96,707 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### Run B, P7 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| dayD | 198,151 | 92,690 | 1,471 | 1,433 | 1,464 / 7 / 0 | 1,426 / 7 | 33,156,882 | 1 | 1 |
| after | 1,659,321 | 85,363 | 95 | 95 | 95 / 0 / 0 | 95 / 0 | 1,719,040 | 3,672 | 106,777 |
| before | 964,713 | 92,690 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| dragToday | 2,734,270 | 100,000 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| frozen | 440,130 | 72,337 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### Run B, P8 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| verdict@most+1 | 106,268 | 61,450 | 2,269 | 2,115 | 2,269 / 0 / 0 | 2,115 / 0 | – | – | – |
| verdict@most | 106,135 | 61,379 | 2,168 | 2,028 | 0 / 2,168 / 0 | 0 / 2,028 | – | – | – |
| verdict@todayLeft+1 | 196,515 | 100,000 | 383 | 375 | 199 / 184 / 0 | 195 / 183 | – | – | – |
| verdict@todayLeft | 100,905 | 59,338 | 165 | 161 | 165 / 0 / 0 | 161 / 0 | – | – | – |

#### Run B, P9 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| history | 44,790 | 14,930 | 4,485 | 2,612 | 2,069 / 2,416 / 0 | 1,824 / 1,990 | 6,059,627 | 17,756 | 562,283 |
| entries | 14,930 | 14,930 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| idempotent | 14,930 | 14,930 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| interrupted | 29,860 | 14,930 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| model | 23,451 | 17,825 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| rerun | 23,451 | 17,825 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| rerunNumbers | 23,451 | 17,825 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |
| version | 53,311 | 21,530 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |

#### Run B, P10 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| delta | 3,385,329 | 68,838 | 17,031 | 7,509 | 11,208 / 5,823 / 0 | 6,721 / 1,642 | 11,269,456 | 20,419 | 586,486 |
| modelB | 22,500 | 20,343 | 13 | 13 | 0 / 0 / 13 | 0 / 0 | 710,188 | 164,846 | 710,188 |
| B | 22,500 | 20,343 | 12 | 12 | 12 / 0 / 0 | 12 / 0 | 710,188 | 159,062 | 710,188 |

#### Run B, P11 per sub-check

| Sub-check | Checks made | Scenarios checked | Failed checks | Failing scenarios | Over / under / neither (checks) | Scenarios over / under | \|diff\| max | median | p95 (minor units) |
|---|---|---|---|---|---|---|---|---|---|
| B | 48,730 | 33,090 | 6 | 6 | 2 / 4 / 0 | 2 / 4 | 8,091,764 | 13,059 | 8,091,764 |
| modelB | 48,730 | 33,090 | 0 | 0 | 0 / 0 / 0 | 0 / 0 | – | – | – |


## 11. HISTORY (superseded runs; not the final results)

These runs are kept for the record only. **No number above comes from them.**

| Run | When | Code | Status |
|---|---|---|---|
| Previous 110,000-budget run | started 2026-12-16 23:42, ended 09:54 the next morning | the round-1 code (old validation report §4) | Superseded. Compared in §7 |
| **Pre-freeze Run A** (seed 20261216, 100,000 NY + 10,000 AKL) | 2026-12-18 | the **live working tree** while the big-runs stage was editing code, so its numbers **mix code versions** | Superseded. It found BR-1 (#7771, #15066 billYes), BR-2 (#72404 P9 rerun) and the P11 #5391 class, then BR-3 to BR-6 (finish-fixes). Results: `runs-r2/A.txt`, `A.json`. Compared in §8.1 |
| **Run B on a stale snapshot** (seed 762764649) | started 2026-12-18 07:06, stopped after less than 2 hours | a snapshot taken before the big-runs fixes | **Void.** Its partial results were never used |
| finish-fixes final runs | 2026-12-18 | `ff/code-fix2` (sorted hash `6c86058c…`) | Superseded by the six-checks fixes (MR-78 to MR-83) |
| six-checks final run | 2026-12-18 | codeVersion `94e15498e9d8a71674aa5f45853ab6bd9cbda074` (568 files) | Superseded by iteration 1 |
| **Iteration 1** (freeze `2d9b5a90b67661497730608aba0291f55d968e986e4432259ff413fbfc636020`) | 2026-12-18 | git HEAD `1a8da519…` plus diff; codeVersion `94e15498…`; fingerprint `18a0094942bbb9ab` | Complete, but it found three new problems: the R-6 model disagreement, #10750 (D19 Yes, skip, tick) and generator faults #46, #86403 and #82243. Stage fix-1 recorded the first two as PROPOSED P-12 and P-13 and fixed the third (G1–G3). Its results are in `final/it1/results.md`. Compared in §8.2 |
| **Iteration 2** (freeze `008f20c6…ffaa501780`) | 2026-12-19 02:22 – 14:22; classified 2026-12-21 | §0 | **The final run. Every number on this page comes from it.** |
