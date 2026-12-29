# Fix log, round 2: oracle1 stage (2026-12-17)

**Stage:** oracle1. **Owns:** `tests/money/model.ts` (oracle 1) and `tests/moneyModel.test.mts`.
**Task:** write hand-worked oracle tests for D19–D23 first, then implement D19–D23 in `model.ts` from the README only. No file under `src/` and not `model2.ts` was read. Nothing committed or deployed.

## Checks at the end

| Check | Denominator | Result |
|---|---|---|
| `tests/moneyModel.test.mts` | 97 tests | 97 pass (was 69). Tests 70–92 were written first, from README §8.4 and E70–E79; all 23 failed against the model before the change. Tests 93–97 were added for the readings the oracle comparison turned up |
| P1 (model self-check, scratch runner with the same sub-checks as `properties.ts` P1 plus LB = 0 and the D23 window shape) | 3,000 scenarios, 41,812 check moments (seeds 20261216 and 777001 with `MONEY_GEN_PENDING=all`, so edits and quarterly/yearly bills are in; seed 20261217 default) | 0 failures of check M, check H, checkL (§4.1), the §6 identity, A = min cash(t), SaveHeld, LB = 0, integers or window shape; 0 throws |
| P1, official (`MONEY_SCENARIOS=300 … moneyProperties.test.mts`) | 330 evaluated scenarios (New York run + Auckland run) | pass |
| Time zones | 250 scenarios, 3,404 check moments, `MONEY_GEN_PENDING=all` | every number identical (one SHA-256) in Pacific/Honolulu, Pacific/Auckland, America/New_York and UTC |
| model.ts vs model2.ts (`tests/moneyOracles.test.mts`, default) | 500 scenarios, seed 20261216 | 0 disagreements (passes) |
| model.ts vs model2.ts (scratch, final) | 3,500 scenarios, 49,096 check moments: 700 each of seeds 20261216, 31337, 4242, 99001 with `MONEY_GEN_PENDING=all`, and 700 of seed 31337 default | 0 field disagreements |
| Optimised vs linear helpers (speed change o1-17) | 300 scenarios, 4,238 check moments | 0 differences |
| `npx tsc --noEmit` | project | clean. `model.ts` also type-checks with a scratch config that includes it; the test file's only errors there are the missing node types, as in the baseline |
| `npm test` | 900 tests | 767 pass, **3 fail**, 130 todo. The 3 are app-vs-model cases in `tests/regressionsFound.test.mts` that now fail because the model follows D20, D21 and D23 and the app does not yet (see "Blocker") |

Speed: about 32 ms a scenario for P1 under load (baseline model 32 ms). The longer D23 window first made it 52 ms; o1-17 brought it back.

## What changed in model.ts

Every change is a row of [model-changes.md](model-changes.md) (o1-1 … o1-17, readings o1-R1 … o1-R6), with its README section and hand calculation. In short:

- **D19**: same-day items (pay, direct deposit, bills, autopay, spending and income entered ahead) are governed by the newest balance that day that asked. Yes / No / unanswered follow D19 points 2, 4 and 5. Pay in question is neither received nor expected, counts in SaveM, and its share is held. An unanswered autopay is never taken from B. Setup's answers (`openingSameDay`) count. A version-1 balance takes M3 (b).
- **D20**: legacy months are netted (V); LB = 0; M3 (a) for entries made after a version-1 balance and before the migration; `migratedAt` (default: the first minute of the rolloverFrom month); the first-day-of-use ruling is not applied to legacy months.
- **D21**: an unanswered extra above the verified debt is a card credit; "older" books Older card balance paid with C = min(C, 0).
- **D22**: `edit` changes an entry's amount in place, so the correction moves and B at the balance does not. The correction was already worked out when read.
- **D23**: quarterly and yearly items. The window is E_min = P ⊕ 1 month, Cap = (today ⊕ 13 months) − 1 day, d* = the latest lowest day, H = max(E_min, d*) + 1. Every day is checked.

