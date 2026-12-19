# Fix log, round 2: stage fix-1 (final validation, iteration 1; 2026-12-19)

Task: the frozen run of the final validation (iteration 1, freeze `2d9b5a90b67661497730608aba0291f55d968e986e4432259ff413fbfc636020`, results `/private/tmp/claude-501/s/765621734997/scratchpad/final/it1/results.md`) found three new problems. For each: shrink, hand-compute from the README, save a permanent test, fix (app, or a reference model only per rule 1), re-run its failing indices before and after. Check that nothing edits the working tree. Re-run the six-checks suite. No long runs (the next iteration reruns everything on a new freeze).

Rules kept: no file under `src/` changed (the app is byte-identical to the freeze); `tests/money/model.ts` and `tests/money/model2.ts` unchanged (model-changes.md has a reading, R-6, and no change row); no expected value of an existing test changed; no package changes; no commit, no `git add`, no stash, no deploy; no strings added (i18n unchanged).

## 1. The working tree

- **At the start of the stage** (Sat Dec 19, 01:18 HST) the working tree's manifest (`final/bin/manifest.sh`: src, tests, scripts, functions and the root config files) was **byte-identical to the freeze**: sha256 `2d9b5a90b676…`, the same 655 lines (`/private/tmp/claude-501/s/765621734997/scratchpad/fix1/manifest-start.txt`).
- `git` HEAD had moved from `1a8da51` to **`035155f` ("u", Noah Duran, Fri Dec 18 17:29:40 HST)**, made after the freeze (12:48) and after the run. It committed exactly the frozen tree (1a8da51 + the uncommitted changes the freeze recorded: `git status` was clean and the manifest equal). It is the user's own commit; nothing else changed the tree.
- The run's watcher (`final/it1/watch.sh`) had stopped (`CHAIN-DONE`); its last check (00:54:42) matched the freeze. No process of the earlier stages is running: the processes are the editors (VS Code, Cursor), `expo start`, watchman, git fsmonitor and caffeinate, none of which writes to `src/` or `tests/`.
- **During this stage** the tree changed only by this stage's edits (§5). The final manifest is `/private/tmp/claude-501/s/765621734997/scratchpad/fix1/manifest-final.txt`, sha256 `008f20c6da16963ecb1fecf26e2166caca88beb44e98dec547e2a0ffaa501780`; against the freeze: `tests/money/gen.ts`, `tests/money/run.ts`, `tests/money/finalChecks.ts` changed; `tests/regressionsFinalFix.test.mts`, `tests/money/found/P11_B_d19-billYesSkipThenTick.json` and 8 files in `tests/money/found/oracles/` added. `finalChecks.ts codeVersion()` = `9994e27b87f4fb6d445472e1d71afc920cf17a04` (577 files); `run.ts codeFingerprint()` = `749d734e50818b07`.

## 2. The three problems

### 2.1 The reference models disagree on a part-paid bill on a version-1 balance's day (R-6)

