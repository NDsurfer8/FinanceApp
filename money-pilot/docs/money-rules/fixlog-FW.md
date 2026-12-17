# Fix log: framework stage (FW)

Files owned: `tests/money/model.ts`, `tests/money/toApp.ts`, `tests/money/properties.ts`, `tests/moneyModel.test.mts`, `tests/moneyOracles.test.mts`. This stage changes no app code (`src/`) and does not touch `tests/money/model2.ts` (the second, independent oracle).

No MR regression test belongs to this stage, so none was activated. No UI changes, translations or older-test changes.

## 1. model.ts: what was wrong and is fixed

Each fix below has a hand-worked test in `tests/moneyModel.test.mts`. Each of tests 66 to 69 fails with the `model.ts` from HEAD and passes now. I checked this in a scratch copy.

| # | What was wrong | Fix (model.ts) | README basis | Proof |
|---|---|---|---|---|
| 1 | **D15 answer binding.** Found by model2. A `cardExcessIs` answer went to the latest excess payment entered before it, even when that payment already had an answer. A second answer then re-booked an earlier "credit" as an older balance. Example: seed 20261216 index 217 (C 32774 vs 7154). | `runCard`: an answer belongs to the card payment entered just before it. It applies only if that payment is above what was owed and has no answer yet. Otherwise it applies to nothing. It is never carried back to an older payment, answered or not. The first answer to a payment counts ("asks once"). | D15 says "The app asks once" when the payment is made. types.ts says the answer is "for the last card payment above what was owed". Cautious reading: a stray "credit" must not raise L. | test 66 (three parts) |
| 2 | **Saving-share order on one day.** When two paychecks fell on the same day, the order (and so the cumulative rounding) followed entry-id strings ("e100" < "e73"). With one share capped, SaveNow could be 1 unit off. Example: seed 20261216 index 1455. | `sharesOf`: ties follow the money date down to the minute. Income received comes before pay still expected, then received income goes in the order its money moved, then by entry, then by key. | §3 ruling: "Shares are ordered by money date (...; pay first on the same day)". | test 67 |
| 3 | **D14 and skips.** A skip made in one month for an occurrence in a later month made that later month "counted". An automatic-only month's positive result then went to R instead of U. Found on seeds 1 and 777 (index 2094, 2749, 1529). | `replay` (user months): a skip never makes a month counted. | D14: a month counts with "an entry the user made or confirmed". A skip moves no money and confirms none of the month's automatic entries. Cautious reading: U, not R. | test 68 |
| 4 | **Template edits and future-dated ticks.** A bill tick entered before an edit but dated after it was treated as "settled when the edit was made", so the edit did not apply. Found on seed 42 index 1856. | `settledAt` / `resolveTicks(…, movedBy)`: only ticks and payments of the rest dated by the edit's moment settle an occurrence. | Second-round ruling: "Editing a template changes only occurrences not yet settled". No money had moved. Cautious reading: the new, higher amount is due. | test 69 |

## 2. Oracle comparison (model.ts vs model2.ts)

Default seed 20261216, 3,000 scenarios, 40,570 check moments:

| Stage | Field disagreements | Scenarios |
|---|---|---|
| Start of this run | 720 | 31 |
| After fix 1 (D15 binding) and fix 2 (share order) | 66 | 3: index 692, 1290, 2574 |
| After fixes 3 and 4 (found on other seeds) | 66 | the same 3 |

**All 3 remaining disagreements are model2 errors** (worked by hand below). With the one-line model2 change in NEEDS item 1, applied in a scratch copy, the two oracles agree on all 3,000 scenarios with 0 disagreements.

- **692, 1290, 2574: card "set" and D7.**
  - **692.** A card payment of 8092 is dated Sep 23 and entered Sep 24 at 21:27. It comes after a set of 12597 typed Sep 24 at 16:32. model2 subtracts the payment again after the set (C 10422). model.ts keeps it inside the set (C 18514).
  - **1290.** The same happens with a 4900 refund to the card.
  - **2574.** The same happens with an 81342 payment answered "credit". In this case the generator typed the set exactly at the true owed amount *including* the payment (set adjustment 0 in model.ts).
  - **Why model.ts is right.** The ruling says such an entry "follows D7: until answered it is cautiously treated as not included in the set". D7 treats money *in* as already in and money *out* as not yet in. For the card, a purchase is money out (not in the set), while a payment or refund to the card is money in (already in the set). This is also the only cautious reading: subtracting the payment again lowers C and raises L by the payment. The app (creditCard.ts, track K) reads it the same way.
