# Round 3 Part B (2026-12-21): P-5, irregular income

[← Money rules](README.md) · decision: [decisions-needed.md](decisions-needed.md) · design: [round3-design.md](round3-design.md) §7 · rule: README §8.5 P-5

Built on the tree after Part A (fixlog-round3A.md). Nothing committed or deployed. The code no longer matches freeze `008f20c6…`.

## What changed

| Where | Change |
|---|---|
| `src/services/savingsPlan.ts` | `BudgetPlan.expectedIncomeOn` (optional, a local day's start in ms); `cleanPlan` keeps it only when it is a positive number; `setExpectedIncomeOn` / `expectedIncomeOn()` / `expectedIncomeOnOf(plan)` (the same pattern as `rolloverFrom`) |
| `src/services/savingsPlanSync.ts` | `encode` keeps the field on every write once set; `noted` sets the figures' setting on every plan read (widgets and reminders plan over the same period) |
| `src/contexts/DataContext.tsx` | sets the setting from the plan on screen; the figures are worked out again when it changes (`repeatingForFigures` dependency) |
| `src/services/monthSummary.ts` | `planningPeriodEnd(today, expected)` = max(expected day, today ⊕ 1 month), never past the D23 cap. `cashWithoutPay`: P = that end, the window today .. P (H = P + 1), `runOf` shared with `windowOf`; returns the projected gap `gap` (G) and `gapUntil`. `monthFigures.planning`; `planningOf` for the screens. The daily spread (`deadlineRun`) now uses each point's real day offset (identical for consecutive days) so that, with no repeating pay, the series is the month's days plus each bill day of the period after the month. |
| `src/hooks/useBudgetMonth.ts` | `planning` (P, G, its last day) for Plan and How Today |
| `src/screens/PlanScreen.tsx` | "Next income expected" (optional date; a small clear button), one note line, and the projected-gap line when G > 0. Saved on its own through `commitBudgetPlanChange`: refused by rules that do not know it, nothing changes on screen |
| `src/screens/HowTodayScreen.tsx` | the planning-period line |
| `src/screens/TodayScreen.tsx` | "Short by \<run-out day\>" when short inside the period |
| `src/locales/*.json` | `plan.next_income`, `plan.next_income_note`, `plan.gap`, `how.planning_period`, `home.short_by` (9 languages machine-drafted, **unreviewed**) |
| `firebase-database-rules.json` | `budgetPlan.expectedIncomeOn`: a whole positive number below 2100-01-01 (not deployed) |
| `tests/money/model.ts`, `model2.ts` | r3-8, r3-9 (model-changes.md) |
| `tests/money/types.ts`, `toApp.ts`, `properties.ts` | the `expectedIncome` event; `Numbers.G`, compared by P2 |

## A reading settled here (to confirm)

The design said Today's share runs "with P replaced by planEnd" (spread over the whole period). Built that way first, it changed the daily amount of **every** budget without repeating pay, including ones with no bills at all (E80, the user's D24 example: 100.00 a day became 70.97; 50 tests of the established monthly daily budget failed). The month-end spread with only A capped gives E79 130.00 a day for four days, then 0 until the rent: a cliff. Built instead: money no bill needs is shared over the month as before; each bill of the period after the month is a deadline of D13's even spread. E79: 28.13 a day (450.00 over the 16 days to the Jan 1 rent); E80 unchanged. A (and so "Can I afford it?" and the protection) is the period's either way.

## Hand-worked figures (E79: Dec 17, B 2,000.00, rent 1,500.00 on the 1st, phone 50.00 on the 20th)

| Expected day | P | A | Short | G (to) | Today |
|---|---|---|---|---|---|
| none, or Jan 10 | Jan 17 | 450.00 | 0 | 2,650.00 (Mar 17) | 28.13 |
| Feb 15 | Feb 15 | −1,100.00 | 1,100.00 by Feb 1 | 3,100.00 (Apr 15) | short −1,100.00 |

App, model.ts and model2.ts agree on every figure (tests/regressionsRound3B.test.mts).

