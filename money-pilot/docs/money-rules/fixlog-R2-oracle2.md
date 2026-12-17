# Fix log, round 2: oracle2 stage (2026-12-17)

**Stage:** oracle2. **Owns:** `tests/money/model2.ts` (reference model 2, a day-by-day simulation).
**Task:** implement D19–D24 (README v3 §8.4, §4.2, §10, §11) and examples.md E70–E80 in model2, keeping its own structure.
**Sources read:** README.md, examples.md, types.ts, gen.ts, the earlier fix logs and validation-report.md. **Not read:** anything under `src/`, `model.ts`, `tests/moneyModel.test.mts` or `toApp.ts`. model.ts was used only as a black box, through `numbersAt`, to compare outputs.
**Nothing committed or deployed.**

## What changed

Every change is logged in [model-changes.md](model-changes.md), section "model2", rows m2-1 to m2-22, each with its README section and a hand calculation. In short:

| Decision | model2 now |
|---|---|
| D19 | Items due on a balance's own day are handled for Setup, Update balance, Catch up and `v1Phone` balances: pay, direct deposit, bills, autopay, and spending or income entered ahead. Yes / No / unanswered follow §8.4 points 2–5. The newest asking balance's answer counts, and an earlier Yes settles the item. Pay in question is not in Rcv or Exp, but is in SaveM, and its share is held. An unanswered bill (autopay too) is still due and never taken from B. An autopay or spending answered No is paid at the end of day(K). Money answered No moves no earlier than the balance (point 6). |
| D20 | Legacy months are netted (V), LB = 0, and `migratedAt` is read. Balances saved before the migration take M3's readings (a) and (b). The first-day-of-use ruling does not apply to legacy months. |
| D21 | An unanswered extra is a card credit; "older" means confirmed debt. Refunds to the card are never clamped. The first answer counts. |
| D22 | The correction is worked out when read (model2 already re-anchored every balance from the current entries). `edit` events are read. A Yes item is inside its balance and every later one. |
| D23 | E_min, Cap, d*, H = max(E_min, d*) + 1. A is the minimum over every day of the window. Quarterly and yearly items (`interval`, `anchorMonth`) are read. |
| D24 | Not a figure of `Numbers`; nothing to model. P7 owns it, and the user's report — a dragged day must never pull down the days before it — is checked there, not in model2. |

Also fixed in model2 (all README-based, logged as m2-17 to m2-21):
- partners' duplicate ticks share one D7/D19 answer (D11);
- take-out refusal is never judged with later knowledge;
- nested set-savings / take-out readings no longer recurse without end;
- a tick of an occurrence moved by a template edit still moves its money;
- a template edit leaves occurrences that were already settled unchanged (A.1.16).

These cover FW NEEDS 2a, 2b, 2d, 2e and 2f (the earlier "known model2 errors"). 2c is superseded by D19.

## Tests added

`tests/moneyModel2Examples.test.mts` has 32 tests, all passing.
- **E70–E79:** every figure is copied from examples.md: E70 all four cases with their 12:00 ticks, E71, E72 with its migration run twice and both later edits, E73 with MR-33, E74, E75–E79.
- **Hand-worked README rules E70–E79 don't exercise:** M3 (a), M3 (b), a `v1Phone` balance, spending and income entered ahead, negative legacy netting, a card payment while in credit, an edited card purchase.
- **One permanent test per cause found by the oracle comparison** (m2-13, 15, 16, 17, 18, 19, 20, 21, 22). Each was checked to fail on the earlier model2 and pass now.

The file passes identically with TZ set to Pacific/Honolulu, Pacific/Auckland, America/New_York and UTC. A hash of every number on 300 scenarios (4,175 readings) is also identical in all four zones: model2 does its date math in UTC.

No existing test expectation was changed (no test-changes.md row). No strings were added (no translations).

## Oracle comparison (model.ts vs model2), the denominators

