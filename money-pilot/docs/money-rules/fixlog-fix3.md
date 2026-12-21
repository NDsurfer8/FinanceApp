# Stage fix-3 (2026-12-21): after the final freeze

[← Money rules](README.md) · [Release readiness](release-readiness.md)

The user answered "keep going" to: "Should I fix P-10, the unsaved Yes answer and the MR-34 group as bugs, then rerun the affected checks on a new locked version?" This stage made the fixes. It ran no big runs. The freeze `008f20c6…` no longer matches the working tree. Nothing was committed or deployed.

## 1. MR-34: "set savings to an amount" anchored (app bug, fixed)

- **Cause.** `savings.savingsSetEntry` saved D18's set as a fixed difference: a move in, or a take-out, of (amount typed − total shown). When a move or take-out dated before the set was later deleted, added or changed, the difference stayed. Smallest example (seed 20261216 #11808, EUR): move €165.42 in, set savings to €0 (a take-out of €165.42), delete the move. Result: €165.42 more to spend that never existed (L 2,357.72 instead of 2,192.30). Both models read D18 as an anchor: S + SaveHeld = the amount typed at that moment, from today's data.
- **Fix.** The set entry also keeps `savingsJarBefore`, the net of the jar's moves before it, and `savingsJarFrom`, the carry start. When read, `utils/savingsSetAnchor.anchoredSavingsSets` moves its difference by what has changed among those moves since (README §11). The entry read carries the new net, so it is idempotent, and safe to save back. Entries saved without the field count as before. It is applied in `dateUtils.onTheirDays`, which every loader and reader already runs, and in `monthSummary.jarHeld` and `jarHeldBefore`, which read the raw list for B.
- **Changed:** `src/utils/savingsSetAnchor.ts` (new), `src/utils/dateUtils.ts`, `src/services/savings.ts` (`savingsSetEntry` takes `{ transactions, carryStart }`; the preview passes them), `src/hooks/useSavingsJar.ts`, `src/services/monthSummary.ts` (`jarHeld`, `jarHeldBefore`), `tests/money/toApp.ts`.
- **Tests:** `tests/regressionsFix3.test.mts` "MR-34 (fix-3)" ×3 (fail on the freeze, pass now); found `P2_L_setSavingsMoveDeleted-f3.json` and `P2_R_setSavingsMoveDeleted-f3.json` (fail on the freeze, pass now, locked).
- **The category's examples:** #11808, #37618 (seed 20261216) and #31286 (seed 762764649, Auckland) now pass every property. #755 already passed. #934 still fails, for another cause: a bill tick dated ahead of a balance (G-aheadTick, a README gap).
- **Not covered:**
  - Model 1 also absorbs changes to earlier months' kept saving and to SaveNow at the set. The app anchors only on the jar's moves. Whether the frozen runs' 73 + 59 budgets include such cases will show in the next big run.
  - A set that changes nothing saves no entry, so nothing anchors it (as before).
- **`P5_noShortfall_setSavings.json` (open, tagged MR-34)** is not this bug. Its root cause is P-2 (class F). The Sep 30 pay was entered late, on Oct 6. The app counts it in October and the models in September, so SaveHeld at the set differs (66.75 vs 0), and D18 splits the total differently. Checked: with the late entries entered on time, or without the set, the app equals both models at Nov 5.
- `PlanScreen.tsx` no longer calls `setCarryStart` (the old fixlog-E2 NEEDS item is done).

## 2. P-10 approved and built (rule change; app, model.ts and model2.ts)

See README §8.5 P-10 (APPROVED), §11 `aheadIn`, and model-changes.md f3-1 and f3-2.
- **App:**
  - `balanceMoment.aheadTicksInside` saves on each balance the direct deposits it holds by an early tick (`aheadIn`, from `correction.ts`).
  - `withdrawnAheadTicks` and `isWithdrawnAhead` find the ones whose tick is gone, when they are listed by the newest balance and their day has come.
  - `monthSummary.summarizeMonth` makes such a deposit a row of nothing in the month: amount 0, with `questionAmount` and `questionAhead`. It moves no money and is in no total, but `savingBase`, the saving shares and `cashWithoutPay`'s base count its amount (D19 point 4, "its saving share held").
  - Plan (`useBudgetMonth.earnedIncome`) and the calendar (`monthDays`) show it open, with its amount. No text was added.