## Tests

- New `tests/regressionsRound3B.test.mts`, 9 tests: the three E79 rows (app = model 1 = model 2), the expected day is never money (B, Rcv, Exp, L unchanged), the newest setting counts and clearing returns to one month, D23 unchanged with repeating pay, `planningPeriodEnd`, the plan field, a refused write changes nothing. The file cannot load on the code before Part B.
- Expected values changed by the decision in 13 test files, each recomputed by hand in its comment (test-changes.md, round 3 B rows).
- New open saved example `P7_after_planningPeriodSlide-r3b.json` (below).
- Rules emulator: one new test; 28/28.

## A new open finding

`P7_after_planningPeriodSlide-r3b.json` (seed 20261216 #259, New York; no pay; rent on the 13th, daycare on the 20th). Each graph day plans one month ahead from itself, so the Feb 20 reading sees the Mar 13 rent, which the Feb 7 reading (the one the drag is tried from) does not. 2,636.56 dragged onto Feb 10 is within that day's amount at Feb 7, past it at Feb 20, so Feb 20 shares it out kindly: 2,331.22 instead of untried − x = 2,055.12. Today and earlier days never move (D24 holds); every day stays within A. Kept open for the user: it is the sliding period's consequence, not an arithmetic error.

## The customer simulator's own reference (tests/money/customer.ts)

Its independent window (`projection`) ran to the D23 cap for every customer. With no repeating pay it now runs to today ⊕ 1 month (P-5; these customers never state an expected day). Before this, all 5 irregular customers rerun after the change failed C4/C5/C9 by up to 20,819.61 USD, because the reference still held 13 months of bills; after it, C4 and C5 have 0 failures.

## Checks (tree after Part B)

| Check | Before Part B (copy of the tree) | After |
|---|---|---|
| `npx tsc --noEmit` | clean | clean |
| `npm test` | 1,169 tests: 1,118 pass, 0 fail, 0 skipped, 51 todo | 1,179 tests: 1,127 pass, 0 fail, 0 skipped, 52 todo |
| Strict, regression files | 9 fail (all todo) | 9 fail (the same files) |
| Strict, saved examples | 33 of 358 open | 34 of 359 open (the same 33 + the new P7 file) |
| i18n | in sync | in sync |
| functions | 50/50 | 50/50 |
| Rules emulator | 27/27 | 28/28 |
| model.ts vs model2.ts, 500 budgets (seed 20261216) | 0 disagreements | 0 disagreements |

**Sample**, seed 20261216, 2,000 New York + 200 Auckland (failing budgets / failed checks):

| Property | Before | After | |
|---|---|---|---|
| P1 | 0 / 0 | 0 / 0 | |
| P2 | 350 / 8,451 | 350 / 8,463 | the same budgets; G adds 11 failed checks inside them |
| P3 | 306 / 772 | 306 / 772 | |
| P4 | 0 / 0 | 0 / 0 | |
| P5 | 7 / 30 | 7 / 30 | |
| P6 | 0 / 0 | 0 / 0 | |
| P7 | 26 / 28 | 52 / 57 | +26 budgets, all the "after" sub-check, all "over" (max 2,088.76): the planning-period slide above. `before` and `dayD` unchanged. |
| P8 | 70 / 81 | 71 / 81 | |
| P9 | 49 / 91 | 49 / 91 | |
| P10 | 43 / 134 | 44 / 138 | |
| P11 | 0 / 0 | 0 / 0 | |

**Irregular customers** (seed 20261217; the 5 of indices 8 … 151 that ran in both trees: 110, 122, 140, 143, 151): C1, C3, C4, C5, C6, C8 0 failures before and after; oracle disagreements 0. C2 `heldSavingKept` 4 → 27 failed checks and C9 `goalBehindShown` 0 → 3: the open category of the final run (C2 heldSavingKept 9,808): under the 13-month rule these customers were always "short", so no saving was ever held and nothing could fail; with a one-month period a saving is held during the month and meets the same open question. Not a new cause.