The final runs use the final model2 and the model.ts on disk at 13:00 (the oracle1 stage's round-2 model). The counts are field disagreements over 22 fields per check moment.

| Run | Scenarios | Check moments | Field disagreements | Scenarios disagreeing | model2 checks M and H |
|---|---|---|---|---|---|
| seed 20261216 (default generator) | 5,000 | 69,415 | 6 | 2 (#2849, #4378) | exact at all 69,415 |
| seed 20261216, `MONEY_GEN_PENDING=all` (edit, annual) | 2,000 | 27,684 | 0 | 0 | exact |
| fresh seeds 20261217 / 777 / 42 / 2027 / 8 / 123 / 5 / 1, pending on | 1,000 each | 13,933 / 13,823 / 13,945 / 13,605 / 13,878 / 13,659 / 13,572 / 13,785 | 0 each | 0 | exact |
| npm-test default (500) | 500 | 6,992 | 0 | 0 | exact |

How the default-seed count moved during the stage:
- 500 scenarios: 24,048 disagreements at the start (model.ts already on the new rules, model2 not), 344 once D19–D23 were in, then 90, 60 and 0.
- 5,000 scenarios: 198 in 12 scenarios, then 87, then **6 in 2**. The 3 scenarios that predated this round (#3918, #4378, #4418) are down to #4378, which is a README gap.

### Every mismatch class, by root cause

"Higher / lower" counts the L, A and `most` lines where model2 showed more or less spendable money than model.ts, before the fix. Amounts are in minor units of mixed currencies (USD, EUR, JPY). Each class is measured on the run named under it.

| Class | Root cause (whose error) | Measured on | Scenarios | Check moments | max / median / p95 of the money gap | model2 spendable higher / lower |
|---|---|---|---|---|---|---|
| C1 | model2: pre-start pay and bills in a legacy month treated as history (README §10.3 says not) | 500 / 6,992 | 19 | 68 | 2,247,912 / 53,044 / 586,137 | 67 / 4 |
| C2 | model2: a Yes item's later tick not inside later balances | 500 / 6,992 | 3 | 6 | 18,049 / 5,387 / 18,049 | 0 / 16 |
| C3 | model2 (first version): an item asked again the same day kept the earlier answer, not the newest balance's | 5,000 / 69,415 | 4 | 30 | 552,435 / 25,361 / 552,435 | 24 / 0 |
| C4 | model2 (first version): an unanswered same-day bill tick dated on its due day, not "at the tick's moment" | 5,000 / 69,415 | 3 | 16 | 236,815 / 80,113 / 236,815 (R only) | 0 / 0 |
| C5 | model2: a D7 answer on one partner's tick not applied to the tick that counts (older than this round) | 5,000 / 69,415 | 1 | 2 | 555,960 / 555,960 / 555,960 | 0 / 6 |
| C6 | model2: take-out refusal judged with later knowledge (older than this round) | 5,000 / 69,415 | 1 | 1 | 108,640 / 108,640 / 108,640 | 2 / 0 |
| C7 | model2: endless recursion (crash) between set savings and a take-out | seeds 2027, 8 (3,000 each) | 2 | – (threw) | – | – |
| C8 | model2: a tick of an occurrence a template edit moved was dropped | seed 123 (3,000) | 1 | 10 field gaps | 541,913 (B) | – |
| C9 | model2: a template edit changed an occurrence already paid in full | seed 20261217, 2,000 / 27,388 | 1 | 1 | 779 / 779 / 779 | 2 / 0 |
| C10 | model2: money answered No booked before the balance | 5,000 / 69,415 | 2 | 10 | 550,813 / 550,813 / 550,813 | 21 / 0 |
| **R-4 (open)** | README silent: a tick, then a "didn't come" skip of one pay occurrence | 5,000 / 69,415 | 1 (#4378) | 1 | 47,227 (Rcv only) | 0 / 0 |
| **R-5 (open)** | README ambiguous: the month of an unanswered same-day bill tick dated before the balance ("the tick's moment") | 5,000 / 69,415 | 1 (#2849) | 5 | 8,596 (R only; B, L, A agree) | 0 / 0 |

Smallest failing examples: each fixed class has a hand-shrunk scenario in `tests/moneyModel2Examples.test.mts`; the open ones are #4378 and #2849 of seed 20261216 (events listed in model-changes.md R-4 and R-5).

Spending direction of the open classes: neither changes L, A or `most`. R-4 changes Rcv, and R-5 moves money between R and the month.

## Item status

| Item | Status |
|---|---|
| D19 Yes / No / unanswered, pay, direct deposit, bills, autopay, entered-ahead items, Setup, `v1Phone`, later ticks and answers, Apple Pay, partners | done (E70, E71, and the tests above) |
| D20 netting, LB = 0, `migratedAt`, M3 (a)/(b), idempotency (`migrationRuns` changes nothing: model2 does not read it, E72 run 2) | done |
| D21 credit default, refunds, older debt, payment while in credit | done (E73, MR-33) |
| D22 add / edit / delete before a balance | done (E74, E72 edits) |
| D23 horizon, every schedule, quarterly and yearly | done (E75–E79) |
| D24 | no model2 figure; P7 (properties stage) |
| Every model mismatch investigated | done: 10 classes fixed in model2, 2 open for the rules stage |
| Time zones Honolulu, Auckland, New York, UTC | done (identical) |
| Flip `PENDING_FEATURES` default in gen.ts | not done (gen.ts is the contract stage's); both oracles agree with it on (0 disagreements in 2,000 + 8,000) |

## Checks at the end

- `npx tsc --noEmit`: clean. model2.ts also type-checks on its own (scratch tsconfig).
- `npm test`: 918 tests, 772 pass, **3 fail**, 143 todo.
  - **The 3 failures are not model2's.** They are `tests/regressionsFound.test.mts` P2 app-vs-model.ts cases: #117 A "unpaid-bill-of-a-quiet-month-stays-owed", #50 LB "legacy-savings-are-cash-before-the-update-month" and #101 C "apple-pay-purchase-counts-at-its-purchase-time".
  - They compare the app with model.ts (`loadModel`), and model.ts now has the D20/D23 figures (LB = 0, the longer window) the app does not have yet.
  - Both oracle tests pass: "model2 keeps both balance checks" and "model.ts and model2.ts give the same numbers".
- Speed: under the D23 window model2 is about 1.4× as slow as before (500 scenarios, side by side). The machine had a load average near 115 during the runs.

## NEEDS FROM OTHER STAGES

1. **Rules stage:**
   - settle R-4 (tick, then skip, of one occurrence);
   - settle R-5 ("the tick's moment" for an unanswered same-day bill tick dated before the balance);
   - settle R-1 (§10.3 "card sets not in v1(m)" contradicts check M; both models keep them in v);
   - write R-3 (an autopay or spending answered No counts from the next day, per E71's figures) into §8.4 D19 point 2.
   All are in model-changes.md, model2 readings.
2. **Oracle1 stage (model.ts):** R-4 and R-5 are the only remaining differences. Everything else now agrees on 9 seeds.
3. **Contract stage (gen.ts):** flip `PENDING_FEATURES` on by default. Both oracles read `edit` and `annual` with 0 disagreements.
4. **App stages:** the 3 failing regressionsFound cases above (app vs model.ts under D20/D23).
5. **Validation stage:** for the 110,000 and fresh 100,000 runs, `moneyOracles` at 5,000 or more will show #2849 and #4378 (seed 20261216) until R-4/R-5 are settled.

## Risks

- **Shared readings, not independent ones.** Where the README was ambiguous, two readings were settled by README text that model.ts had also chosen: m2-15 (newest balance's answer) and m2-22 (No moves after the balance). Agreement there is therefore not independent evidence; each is listed for review.
- **What "entered ahead" means.** The D19 entered-ahead logic relies on "entered on an earlier day" (`enteredAt.day < at.day`), as §2.3 does for income.
- **Readings before the migration.** Figures read before `migratedAt` in a legacy month (the current month still legacy) are a framework construct: no real version-2 app reads them. Both models agree on them.