- **Also checked on 6 more seeds** (1, 777, 42, 2027, 5, 123, 8, 3,000 scenarios each, with the model2 fixes applied in scratch). Fixes 3 and 4 came from this. The rest are model2 errors, listed in NEEDS item 2.

`tests/moneyOracles.test.mts` is now **strict by default**: the todo fallback and MONEY_STRICT are removed. At the npm-test count (500) the two oracles agree, with 0 disagreements. At 3,000 the 3 model2 disagreements above make it fail until NEEDS item 1 is applied.

## 3. toApp.ts: the app's canonical numbers (D2)

- **Now read from the canonical source.** P, H, DueBeforeP, Ahead, A, Short, cash(t) and run-out come from `monthFigures(...).today.waiting`: `until`, `horizon`, `dueFirst`, `ahead`, `available`, `short`, `cash`, `runsOut`. These carry `later`, so protection runs past month end. Before, they came from `cashInHand` without `later`, and H, cash and runOut were "n/a".
  - When Today has no `waiting` (the month is over and not short), the same `cashInHand(…, { saving, left, later })` call that spendableToday makes is read directly.
  - When no repeating pay is waiting at all, the app has no figure (`cashInHand` is null). Then P, H, DueBeforeP, Ahead, cash and runOut are unavailable. A falls back to Update balance's left to spend, and Short to the month's shortfall.
- **U and LB are now NaN** (`APP_UNAVAILABLE`), because the app has no figure for them. D14 (U) and the §10 bridge (LB) are not built in the app. Before, they were set to 0, which hid the gap.
- **R and S are still read as the app's own figures under its older rules.** R is `behindOf` (no D3 rollover yet). S is the Savings jar total. So P2 keeps reporting D3 and §10 as mismatches. **Map them** as soon as the savings track exposes rollover R and protected S.
- `APP_DERIVED` is now SaveHeld only, plus A and Short when cashInHand is null.

## 4. properties.ts

- **P1** now also checks two things:
  - `checkL`: L against its README §4.1 definition, worked from the ledger's raw movements with one replay (`numbersAndCheckL`).
  - `checkSixIdentity`: the README §6 identity for L − A, with LB.
- **P2** now compares cash(t) day by day (field `cash`). It counts the moments where the app has no series as unavailable.
- **P3 checks M and H** treat a NaN U or LB (no app figure) as 0. The app's own rules have no U or LB term.

## 5. Property suite at 2,000 scenarios

Seed 20261216: 2,000 scenarios in America/New_York plus 200 in Pacific/Auckland. Took 196 s on 10 threads.

| Property | pass | fail | skip | Failing scenarios per sub-check |
|---|---|---|---|---|
| P1 | 2200 | 0 | 0 | none (266,625 checks, now including checkL and sixIdentity) |
| P2 | 52 | 2148 | 0 | see the P2 table below |
| P3 | 9 | 2191 | 0 | most 1735, cardPayL 1668, cardPayToday 1655, checkH 1501, checkM 735, balanceB 617, addThenDelete 322, todayLeft 143, tickL 1 |
| P4 | 1416 | 25 | 759 (infeasible) | B 25. The same with the HEAD model.ts: the cause is in the app, not this stage's change. |
| P5 | 1861 | 339 | 0 | noShortfall 339, todayPositive 225 |
| P6 | 2172 | 0 | 28 | none |
| P7 | 444 | 1200 | 556 | day+0 1173, graphShown 40, day+1 5, day+2/5/6 2 each, day+3/8/14 1 each |
| P8 | 533 | 1667 | 0 | verdict@most 1405, verdict@todayLeft+1 855, verdict@most+1 476, verdict@todayLeft 133 |

P2, app vs model, per field:

| Field | Mismatching moments | Scenarios | App has no figure (moments) |
|---|---|---|---|
| L | 21831 | 1928 | |
| S | 19863 | 1617 | |
| A | 19745 | 1926 | |
| cash | 18478 | 1777 | 1767 |
| R | 17854 | 1525 | |
| most | 15893 | 1745 | 4210 |
| Due | 10733 | 1390 | |
| B | 10620 | 1633 | |
| DueBeforeP | 9730 | 1219 | 1767 |
| Short | 9278 | 1221 | |
| Rcv | 4161 | 990 | |
| runOut | 3193 | 837 | 1767 |
| Exp | 2898 | 778 | |
| SaveHeld | 2846 | 632 | |
| SaveNow | 2608 | 614 | |
| C | 2080 | 338 | |
| Ahead | 229 | 118 | 1767 |
| SaveM | 187 | 92 | |
| P | 123 | 58 | 1767 |
| H | 67 | 40 | 1767 |

