# Fix log, round 2: stage customer-fix-1 (2026-12-17)

Task: fix every app bug the independent customer-outcome audit found ([customer-outcomes.md](customer-outcomes.md) §5.1: B1-B5), settle its reference-model disagreement against the README (§5.3: M1), list its rule questions without deciding them (§5.2: Q1-Q5), then re-run the whole audit (1,200 customers, seed 20261217) and report it in the auditor's structure.

Rules kept: no expected value of any test was changed; every new or activated test was seen failing first (`REGRESSION_STRICT=1`, or against a copy of the code before this stage); the one model change follows README Appendix A.4.1 and was made without reading `src/` (logged in [model-changes.md](model-changes.md), cf1-1); no new strings, no new screens, no new packages; `package.json` untouched; nothing committed, added or deployed. `tests/money/customer.ts` (the auditor's) was not edited.

## Per item

| Audit item | What it was | Status | Fix |
|---|---|---|---|
| **B2** How Today's total is L, not min(A, L), with no repeating pay (CUST-2, CUST-11) | `spendableToday`'s no-pay branches always returned the month basis, so How Today explained L while Today showed A | **fixed** | `monthSummary.cashWithoutPay` also returns the parts of the money in hand (paid, carried, correction, card credit); `spendableToday` gives the no-pay branches a "hand" basis whenever A < L or A ≤ 0 (the same test the pay branch uses), with P (the 1st) and the run-out day. Its lines add up to A (check H). `useBudgetMonth.payday` falls back to the basis's P; HowTodayScreen shows the run-out day for no-pay budgets too. `explainToday` adds `have.untilPay` (true only when a real payday is coming) so How Today and the setup's first-number slide say "Left this month" / "for the rest of the month", never "until payday … more comes in on payday" to someone with no pay |
| **B1** card debt confirmed at Setup counted as today's spending (CUST-1) | `spentTodayOf` and the engine's day lists counted the older-card-balance line (a card set above what the app knew, or a D21 "I owed more" extra) as spending | **fixed** | README §3 ruling: older card debt "is not spending". It is now read as less money on its day, exactly as a balance below the entries is (`adjustEachDay`): it comes off what earlier days left first and only what goes past that is shared over the days from then on. Excluded from `spentTodayOf`, `everydayEachDay`, `spentBeforeBalance`. L, A, B, C unchanged (the run-start money is the same); only the day's split changes |
| **B3** autopay due on the Setup day, question left open, stays due for ever (CUST-3) | **Not an app bug: an adapter defect.** Plan shows such an autopay open (`sameDayPaid` null → `isAutoPaid` false → `useBillPayment.isPaid` false), and its circle saves a tick and asks the D7 question (`togglePaid` → `withBalanceAnswer`). `tests/money/toApp.ts` read every autopay tick as "already paid, nothing saved" | **fixed in the adapter** | `toApp.tick`: when Plan shows the autopay open, the tick is the ordinary circle (logged in [test-changes.md](test-changes.md)). No app change was needed; CUST-3 passes with the app as it was. The README D19 point 4 line "the question shows again each time the app opens until it is answered" is still not built (Remaining, below) |
| **B4** a later Update balance moves a late paycheck tick into another month; protected savings fall silently (CUST-10) | `balanceMoment.lateTicksOnDueDays` looked only at the newest balance of each month, so a second balance in December dropped the Dec 1 balance that held the Nov 30 tick, and the tick went back to December | **fixed** | Every balance given is considered (D22: an entry inside a balance is inside every later one; D20: historical records never change silently) |
| **B5** deeper shortfall not shown when the month is also over (CUST-12) | The audit expects Today and How Today to show −L (2,203.84, which includes the month's saving that cannot be made). The app shows Short = −A (2,053.81), the deeper of Short and the over-by beyond the saving (1,965.91) | **not changed: rule question RQ-6** | The README reading recorded for P7 by triage-1 ([test-changes.md](test-changes.md): "the deeper of Short and the over-by beyond the saving") and `properties.ts`'s `todayLeft` check both give the app's figure; D4 literally says How Today's total is min(A, L) = L. The two rules disagree in this corner; CUST-12 stays `todo` |
| **M1** model2.ts counted weekly / two-weekly occurrences before the rhythm's start (CUST-9) | `occurrencesOf` let the first index go below 0 | **fixed in model2.ts** (README A.4.1) | `k0 = max(0, …)`; model-changes.md cf1-1 |
| Q1-Q5 | rule questions | **not decided** | Listed below, unchanged |

## Files changed

| File | Change |
|---|---|
| `src/services/monthSummary.ts` | B2: `cashWithoutPay` returns paid / carried / correction / cardCredit; `spendableToday` `withoutPayBasis()` for both no-pay branches. B1: older card balance excluded from `spentTodayOf`, `everydayEachDay`, `spentBeforeBalance`; added as a negative step in `adjustEachDay` |
| `src/services/explainToday.ts` | `have.untilPay` |
| `src/services/balanceMoment.ts` | B4: `lateTicksOnDueDays` reads every balance |
| `src/hooks/useBudgetMonth.ts` | `payday` from `held.until`, else the basis's P |
| `src/screens/HowTodayScreen.tsx` | run-out day also from the no-pay basis; "until payday" wording only with `untilPay` |
| `src/components/FirstNumber.tsx` | "until payday" wording only with `untilPay` |
| `tests/money/toApp.ts` | B3 adapter fix (autopay shown open on Plan) |
| `tests/money/model2.ts` | M1 (README A.4.1) |
| `tests/regressionsCustomers.test.mts` | CUST-1, -2, -3, -9, -10, -11 activated; comments of CUST-3 and CUST-9 say where each was fixed; no expected value changed |
| `tests/regressionsCustomerFix.test.mts` | new: CF1-1 (no pay, month over and short deeper: How Today = A, the month's wording, P, run-out day), CF1-2 (older card debt set mid pay period: not spent today; Today 441.03 worked by hand) |
| `docs/money-rules/model-changes.md`, `test-changes.md` | rows cf1-1; toApp.ts and the activation |

## Tests

- New tests failing first: CF1-1 and CF1-2 fail on a copy of the code before this stage (`…/cf1/before`: "kind month ≠ hand", "spent 20000 ≠ 0") and pass now. CUST-1, -2, -3, -9, -10, -11 failed with `REGRESSION_STRICT=1` before their fixes and pass now (activated). CUST-12 still fails strictly (rule question).
- `npm test`: 1,068 tests, 1,015 pass, 0 fail, 53 todo (was 1,066 / 1,007 / 0 / 59).
- `npx tsc --noEmit`: clean. The changed test files type-check on their own apart from the pre-existing `toApp.ts:582` (`link`) error and the missing node types of that ad-hoc config.
- `node scripts/verify-i18n-consistency.js`: in sync; no new strings (nothing to translate).
- Property framework, 1,000 scenarios (1,100 with the zone split), default seed, before and after this stage: P1, P4, P6, P11 0 failures both; P2 243 → 234 failing scenarios (5,801 → 5,757 checks); P3 168, P5 3, P7 10, P8 38, P9 23, P10 86 unchanged; no property got worse and no scenario failed that passed before.

## Remaining (not done here)

1. **D19 point 4, last line: "The question shows again each time the app opens until it is answered."** Not built. An unanswered same-day autopay stays held (cautious, as D19 point 4 says) until it is ticked on Plan (which now works end to end) or a newer balance answers it. Building the prompt needs a contract event for "answer a balance's same-day question later" (`types.ts`), both reference models and the adapter first, so that the app change can be checked; then a Yes / No question on open, reusing `home.in_balance_question` (no new string).
2. **RQ-6 (B5)**, below.

## Rule questions (not decided; the user's)

Q1-Q5 as in [customer-outcomes.md](customer-outcomes.md) §10, unchanged by this stage, plus:

- **RQ-6 (from B5).** When the month is over and the money until payday is short too, which shortfall do Today and How Today show? (a) the app's and the P7 reading: the deeper of Short (−A) and the over-by beyond the saving (CUST-12: 2,053.81); How Today's total then equals Today's figure. (b) the audit's reading of D4: min(A, L), with L including the month's saving that cannot be made (2,203.84), on Today and How Today. 2 customers of 1,200 in the audit.

## Rerun of the whole audit

| Run | Seed | Customers | Code | Time | Result folder |
|---|---|---|---|---|---|
| Main | 20261217 (the audit's) | 1,200: 500 x 12, 400 x 24, 300 x 36 months; New York 480, Honolulu 240, Auckland 240, UTC 240 | frozen copy of this stage's `src/` and `tests/` (sha1 of `src/services/*.ts src/utils/*.ts tests/money/*.ts` = `3b6c4a83…`), taken 21:40 HST | 21:41-23:50 HST, 10 processes, 0 harness errors | `/private/tmp/claude-501/s/765621734997/scratchpad/cf1/full` (`summary.json`, `causes.json`, `causes-by-customer.json`, `tables.md`) |
| Fresh seed | 20261218 | 100 x 12 months | the same | 21:45-21:50 | `…/cf1/fresh` |

The only change after the freeze is display wording (`have.untilPay` and the two screens that read it): no figure the audit reads changed; `npm test` was run after it.

Denominators are the audit's: 803,957 customer-days, 26,400 month ends, 142,000 model moments (3,124,000 field comparisons). 853,451 events (853,253 in the audit: customers spend what Today shows, so B1's corrected day amounts change a few lives).

| Check | Checks made | Failed (audit → now) | Customers failing / checked | Over / under / neither | Max (USD) | Median | p95 | Causes now |
|---|---|---|---|---|---|---|---|---|
| C1 | 905,538 | 1,174 → 1,174 | 97 / 679 | 1,174 / 0 / 0 | 4,445.08 | 463.04 | 2,357.77 | Q5 870, Q3 195, Q1 63, Q4 36, V1 10. Identical per customer to the audit. `neverOverdrawn` 0 of 452,769 |
| C2 | 819,389 | 9,819 → 9,808 | 630 / 1,200 | 9,808 / 0 / 0 | 3,779.86 | 318.61 | 961.63 | Q1 only. `noSilentFall` (B4) 3 → **0** of 802,757 |
| C3 | 2,516,148 | 25,624 → 24,658 | 68 / 1,200 | 12,676 / 11,982 / 0 | 6,056.93 | 82.19 | 1,460.70 | Q3 only (B3, B4 gone). B, C, month deltas and turns of B and C: 0 |
| C4 | 3,131,000 | 9,676 → 9,546 | 131 / 1,200 | 9,546 / 0 / 0 | 5,873.39 | 254.84 | 3,881.00 | Q3 7,943, Q5 1,357, Q4 99, Q1 81, V1 49, Q2 17. Today ≤ A and ≤ L: 0 of 624,758 each |
| C5 | 161,956 | 448 → 397 | 18 / 588 | 397 / 0 / 0 | 1,402.59 | 131.87 | 608.77 | Q3 only (B4 gone) |
| C6 | 942,818 | 180 → **54** | 6 / 679 | 0 / 54 / 0 | 904.68 | 141.71 | 904.68 | Q3 28 (3 customers), H1 26 (3; app = both models). B1 gone: every remaining failure is on the same customer and day as in the audit, except #391's, which moved from its setup day (B1) to a day where A = 0 in the app and both models |
| C7 | 13,746,539 | 126,912 → **50,412** | 361 / 1,200 | 22,749 / 20,443 / 7,220 | 6,506.76 | 28.21 | 834.71 | Q3 29,215, Q4 21,170, B5 27. How Today's total ≠ min(A, L): 69,463 → **27** (B5 only). D24 drags 84,470, graph predictions 122,844, checks M and H, How Today adding up: all 0 |
| C8 | 79,200 | 782 → 752 | 63 / 1,200 | 390 / 362 / 0 | 6,056.93 | 83.02 | 1,460.70 | Q3 only (S). B and C drift 0 at all 26,400 month ends |
| C9 | 488,330 | 2,199 → 2,081 | 46 / 673 | 1,582 / 0 / 499 | 2,502.08 | 28.72 | 492.93 | Q3 1,979, Q1 102 |
| **All** | | 176,814 → **98,882** | | 58,322 / 32,841 / 7,719 (audit 128,034 / 39,670 / 9,110) | | | | |

Root causes now (classified with the auditor's `classify.mts`; every bucket checked by hand where it moved):

| Cause | Failed checks | Customers | Over / under / neither | Max / median / p95 (USD) | Smallest example |
|---|---|---|---|---|---|
| Q3 late tick month | 65,167 | 120 | 37,699 / 24,387 / 3,081 | 6,506.76 / 91.66 / 1,619.20 | #14 C7:appVsModel:Rcv 2027-07-06 (CUST-4) |
| Q4 amount-varies amounts | 21,305 | 264 | 8,341 / 8,428 / 4,536 | 2,357.17 / 12.36 / 90.40 | #103 SaveNow 2027-01-31 (CUST-5, CUST-6) |
| Q1 held vs kept saving | 10,054 | 630 | 9,952 / 0 / 102 | 3,779.86 / 313.13 / 961.63 | #10 C2:heldSavingKept 2027-04-01 (CUST-7, CUST-8) |
| Q5 legacy savings above what the bank can spare | 2,227 | 68 | 2,227 / 0 / 0 | 4,445.08 / 642.52 / 2,606.61 | #176 C1 2026-12-17 |
| V1 varying bill above its schedule | 59 | 4 | 59 / 0 / 0 | 185.16 / 95.73 / 185.16 | #239 C4 2028-02-01 |
| B5 / RQ-6 deeper shortfall | 27 | 2 | 27 / 0 / 0 | 104.40 / 8.86 / 104.40 | #3 How Today 2027-08-06 (CUST-12) |
| H1 the C6 check's threshold | 26 | 3 | 0 / 26 / 0 | 904.68 / 326.64 / 904.68 | #391 C6 2027-11-24 |
| Q2 irregular income timing | 17 | 3 | 17 / 0 / 0 | 781.26 / 603.65 / 781.26 | #1156 C4 2027-04-01 |
| B1, B2, B3, B4 | **0** | 0 | | | |

- **Reference models:** 0 disagreements at 142,000 moments (3,124,000 field comparisons) in 1,200 customers (the audit: 7,120 in 34, all M1). Fresh seed: 0 (the audit's fresh run: 414).
- **Newly visible, same cause:** 4 customers (#8, #425, #844, #1092) now fail How Today's savings line, because How Today now shows the money in hand for budgets with no pay; the line equals the app's S, which differs from the own ledger by Q3 on the same days (C3:S). #425's life also changed path (it spends what Today shows) and now ticks a May 31 pay on Jun 1: Q3.
- **Fresh seed (20261218, 100 x 12 months, 36,556 customer-days):** C6 9 → 0, C7 7,275 → 2,151, oracle 414 → 0; C1, C3, C4, C5, C8, C9 unchanged; causes Q1, Q2, Q3, Q4, Q5 only.

## Needs from other stages

| Stage | What |
|---|---|
| rules / user | RQ-6 (B5) and Q1-Q5. README Appendix A.3.5 asks that every model-changes.md row of this round be listed there: add cf1-1 (A.4.1 applied to model2.ts) |
| contract (types.ts), oracle-1, oracle-2, adapter | D19 point 4's "asked again each time the app opens" needs an event for answering a balance's same-day question later (writing `sameDayIn` on that balance), read by both models and `toApp.ts`, before the app prompt can be built and checked |
| customer audit (customer-outcomes.md is the auditor's) | Its §5.1 / §11 still list B1-B5 and M1 as open; B1, B2, B4 and M1 are fixed, B3 was the adapter (test-changes.md), B5 is RQ-6. The release-readiness report should take the rerun's numbers above |
| generator (gen.ts) | Weekly / every-two-weeks templates whose `start` is more than one period after `from`, so the framework's own oracle test exercises M1 (it never did) |
| adapter (toApp.ts) | Pre-existing type error at `toApp.ts:582` (`link` on the refund branch), outside the project's `tsc` |

## Risks

- **B1** changes the day's amount on any day with older card debt (a card set above what the app knew, or a D21 "I owed more"): it is now taken from what earlier days left instead of counted as spent. L, A, B and C do not move; only the split between days does, and "Spent today" no longer shows the debt. Property runs (P3 entry equivalence, P4 sustainability, P6, P7 graph) are unchanged at 1,000 scenarios.
- **B4** now lets every balance of a month, not only the newest, hold a late tick on its due day. More late ticks keep their due day's month in budgets with several balances a month; the P2 count went down (243 → 234 failing scenarios) and nothing else moved.
- **B2** changes what How Today and the setup's first-number slide show to people with no repeating pay (A instead of L, "Left this month", a run-out day). Checked through the functions; not seen on a device.
- The audit's numbers come from a frozen copy; the one later edit is wording only.