- **What**: in a legacy month, a bill by hand due on the day of a version-1 balance is ticked below its amount before that balance. model.ts and the app take the unpaid rest out of B after the balance; model2.ts reads the part tick as settling the occurrence. 229 of the oracle comparison's 235 field disagreements, 6 of its 20,000 scenarios (seed 762764649 #749, #1403, #3101, #3740, #6421; seed 20261216 #4835); |diff| max 185,290, median 386, p95 185,290 minor units.
- **Hand calculation** (#749, BHD, 2 events, shrunk): Streaming 89.643 due Dec 31, 2028, ticked 37.291 at 16:11; version-1 balance 146.867 at 20:11; migration Jan 1, 2029. Rest = 89.643 − 37.291 = 52.352. Reading 1 (§10.3 "for B as well", M3 (b) false, A.4.4): B = S = 146.867 − 52.352 = **94.515**. Reading 2 (D19 point 1, "ticked" items are not asked): B = S = **146.867**. L = −89.643 and A agree. In all six the B difference is exactly the unpaid rest: 386, 1,435, 120, 185,290, 335 and 52,352.
- **README**: the rules point both ways; no model change before the user rules (rule 1). Written up as **R-6** in model-changes.md and as **PROPOSED P-12** in README §8.5 (proposed: reading 1, the cautious one, which is the app's; if approved, model2.ts changes that one reading).
- **Permanent record**: the six shrunk scenarios with both models' values in `tests/money/found/oracles/ORA_R6_legacyPartTickV1Day-*.json`; `tests/regressionsFinalFix.test.mts` **FF-5** (active: app = model.ts = 94.515, model2.ts = 146.867, four zones; the other five differ by exactly the rest) and **FF-6** (one todo per file: "the two models agree"; fails with REGRESSION_STRICT=1). The suite's two known disagreements are saved the same way: `ORA_R4_payTickThenSkip-20261216-4378.json` (R-4) and `ORA_shareOrder_samePayDay-762764649-6328.json` (same-day share order). C-6 (finalChecks.ts `inventory`) now lists every file of `found/oracles/` (kind `oracles-found`).
- **Re-run of its indices** (models unchanged; none of the 8 scenarios is changed by the generator fix): disagreements before → after: #749 12 → 12, #1403 32 → 32, #3101 64 → 64, #3740 71 → 71, #6421 21 → 21, #6328 5 → 5 (seed 762764649, 205); 20261216 #4835 29 → 29, #4378 1 → 1 (30). Total 235 → 235. On the 40 scenarios below 10,000 that the generator fix changes, the models disagree 0 times before and after.

### 2.2 D19 Yes, then skip, then tick (#10750)

- **What** (Run B, New York, 2 events, KWD): Setup Aug 9, 2026 20:28 with 1,946.214; Water 13.059 weekly from Aug 9 answered "Yes, already in this balance"; 21:27 the Aug 9 Water is skipped; 23:14 it is ticked 13.059.
- **Hand calculation**: D19 point 5, "Answered Yes: the tick is the same money ... B does not change": B = **1,946.214** (both models). The app: 1,946.214 − 13.059 = **1,933.155** (the skip undid the Yes; the tick is new money out). Due afterwards 3 × 13.059 = 39.177 (Aug 16, 23, 30) in all three. Understated by 13.059 (the cautious side).
- **README**: a variant of the open gap "D19 Yes then skip" (triage-2 #4495, which has no later tick). Written up as **PROPOSED P-13** (README §8.5). No production change without the user's ruling.
- **Permanent record**: found `tests/money/found/P11_B_d19-billYesSkipThenTick.json` (open, replayed as a todo by moneyFound; fails with MONEY_STRICT=1) and **FF-4** (todo, four zones; fails with REGRESSION_STRICT=1).
- **Re-run**: #10750 before: P11 B and P3 cardPayL (A.4.10, known) fail; after: the same two. The scenario is not changed by the generator fix.

### 2.3 Generator and contract items (#46, #86403, #82243)

Three generator faults, fixed in `tests/money/gen.ts` (logged in test-changes.md). None draws a random number, and the third only removes answers, so only the scenarios they touch change (§3).

| # | Fault | Fix | Smallest example and hand reading |
|---|---|---|---|
| G1 | Two edits of one template for the same month were kept in draw order; the generator's schedule followed the first, the app and both models the later | each template's edits sorted by when they were made (`editMoments`) | #86403 (UTC, USD): Rent 3,006.33 on the 15th; Jan 4 "day 6 from February", Jan 26 "day 31 from February": February's rent is due Feb 29 (the later edit). The generator ticked "Feb 6". Now it ticks Feb 29. Same cause as the big runs' known #64801 (seed 20261216) |
| G2 | A tick could be made before the template edit that creates its occurrence | such a tick (payment of the rest, skip) is entered one minute after that edit; what refers to it (a delete, a D11 answer) after it | #46 (New York, USD): Water on the 31st; Jun 29, 2027 20:15 "day 1 from July"; the tick of "Jul 1" was made 16:20: no Jul 1 existed then (June's is Jun 30, July's would be Jul 31). Now made 20:16 |
| G3 | "Older debt" (D21) was answered for a payment not above the C the app held: the generator's own card figure left out a card purchase typed by mistake and not yet deleted, and counted refunds entered after the payment | "older debt" only when the payment is also above the C the app holds at the answer's moment (`appCKnownAt`: late-known entries out, live mistakes in); no answer is added where none was | #82243 (UTC, KWD): purchases 436.328 as the app held them (incl. Fuel 96.879 typed by mistake, deleted Jan 28); payment 389.617 Jan 27: not above, no question (D21 point 2). The generator saw 339.449 and answered "older debt"; after the delete model 1 read that answer (L −125.275) while the app, never asked, kept the extra 88.304 as a credit (L −36.971) |

- **Contract checks**: new `contractIssues(s)` in gen.ts (a tick, payment of the rest or skip naming an occurrence its template does not have when made); the shrinker rejects a candidate with more of them than its scenario (`run.ts validFor`), so a shrink no longer drops an edit and keeps the tick it made possible (the frozen run's shrunk #46 had).
- **Counts** (seeds 20261216 and 762764649, #0–19,999 each, before → after): ticks of an occurrence the template lacks 5 → 0 (762764649: 2 made before the edit, 3 after a same-month double edit) and 2 → 0 (20261216); "older debt" answers to a payment not above model.ts's C at its moment 50 → 15 and 38 → 12. The 27 left are entries dated before the payment and entered after it, which change the extra after the answer: a README question, **PROPOSED P-14** (is D21 asked again when a later change, such as a D22 delete, makes a payment extra?). Proposed: no; the extra stays a card credit (the app's reading).
- **Tests** (`tests/regressionsFinalFix.test.mts`): **FF-1** (no impossible tick in #46, #86403, #64801 and seeds' #0–599; #46's tick after the edit; #86403's February tick names Feb 29), **FF-1b** (gen.ts `contractIssues`), **FF-2** (#82243: no D21 answer after the Jan 27 payment; every "older debt" answer follows a payment above model.ts's C), **FF-3** (#82243 as the app sees it, without the unasked answer: B −194.031, C −157.060 = 301.313 − 389.617 − 68.756, L = B − C = −36.971, A = B; app and both models, four zones).
- Seen failing first: the file run with REGRESSION_STRICT=1 on a copy of the frozen code (`/private/tmp/claude-501/s/765621734997/scratchpad/fix1/before`, the new test and data files added): FF-1, FF-1b, FF-2 fail (and FF-4, FF-6 ×8); FF-3 and FF-5 pass (written-out readings, not fixes). On the final code: FF-1, FF-1b, FF-2, FF-3, FF-5 and the FF-6 file check pass; FF-4 and FF-6 ×8 fail (README gaps). Logs: `fix1/before-FF-strict.txt`, `fix1/after-FF-strict.txt`.

## 3. Before and after, per index (the generator fix)

The fix changes **377 of the 200,000 scenarios** of the big runs' seeds: 186 of seed 20261216 #0–99,999 and 191 of seed 762764649 #0–99,999 (`fix1/gd/changed.json`). Every one was run through all eleven properties in its run's zone, on the frozen code (old scenario) and on the final code (new scenario), with the big runs' `detail.mts` (398 scenario runs: 186 + 20 Auckland for seed 20261216 #0–9,999; 51 + 45 + 50 + 45 by zone for seed 762764649, and #10750). Comparison `fix1/pi/cmp.txt`.

| | Before | After |
|---|---|---|
| Scenario runs failing a property | 208 | 137 |
| Failing sub-checks | 1,282 | 688 |
| fail → pass / pass → fail / fail → fail / pass → pass | | 75 / 4 / 133 / 186 |

- Sub-checks gone, by the classifier's cause tag: cardCreditD21 299, d22Delete 140, horizonD23 58, d19Yes 24, d22Add 20, cardRefundD21 19, migratedMidMonth 16, d19Setup 12, applePayReimport 10, d19Unanswered 9, others 25 (632 in all); sub-checks new in changed scenarios: 38 (cardCreditD21 15, d22Delete 9, cardRefundD21 5, d19Yes 3, d22Add 2, others 4); net 1,282 − 632 + 38 = 688.
- The named indices: #46 (New York) P2 B/Due/DueBeforeP/L/R/cash → **pass**; #86403 (UTC) P2 (11 fields) and P5 → **pass**; #82243 (UTC) P2 A/C/L/Short/cash → **pass**; 20261216 #64801 (New York) P2 (7 fields) and P10 delta → **pass**; #10750 unchanged (§2.2).
- The 4 scenario runs that now fail are different scenarios (the fix changed what was generated), each shrunk and traced to a known README gap: 20261216 #60428 (P10 delta R) and 762764649 #45837 Auckland (P2 R, P10 delta R): a bill ticked after a balance of the month before, on the 1st of the next month: class F / **P-2**; 20261216 #96598 (P7 dayD): **G7**; 762764649 #26941 Auckland (P2 SaveNow/SaveHeld/A): a pay's saving share capped by its period's bill at the amount paid (app) or scheduled (models): **Q4** (CUST_lateTickSharePeriod). Shrinks: `fix1/shr/`.

## 4. Final checks (final code)

- `npx tsc --noEmit`: clean (exit 0).
- `npm test`: **1,129 tests, 1,058 pass, 0 fail, 71 todo** (freeze: 1,113 / 1,052 / 0 / 61; +15 in regressionsFinalFix: 6 active, 9 todo; +1 found file, todo).
- Regression files with REGRESSION_STRICT=1 (`tests/regressions*.test.mts`): **268 of 281 pass**; the 13 failures are the 4 README-gap todos of the freeze (CUST-12, D-older, G-payTickAhead, P-3 with D11) and the 9 new todos (FF-4, FF-6 ×8).
- moneyFound with MONEY_STRICT=1: **306 of 355 pass** (353 files + 2 lock checks); the 49 failures are the 48 open found files of the freeze and `P11_B_d19-billYesSkipThenTick.json`; no locked file fails (303 locked, 1 reopened).
- `node scripts/verify-i18n-consistency.js`: 10 languages, 929 keys, 0 issues (no string added). functions tests: 50 / 50.
- C-6 inventory: 435 rows (freeze 426; + 1 found file + 8 saved disagreements), none without a test.

## 5. The six-checks suite

Command: `node --no-warnings --import ./tests/ts-loader.mjs tests/money/finalChecks.ts run --out /private/tmp/claude-501/s/765621734997/scratchpad/fix1/six --count 1000 --jobs 10` on the final code (summary `fix1/six/summary.json`, log `fix1/six.log`): **codeVersion `9994e27b87f4fb6d445472e1d71afc920cf17a04` (577 files)**; seeds 20261216 and 762764649 × New York, Auckland, Honolulu, UTC, 1,000 each = 8,000 scenarios; 1,964 s wall, 18,802 CPU-seconds; 0 errors. Denominator = checks made.

| Check | Checks | Pass | Fail | Freeze (it1) |
|---|---|---|---|---|
| C-1 Reconciliation is idempotent | 329,875 | 329,875 | **0** | 329,875 / 0 |
| C-2 Repeated migrations never change financial results | 263,438 | 263,438 | **0** | 263,438 / 0 |
| C-3 Multiple balance updates within the same month work | 596,403 | 596,403 | **0** | 596,403 / 0 |
| C-4 Same-day Yes/No answers persist correctly | 483,530 | 483,526 | **4** | 483,549 / 4 |
| C-5 Historical entries cannot incorrectly alter a reconciled balance | 593,879 | 593,879 | **0** | 593,875 / 0 |
| C-6 All newly discovered failures become permanent tests | 435 | 435 | **0** | 426 / 0 |

- The 4 C-4 failures are the freeze's, both README gaps with todo tests (six-checks stage): seed 762764649 #50469 Honolulu (C4.flip 2, C4.stored 1: P-3 with D11, G-d11Settled) and #75024 UTC (P11 B 1: G-payTickAhead).
- Sub-checks (denominator / fail): C1.freshProcess 400 / 0; C1.processRepeat 800 / 0; C1.readOnly 110,752 / 0; C1.rederive 110,752 / 0; C1.retype 43,345 / 0; C1.retypeB 13,654 / 0; C1.retypeMigrate 6,827 / 0; C1.retypeTwice 43,345 / 0; C2.afterReload 102,203 / 0; C2.dailyReplay 118,752 / 0; C2.interrupted 7,044 / 0; C2.thrice 2,348 / 0; C2.twiceReplay 17,978 / 0; C2.twoPhones 2,348 / 0; P9 version 4,255 / 0, rerun 1,907 / 0, rerunNumbers 1,907 / 0, idempotent 1,174 / 0, interrupted 2,348 / 0, entries 1,174 / 0; C3.balanceB 41,487 / 0; C3.balanceBMulti 26,424 / 0; C3.migrateAfter 52,848 / 0; C3.pastDays 92,572 / 0; C3.steps 26,424 / 0; C3.synthBalanceB 86,443 / 0; C3.synthMigrate 77,670 / 0; C3.synthPastDays 110,521 / 0; C3.synthSteps 82,014 / 0; C4.changeLater 41,448 / 0; C4.flip 96,928 / 2; C4.persist 5,525 / 0; C4.reload 160,614 / 0; C4.restart 160,614 / 0; C4.stored 6,518 / 1; C4.storeFormat 8,000 / 0; P11 B 3,883 / 1; C5.synthAddB 70,238 / 0; C5.synthB 100,494 / 0; C5.synthBeforeTyped 117,918 / 0; C5.synthLegit 303,482 / 0; P10 B 1,747 / 0; C6.inventory 435 / 0.
- Informational (not counted in the checks; the known README gaps P-2 / class F and D22 month splits, and P9 history): C5.synthModel 572,160 / 1,894; P10 delta 269,144 / 1,419; P10 modelB 1,747 / 0; P11 modelB 3,883 / 0; P9 history 3,522 / 362; P9 model 1,907 / 0.
- Against the freeze: C4.flip 96,941 → 96,928, C4.changeLater 41,454 → 41,448 and C5.synthLegit 303,478 → 303,482 changed only in denominator (scenarios the generator fix changed); C-6 gained the 9 new rows.

## 6. Files

- Changed: `tests/money/gen.ts` (G1 to G3, `contractIssues`), `tests/money/run.ts` (`validFor`), `tests/money/finalChecks.ts` (`inventory`: saved disagreements), `docs/money-rules/README.md` (§8.5 P-12, P-13, P-14; A.6), `docs/money-rules/model-changes.md` (R-6, no change), `docs/money-rules/test-changes.md` (5 harness rows).
- Added: `tests/regressionsFinalFix.test.mts`, `tests/money/found/P11_B_d19-billYesSkipThenTick.json`, `tests/money/found/oracles/` (8 files), this log.
- Scratch (not in the repository): `/private/tmp/claude-501/s/765621734997/scratchpad/fix1/` (manifests, `bin/` scripts, `gd/`, `pi/`, `shr/`, `six/`, test outputs).

## 7. Needs from the user

- **P-12** (R-6): which reading for a part-paid bill on a version-1 balance's day (the rest leaves B after the balance, proposed; or the part tick settles it).
- **P-13**: what a skip after a Yes means (proposed: the newest action wins; a later tick is asked about again).
- **P-14**: whether D21 is asked again when a later change makes a payment extra (proposed: no, it stays a card credit).