U and LB are not compared (`APP_UNAVAILABLE`).

H, cash and runOut are compared for the first time. Their mismatches, and those of P, DueBeforeP, Ahead and A, now measure the app's D2 numbers against the model. The 1,767 moments where the app has no figure are those where `cashInHand` is null (no repeating pay waiting).

## Verification

- `npx tsc --noEmit`: clean (exit 0). The framework files were also type-checked with a temporary tsconfig: no errors apart from the missing @types/node.
- `tests/moneyModel.test.mts`: 69 of 69 pass. Tests 66 to 69 are new; all 4 fail with the HEAD model.ts.
- `tests/moneyOracles.test.mts`:
  - Default (500 scenarios): 0 disagreements, strict test passes.
  - 3,000 scenarios: 66 field disagreements in 3 scenarios. All are the model2 card-set error (NEEDS 1). With NEEDS 1 applied in a scratch copy: 0.
- `npm test`: 674 tests, 531 pass, 0 fail, 143 todo.

## NEEDS FROM OTHER TRACKS

1. **model2.ts (final integrator). Needed for the strict oracle at 3,000.** In the `cardSet` case (`for (const a of cardApplied) …`), only a purchase entered after the set is cautiously outside it. A payment or refund to the card is cautiously already in the set, unless answered `false`:
   `if (a.p.entered > p.entered && (a.p.kind === "cardSpend" ? inBalance.get(a.p.idx) !== true : inBalance.get(a.p.idx) === false)) after += a.delta;`
   With this alone, the oracles agree on all 3,000 scenarios (verified in scratch).
2. **model2.ts: errors found on other seeds** (3,000 scenarios each). These are not needed for the default seed.
   - **a. D7 answers on partners' ticks.** A D7 answer given on one partner's tick is not applied to the tick that counts for the same occurrence. D11 says they are the same payment. Seen for pay (seed 777 #2576) and bills (seed 5 #2478, #371; seed 8 #519).
   - **b. Take-out refusal looks past the reading moment.** It is judged with knowledge after the reading moment (`when` is not capped at `knowAt`), and `refusedCache` is keyed by event only, not by moment (seed 42 #57, seed 2027 #1138). Fix: cap `when` at `knowAt` and key the cache by (idx, when).
   - **c. Autopay on a balance's own day.** An autopay due on the day a balance is typed is taken as already in the balance. D6/D7's cautious default is "not yet out" (seed 2027 #2180, seed 8 #1695).
   - **d. Ticks of occurrences the schedule no longer has are dropped.** model.ts counts their money once (seed 123 #2330). In that scenario gen.ts ticks bill1's pre-edit day 2028-02-12 after a second edit moved it to the 17th. **The generator owner may want to look at this.**
   - **e. model2 crashes.** It throws "Maximum call stack size exceeded" on seed 2027 #2397 and seed 8 #975.
   - **f. Two D15 answers to one payment.** model2 lets a second answer overwrite the first; model.ts keeps the first ("asks once"). There is no disagreement yet, because gen gives one answer per payment.
3. **Savings track: expose rollover R (D3), protected S (D3/D18), U (D14) and LB (§10)** so toApp.ts can map them. Today R is `behindOf`, S is the jar total, and U and LB are NaN.
4. **P4, 25 scenarios. Cause is on the app side, not this stage.** The app shows "short" in the morning and the model's bank still ends that day below 0. These fail with the HEAD model.ts too. Examples: index 140, 206, 325, which shrink to 0 or 1 events. They belong to whichever track owns spendableToday or cashInHand.

## Risks

- **D15 binding reading.** I read "the payment just entered" and nothing else. The brief's wording, "the most recent unanswered excess payment", would carry a stray answer back to an older unanswered payment (seed 20261216 #2470). I chose the cautious reading, which also matches how the app asks (CardScreen asks while saving that payment). If the integrator prefers the other reading, change `askedFor` in runCard and test 66's second part.
- **Skips and D14.** A skip never makes a month counted. A user who skips an item *during* the month may count as active, but the cautious reading was kept.
- **The oracle test is now strict by default.** It passes at the npm-test count. At 3,000 it fails until NEEDS 1 is applied to model2.