## Discrepancies found and settled (model.ts vs model2.ts)

The two oracles were written apart. Each root cause below was settled from the README, and each is now a permanent test.

| # | Root cause | Scenarios (first comparison: 300 of seed 20261216, 4,175 check moments, 281 field rows) | Settled by | Model changed | Permanent test |
|---|---|---|---|---|---|
| 1 | Legacy first month: occurrences before the first day of use (README §10.3, A.1.2: the ruling does not apply to legacy months) | 14 scenarios (#36, 41, 42, 67, 72, 77, 96, 102, 103, 128, 188, 202, 212, 236): Rcv, SaveNow, SaveHeld, A, cash, L, most, Short | README §10.3 | model2 (m2-12); model.ts already followed it | model.ts test 93 |
| 2 | The newest same-day balance has no answer (a version-1 phone): the item is unanswered there (D19 points 3–4) | 1 (#112): Due 552435, L, DueBeforeP, A, cash | D19 point 3 ("the newest balance's answer counts"); point 4 | model2 (m2-15) | test 94 |
| 3 | A later tick of an item answered Yes, after a later balance: inside every later balance (D19 point 1) | 1 (#277): B 18049, L, A, cash | D19 point 1, point 6 | model2 (m2-13) | test 95 |
| 4 | An unanswered same-day bill ticked in the next month: B − a "at the tick's moment", so the tick's month | 1 (seed 31337 #557): R 6288 | D19 point 5 | model2 (now agrees; their log has the row) | test 96 |
| 5 | A finished month's SaveM with pay still in question | 0 seen; the readings differed (model2 R-2) | README §3 result(m) and D14 ("no savings are ever made from pay that may not have arrived") | **model.ts** (o1-R6: received income only). The first version counted pay in question | covered by P1 (check M, check L) |
| 6 | A D7 answer on one partner's tick applies to the other partner's tick of the same payment (D11, counted once) | 1 (seed 99001 #197, `MONEY_GEN_PENDING=all`): B 11877, L, A, cash, most, R | the existing model.ts ruling (README A.1.9, D11) | model2 (now agrees) | test 97 |

Overstate or understate: under the README, model.ts is the side that holds more in all six causes, or the two are equal. It is lower or equal on spendable money (L, A, most):

- Cause 1: lower SaveNow headroom.
- Cause 2: the autopay held in Due.
- Cause 3: B not lowered twice. Here model2 was below the truth, so model2 understated spending money.
- Cause 4: the month split only; total L is equal.
- Cause 6: B not lowered twice. model2 understated.

## Older expectations changed (test-changes.md, 33 rows)

Every row is an approved decision, worked by hand in the test's comment:
- D23 changes H in every test that reads it, and A where there is no repeating pay or a yearly deficit: 5, 6, 7, 9, 10, 11, 12, 13, 14, 15, 21, 23, 25, 31, 39, 44, 45, 46, 49, 52, 56, 60, 63, 64, 67.
- D20 retires LB and nets the legacy months: 35, 37, 38, 55, 58, 65.
- D21 changes the default for an extra card payment: 19, 66.

Where A became a large negative because of the strict no-pay reading (PROPOSED P-5), the test now also asserts cash(today) = the old figure. The test still checks its original rule.

## Item status

| Item | Status |
|---|---|
| Hand-worked oracle tests for D19–D23 first (E70–E79 and own cases) | done: tests 70–92 (23), failing before the model change |
| D19 in model.ts | done (Setup, Update balance, version-1 and version-1-phone balances, entered-ahead items, later ticks, Apple Pay and partner ticks) |
| D20 in model.ts | done (netting, LB = 0, M3 (a) and (b), migratedAt, first-day-of-use in legacy months). `migrationRuns` needs no model logic: the model reads only entries, so a rerun changes nothing (test 79 checks the same numbers with and without the runs) |
| D21 in model.ts | done |
| D22 in model.ts | done (edit; deletes already re-read the correction) |
| D23 in model.ts | done (window, every intermediate deadline, weekly / biweekly / twice-monthly / monthly / irregular / quarterly / yearly) |
| D24 (graph) | not in the model (the model has no graph). See NEEDS |
| model-changes.md | done (o1-1 … o1-17, o1-R1 … o1-R6) |
| P1 | clean (3,000 scenarios, 41,812 moments; official run 330 scenarios) |
| Time zones (Honolulu, Auckland, New York, UTC) | identical numbers |

## Blocker: npm test is not fully green (3 failures, outside this stage)

`tests/regressionsFound.test.mts` replays three saved app-vs-model (P2) cases. Each matched the old model and now differs because the model follows an approved decision the app does not implement yet. The figures were checked against the pre-change model (scratch copy):

| Case | Field | Model now | App | Old model | Decision |
|---|---|---|---|---|---|
| seed 20261216 #50 (legacy savings) | LB | 0 | 35182 | 35182 | D20 point 4 |
| seed 20261216 #101 (Apple Pay card purchase) | C | −20510 (card credit) | 0 | 0 | D21 point 3 |
| seed 20261216 #117 (quiet month, no repeating pay) | A | 4364377 (H 2028-08-01) | 6085933 | 6085933 (H 2027-08-01) | D23 |

They pass when the app implements D20, D21 and D23. Changing the model back would break the rules. The test file is not owned by this stage.

## NEEDS FROM OTHER STAGES

1. **App stages:**
   - D20: retire LB.
   - D21: an unanswered card extra is a credit.
   - D23: the window (E_min, Cap, d*).
   - D19: same-day answers, pay in question, the unanswered autopay never taken.
   - D22: `edit`.
   - The three `regressionsFound` cases above pass once these land. P2 now fails on 329 of 330 quick-run scenarios, mostly because H changed everywhere.
2. **D24, the graph (the user's own report: "pulling the next day down must not pull the previous day down").**
   - The app's graph needs fixing.
   - `tests/regressionsDecisions.test.mts` "D24 (E80) …" is still a todo ("D24 graph").
   - Two older tests still assert the withdrawn E4 reading, each needing a test-changes row under D24:
     - `tests/regressions.test.mts:375`: 195.45 must become 200;
     - `tests/graphDays.test.mts:66`: "changes every day, today included".
   - P7 (properties stage) must compare days before d with the graph before the drag. P7 fails on 301 of 330 quick-run scenarios.
3. **Contract stage (`gen.ts`):** both oracles now read `edit` and monthly `interval`, so `PENDING_FEATURES` can default to on (P1 and the oracle comparison are clean with `MONEY_GEN_PENDING=all`). Flip it only once `toApp.ts` maps both.
4. **Rules stage (README Appendix A.3.5):** list model-changes.md rows o1-1 … o1-17 and the readings o1-R1 … o1-R6 before release. o1-R5 (card sets in legacy months) and o1-R6 (finished-month SaveM) are the same readings as model2's R-1 and R-2.
5. **Validation stage:** run the 110,000 original seeds and the fresh 100,000 with `MONEY_GEN_PENDING=all` once the app stages land.

## Risks

- **o1-R4.** Unanswered spending entered ahead stays in Due for good. Spending has no tick, so only a newer same-day balance can answer it. The app has to show the question again (D19 point 4: "shows again each time the app opens").
- **P-5 (not decided).** With no repeating pay, A holds 13 months of obligations: E79, and tests 13–15, 21, 39, 46, 49, 56, 64. This is the strict reading the README requires until the user decides P-5.
- **Readings before the migration.** In a legacy month, Rcv and SaveNow now include items before the setup day (§10.3). The app has to read legacy months the same way.

## Files changed

- `tests/money/model.ts`
- `tests/moneyModel.test.mts`: 28 new tests (70–97); 33 older expectations updated
- `docs/money-rules/model-changes.md`: the model.ts section
- `docs/money-rules/test-changes.md`: 33 rows
- `docs/money-rules/fixlog-R2-oracle1.md`: this file

## Translations

None (no strings added).
