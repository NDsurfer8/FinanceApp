# Fix log, round 2: stage fix-migrate (D20, validation-report class B)

Date: 2026-12-17. Nothing committed, nothing deployed, no npm packages, no locale strings, no model files touched.

## What D20 asks and what was built

| D20 / README | Built | Where |
|---|---|---|
| Point 1, §11: `rulesVersion` (absent = 1, never lowered) | `BudgetPlan.rulesVersion`, `rulesVersionOf`, `RULES_VERSION = 2`; `withPlanFields` never lowers it; database rule refuses a lower value and any write that drops it | `src/services/savingsPlan.ts`, `src/services/migrations.ts`, `firebase-database-rules.json` |
| Point 2, §10.1, §10.6: ordered, idempotent steps; a registry | `registerMigrationStep` / `migrationSteps` / `runMigrations` (pure). Each step returns what it would add (`null` when done, `"wait"` when it cannot run yet). Every write is "only if absent" (`withPlanFields`, `withEntryFields`) | `src/services/migrations.ts` |
| §10.2 M1 rolloverFrom | Already written by `savingsPlanStore.settle` at load (server time); M1 in the registry fills it if still absent | `migrations.ts` M1 |
| §10.2 M2, §10.3: the legacy check figure | `legacyFigureOf`: V = Σ v1(m) worked out by `savings.carryOf` (the released app's netted rule), Moved_legacy = jar moves dated in the legacy months; `{ net, moved, carryStart, through, at }` in major units, `at` = server time | `migrations.ts` M2, `savings.ts` (`legacyNet`) |
| §10.2 M3: balance anchors, readings (a) and (b) | For each balance without `balanceAnchor`, oldest first. Saved at/after rolloverFrom: anchor = `adjustmentTo`. Saved before: (a) `inBalance: false, inBalanceBy: "v1"` on entries made after it for a moment up to it (each for its first balance only); (b) `sameDayIn`/`sameDayBy` for items due on its day that nothing before it settled; (c) anchor = B just after it from the entries that existed then (`balanceJustAfter`, the app's own `planCorrection().appBalance`). Earlier `balanceSteps` get the anchor as a third part. Runs on every open (`always`) | `migrations.ts` M3 |
| §10.2 M4 | `rulesVersion = 2` only when every earlier step has nothing left to add | `migrations.ts` M4 |
| Point 4: LB retired | `carryOf` returns `bridge: 0` always (the update-month bridge code is gone) | `src/services/savings.ts` |
| Point 3: legacy months netted | Already the app's rule; unchanged. One fix: a D18 "Set savings to an amount" dated in a legacy month is kept out of V (see below) | `savings.ts` |
| Storage | `cleanPlan` keeps `rulesVersion`/`legacy`; `encode` writes them (legacy.at SERVER_NOW → server time); `savingsPlanStore.commitChange` (one atomic change from the plan as stored); `commitBudgetPlanChange` | `savingsPlan.ts`, `savingsPlanStore.ts`, `savingsPlanSync.ts` |
| Running it in the app | `migrationsSync.runBudgetMigrations`: plan writes through `commitBudgetPlanChange`, entry writes through one database transaction per entry that adds only absent fields; one run at a time; a run that cannot finish waits 10 minutes; sample budget skipped. Called from `useBudgetMonth` once data has loaded and `migrationDue` says something is missing | `src/services/migrationsSync.ts` (new), `src/hooks/useBudgetMonth.ts` |
| Database rules (not deployed) | budgetPlan: `rulesVersion` (whole, 1-1000, never lowered), `legacy` (set once, `at` = server time), and the plan write refused when it would drop either. Entries: `sameDayIn` (booleans) and `sameDayBy` ("v1") maps per occurrence; `balanceAnchor` and `inBalanceBy` already pass the `$other` rule | `firebase-database-rules.json`, `tests/rules/rules.emulator.mjs` |

## The D18 fix in legacy months (independent rule: README D18)

D18: "Set savings to an amount" moves the difference between S and R; B does not change. The app stores the set as a take-out (or move in) marked `savingsSet`. In a legacy month that entry was netted into V (v1 subtracts net moves, Moved adds them back), so the set did nothing: S stayed at the old figure.

Hand example (tests/migrations.test.mts): legacy October 2027, opening balance 1,000.00, Oct 29 "set savings to 0" stored as a take-out of 100.00.
- Before: V = 1,000 + 100 = 1,100, Moved −100, S = 1,000, R = 0.
- D18: V without the set = 1,000; the set moves 100 from S to R: S = 900, R = 100; S + R = 1,000 = B.
- Found by the locked regression `P8_verdict@most_setSavings.json` (seed 20261216 #196), which had passed only because LB counted every saving as cash; with LB = 0 it showed app A 0 vs model 1,221,048. After the fix every figure of that scenario equals the model's except H (D23, another stage).
- Real-world reach: none (D18 is a version-2 feature and version 2 sets rolloverFrom at its first open, so a set is never dated in a legacy month); the framework generates such events before `migratedAt` (see NEEDS).

## Regression tests

- `tests/regressionsDecisions.test.mts`, activated (todo wrapper removed only; each seen failing with `REGRESSION_STRICT=1` before the fix):
  - "D20 (E72): a migrated legacy budget keeps the released app's figures…" (was LB 33500, A 213500; now LB 0, A 180000).
  - "D20 point 8 (E72): running the migration again writes nothing…" (same failure before).
  - "D20 / §10.2, §11: the migration writes the version, the legacy check figure and the balance anchors" (was rulesVersion undefined; now 2, legacy {335, 50, 24320, 24322}, anchors [200, 1585]).
- Still todo (needs the D22 stage): "D22 point 5 with D20 (E72)" — anchors are written (K1 = 1,585.00) but B still reads the stored difference (B 252500 vs 248500, S 42500 vs 38500).
- `tests/regressionsFound.test.mts` "#50 P2 LB: legacy-savings-are-cash-before-the-update-month" now passes (was one of the 3 failures at the start of this round).
- New `tests/migrations.test.mts` (14 tests, all hand-worked): M1-M4 on a legacy budget; second run byte-identical; run cut off after M2; two phones at once; M1 with SERVER_NOW (M2 waits); version never lowered and a v2 budget runs M3 only; a version-1-phone balance after the update anchored at `adjustmentTo`; M3 (b) readings with an earlier answer kept; `cleanPlan` round trip; `withEntryFields`; LB = 0; D18 in a legacy month; `commitChange` under a race; the registry (a step of another stage runs in its place and M4 waits for it). The LB and D18 tests fail on the baseline `savings.ts` and pass with the fix.
- `tests/rules/rules.emulator.mjs`: two new tests (version and legacy figure; same-day maps). **Not run**: the emulator needs a Java runtime, which this machine does not have.

## Framework (tests/money/toApp.ts, my functions only)

- `appMigrate(state, at)` (exported, used by P9): the app's `runMigrations` on the stored data, server time = the budget's update moment.
- The replay runs the steps at `migratedAt` (legacy budget), at Setup (budget made by version 2, README §10.4) and at every `migrationRuns` moment; a run at an event's moment comes before that event; `snapshot(moment)` first runs the runs due by then (P3/P6/P10 read a replay between events).
- Header notes updated (migratedAt, migrationRuns, LB).

## Property runs (300 scenarios New York + 30 Auckland, seed 20261216)

Isolated comparison: baseline `src/` (round start) + current tests, without (A) and with (B) this stage's files, so the other stages' concurrent edits do not blur it. Denominator: 330 scenarios each.

| Property | A: without | B: with | Note |
|---|---|---|---|
| P2 failed checks (of 97,632) | 15,546 | 14,999 | LB: 122 → 0 failed checks; S: 237 → 201; A: 1,422 → 1,335 |
| P3 failed checks (of ~39,370) | 688 | 688 | unchanged after the snapshot fix |
| P4 | 2 fail (13,885 checks) | 2 fail | unchanged |
| P5 failing scenarios | 41 (331 checks) | 27 (245 checks) | legacy noShortfall/todayPositive fixed |
| P6 | 0 failed | 0 failed (10,080 checks) | after the snapshot fix |
| P7 failed checks | 822 | 818 | D24 is another stage's |
| P8 failing scenarios | 67 (170 checks) | 59 (138 checks) | |
| P9 | not built (66 of 66 fail) | 64 pass, 2 fail (611 checks, 4 failed) | the 2 are false positives, below |
| P10 failed checks (of 11,400) | 595 | 583 | |
| P11 | 31 fail (34 checks) | 31 fail | D19, another stage |

P9 in four time zones (each 300 + 30 Auckland scenarios, 66 evaluated): Honolulu, Auckland, New York, UTC: 64 pass, 2 fail each, the same two scenarios. With `MONEY_GEN_PENDING=all` (500 + 50): 99 pass, 2 fail (the same two).

**The 2 P9 failures (#50, #112) are the check, not the app.** P9's `history:B` compares B after the migration with B read by the current code on the unmigrated data the minute before. That reading absorbs unanswered late income into a balance (D7, built in this branch), which the released app never did. M3 (a) records the released app's reading, so after the migration the app's B, S and R equal the model's exactly: #50 B −47,980 (model −47,980); #112 B 237,904, S 269,338, R 0 (model the same). Overstates nothing: before the migration the current code understated B by 109,189 (#50) and 778,243 (#112) minor units against the released app.

Real repository (with every stage's concurrent edits; not attributable to this stage alone), the same 330 scenarios: before P2 15,170 failed checks, P5 41 failing scenarios, P8 65, P9 66 of 66; after P2 4,874, P5 24, P8 36, P9 64 pass / 2 fail. (P3/P7 changes there come from other stages.)

## Full test suite

- `npx tsc --noEmit`: clean.
- Isolated (baseline src + this stage's files + current tests): 934 tests, 786 pass, 20 fail, 128 todo. Without this stage's files: 21 fail. The difference is exactly "#50 P2 LB" fixed; no test fails because of this stage. The 20 remaining failures are all present without this stage (tests other stages have activated against `src/` they are still changing: D24 graph, MR-40, the P8 found files, …).
- Real repository at the end (every stage's concurrent edits in): 939 tests, 846 pass, **10 fail**, 83 todo. The same 10 fail with this stage's files put back to the round's start (copy of the repository with baseline `savings.ts`, `savingsPlan*.ts`, `useBudgetMonth.ts` and no migration): afford.test (5), MR-40, `P8_verdict@most_payRest` (locked), rollover "once a bank balance is given…", savingsPlan "reminders, corrections and the card agree…", regressions "the balance preview shows the month…". None is caused by this stage.
- Real repository, P6 and P9 after the snapshot fix: P6 329 pass, 0 fail (10,080 checks); P9 64 pass, 2 fail (the two false positives).
- `node scripts/verify-i18n-consistency.js`: clean. No new strings.

## Readings for the rules stage

1. **M3 (b), entries entered ahead for the balance's day.** §10.2 says `false` for "anything else, which the released app counted when ticked". An entry made ahead is not ticked: the released app counted it on its own day, from midnight, so it was inside the balance. M3 writes `true` for those (`entry-<id>`), which is the reading that keeps B unchanged at the update (anchor (c) includes them). Repeating items not ticked: `false` as written.
2. **`legacy.carryStart`** is the first legacy month that can hold anything: the later of the carry start and the month of the budget's first entry (E72: Sep 2026, though the plan's `carry` is Aug 2026, set at Setup as the month before). V is the same either way.
3. **D18 in a legacy month** (above): kept out of V so the set moves S↔R as D18 says.

## NEEDS FROM OTHER STAGES

1. **D22 stage (reconcile):** read `balanceAnchor` (correction(K) = anchor − B⁻(K)) where the month's entries are summed (so `savings.carryOf`'s legacy months see the worked-out correction too, and V does not move when an entry before a legacy balance is deleted). Then activate "D22 point 5 with D20 (E72)". M3 already writes the anchors (E72: 200.00 and 1,585.00).
2. **D22 / D19 stage (balance screens):** write `balanceAnchor = adjustmentTo` when a balance is saved (§11). Until then M3 adds it at the next open (same value).
3. **D19 stage:** M3 (b) writes `sameDayIn`/`sameDayBy` for balances saved before the update; the database rules for both maps are already added here (do not add them twice). The reader must treat `sameDayBy: "v1"` keys as answers.
4. **Harness:** P9 `history` should compare with the released app's figures (the model at the migration moment), not with the current code on unmigrated data (#50, #112). Lock the found files that now pass: `P2_LB_legacy`, `P9_notBuilt_migrationNotBuilt`, `P3_cardPayL_setSavings`, `P5_todayPositive_setSavings`, `P8_verdict@most+1_legacy`, `P8_verdict@todayLeft+1_legacy`, `P8_verdict@todayLeft+1_setSavings`. The generator makes `setSavings` (D18, a version-2 feature) before `migratedAt`, which §11 rules out ("events entered before it were made by the released app").
5. **Regressions stage:** MR-28 (`tests/regressions4.test.mts`) needs its legacy premise as README §8.5 says: `setRolloverFrom(Dec 1, 2026)` before `carryInto`. Checked: with it the test passes unchanged (3,000); then its todo can go. No expected value changes.
6. **Check-in notifications** (`src/hooks/useCheckInSchedule.ts`): passes `carryInto(...)` (a number), and `carryParts`' number path still counts a positive carry as cash (`bridge = kept`). It should pass `carryOf(...)` (the split) so legacy savings are never cash there either (D20 point 4).
7. **D21 stage:** in a legacy month (only reachable in the framework: card tracking began Dec 1, 2026), a card payment above what was owed is a credit in the model and "older card balance paid" in the app, so V differs by the excess (#175, 136,557 minor units).
8. `src/hooks/useCarryOver.ts` comment "the legacy bridge ends on a payday" is stale (no behaviour).

## Risks

- **Older phones on a shared budget.** After the migration the database refuses a whole-plan write that drops `rulesVersion` or `legacy`; the released app writes the whole plan without them, so a partner still on the released app cannot change the saving goal until they update (their change stays unsent, not lost). Without this rule the same write would erase the version, the legacy figure and (already today) `rolloverFrom`, and the next open would move the update moment and reread history. README P-8 (an "update the app" notice) is proposed, not approved.
- The rules are not deployed and the emulator tests could not be run here (no Java).
- M3 (a) changes B at the update for budgets with unanswered late income before a pre-update balance, compared with this branch's (unreleased) reading; it equals the released app's B, which is what customers saw.
- A version-2 budget runs M3 on every open while a balance lacks an anchor (until the balance screens write it): one small entry write per new balance.