- **Agreement:** app, model 1 and model 2 agree on both found files and on 12 variants (seed #15742): with a savings goal, in the same month, ticked again, a later balance, deleted before its day, and skipped.
- **Tests:** `regressionsFix3` "P-10 (fix-3)" ×3: 2 fail on the freeze and pass now, and 1 guards the re-tick reading. Found `P10_B_…` and `P10_modelB_d22-ddReexpectedAfterEarlyTickDeleted.json` pass and are locked.
- **Limit:** a balance saved before this version has no `aheadIn`, so its old reading stays.

## 3. "P-3 with D11" (#50469 Honolulu): not built, needs the user

There is no correct fix under the approved rules without a new question.
- **What happens.** The partner ticks Feb 28's Salary. Then I add the same pay through Quick add (event 54, dated Feb 28). In the app a Quick add entry carries no occurrence id. Feb 28 is already settled, so D10 links the entry to the only open occurrence that fits, Feb 29. Feb 29 then shows settled, and the Feb 29 balance never asks about it.
- **Why D10's own question doesn't help.** "Is this Salary for Feb 29?" answered No leaves an unlinked one-off income beside the partner's tick, so the pay counts twice.
- **What would.** Only P-3's question, "Is this the Salary already ticked?", gives the models' reading: one payment (D11), the D11 amount question, and Feb 29 open and asked.

## 4. Audit concern 3: triage of the open found files tagged with fixed MR ids, and the unfiled ones

Each was replayed. App and both models were compared at the failing moment, then the suspected cause was removed to confirm it.

| File | Tag | Cause | Class |
|---|---|---|---|
| P5_noShortfall_partnerDuplicateTick | MR-18 | The partner ticks Jan 25's pay. My Quick add of the same pay can't link to a settled occurrence, so the pay counts twice (Rcv 618,501 vs 306,308) | README gap **P-3** |
| P8_verdict@most+1_balanceDayAutoItem | MR-01 | A legacy budget, checked on Feb 15, before its Mar 1 migration | harness, known category **preMigration** |
| P8_verdict@most_takeout | MR-12 | Rent of Oct 29 ticked late on Nov 1. Gone when ticked on time | README gap **P-2** (class F) |
| P8_verdict@most_earlyTickNextMonth, P8_verdict@todayLeft+1_earlyTickNextMonth | MR-30 | Jan 1 rent ticked on Jan 1 for Dec 31, and the Dec 26 pay entered late. Gone when entered on time | README gap **P-2** (class F) |
| P5_noShortfall_applePayReimport | unfiled | An unconfirmed income entered ahead in a legacy month (Nov 2027; migration Dec 1). Gone without it, or without the legacy months | README open question **A.1.12 in legacy months** (t1-4, Appendix A.8) |
| P8_verdict@most_applePayReimport | unfiled | Income entered ahead and confirmed after a balance, answered "not in the balance". The app has **no D7 question when Plan confirms one-off income**, so it keeps the cautious "inside" reading (B 1,907,048 vs 1,966,185). The adapter drops the answer silently | **app gap, needs UI** (a D7 question on Plan's "Received" for income entered ahead, confirmed after a balance). Not built |
| P8_verdict@most_delete | unfiled | A refund entered ahead for the balance's day, at 14:36, after the 13:09 balance. The app reads it by day (inside), the models by its minute (after). Gone when the refund is before the balance | README gap **P-1** (class D) |
| P5_noShortfall_setSavings | MR-34 | See §1 | README gap **P-2** (class F) with D18 |

None of these is an app bug that can be fixed under the approved rules without a new question.

**G7:** found `P7_dayD_graphDraggedDayG7-f3.json` (Run A #38624, no events) is saved, open. It reproduces: tried 141.816 on day +3, the dragged day shows 0 short where D24 needs −47.272 to −0.001.

## 5. Checks (current working tree, 2026-12-21)

| Check | Freeze `008f20c6…` | Now |
|---|---|---|
| `npx tsc --noEmit` | clean | clean |
| `npm test` | 1,129 tests: 1,058 pass, 0 fail, 71 todo | 1,138 tests: 1,068 pass, 0 fail, 70 todo |
| `MONEY_STRICT=1 REGRESSION_STRICT=1 npm test` | 1,058 pass, 69 fail, 2 todo | 1,068 pass, 68 fail, 2 todo. Only differences: the two P-10 found files now pass, and the new G7 file fails (open) |
| found/ | 353 files, 49 open, 304 locked | 356 files, 48 open, 308 locked; no locked file fails |
| `node scripts/verify-i18n-consistency.js` | synchronized | synchronized (10 languages) |
| `cd functions && npm test` | 50 / 50 | 50 / 50 |

**Sample, 2,000 scenarios of seed 20261216 in New York and 200 in Auckland, all properties, frozen copy vs now.** In failing scenarios and failed checks, every property is identical:

| Property | Failing scenarios | Failed checks (before / now) |
|---|---|---|
| P1 | 0 | 0 of 271,935 |
| P2 | 472 | 11,921 of 664,730 |
| P3 | 306 | 772 of 264,537 / 264,536 |
| P4 | 0 | 0 of 91,672 |
| P5 | 10 | 46 of 27,748 / 27,758 |
| P6 | 0 | 0 of 67,312 |
| P7 | 26 | 28 of 132,935 |
| P8 | 83 | 97 of 11,228 |
| P9 | 54 | 96 of 5,305 |
| P10 | 180 | 379 of 75,104 |
| P11 | 0 | 0 of 2,128 |

The sample has no MR-34 or P-10 case: MR-34 hit about 0.7 and P-10 about 0.1 of every 1,000 budgets in the frozen runs. So it shows no regression, but it doesn't measure the fixes. The next big run will.
