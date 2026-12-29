# Fix log, round 2: stage customer-fix-2 (2026-12-17/18)

Task: fix every app bug the customer-outcome audit still had open after stage customer-fix-1 ([customer-outcomes.md](customer-outcomes.md) §5, [fixlog-R2-customer-fix-1.md](fixlog-R2-customer-fix-1.md) "Remaining"), settle any reference-model disagreement against the README, list rule questions without deciding them, then re-run the whole audit (1,200 customers, seed 20261217, plus the fresh seed 20261218) and report it in the auditor's structure.

Rules kept: no expected value of any test changed; every new test was seen failing first (against a frozen copy of the code before this stage, `…/cf2/frozen` of 23:54 HST, or before its fix); no reference model touched (`model.ts`, `model2.ts` unchanged; model-changes.md has no row from this stage); `tests/money/customer.ts` (the auditor's) not edited; no new strings, no new screens, no new packages; `package.json` untouched; nothing committed, added or deployed.

## What was still open

| Item | Status before | Status now |
|---|---|---|
| **D19 point 4, last line**: "The question shows again each time the app opens until it is answered." (README §8.4; the audit's B3 "why"; customer-fix-1 Remaining 1) | not built: an item left unanswered at Setup / Update balance / Catch up stayed in the cautious reading (pay in question, bill still due, autopay held but not taken) until ticked or a newer balance the same day answered it | **built** (below) |
| **CF2-4 (new, found here)**: a bill answered "Yes, already in this balance" whose screen tick is deleted is owed again from the next month | app bug, pre-existing | **fixed** |
| **B5 / RQ-6** (CUST-12): which shortfall Today and How Today show when the month is also over | rule question | **rule question, unchanged** (hand-checked below) |
| Q1-Q5, V1, H1 | rule questions / limits of the audit's checks | unchanged, listed |

### D19 point 4: asked again on each opening

- `balanceMoment.openSameDayItemOf(row, byDay)`: whether a row is an item a balance's day asked about whose counting answer (point 3) is missing: a repeating occurrence the month reads with `sameDayAnswer: undefined` (sameDayReading), or an entry made ahead for that day as sameDayEntryReading reads it. Ticked, skipped, confirmed, answered items and the released app's balances (M3 answers, `byV1`) are not open.
- `balanceMoment.withSameDayAnswer(balance, id, answer)`: the balance with the answer added to `sameDayIn`; nothing else changes (its typed figure `balanceAnchor` and `balanceInside` stay, so D22 works the correction out again and B at the balance's moment stays the typed figure).
- `correction.openSameDayQuestionsOf(transactions, templates, now, openedAt, limit, skip)`: every open item, oldest day first. Balances given at or after `openedAt` are left out (their own screen has just asked; asked again the next time the app opens).
- `components/SameDayAsker.tsx`, mounted beside `TickConflictAsker` in `MainApp`: when the app opens (first mount, or back from the background) asks one item at a time with the existing D7 alert (`home.in_balance_question`, "Was this already in the balance you gave on \<date\>?", the item named below as "Rent · £672.19"); Yes / No is saved on the balance (`updateTransaction`, shared budgets included: the answer belongs to the budget, point 3); dismissing leaves it for the next opening. It looks while the app's data arrives (20 s) and after each answer, not on every later change (36 months of never-answered balances: 108 open items found in about 25 ms on a Mac).
- No new strings (the D7 question's wording is reused), no new screen.

**Checked:** the later answer reads exactly as the same answer given on the balance's screen, for the app, model.ts and model2.ts:
- CF2-1 (CUST-3's customer #9 who does not tick): Rent autopay left open at Setup. Asked on Jul 2's opening, not in the Setup session. Yes: B 2,290.87, Due 0, L 2,290.87, A −6,447.60; No: B 1,618.68, Due 0, L 1,618.68, A −7,119.79 (by hand), equal to both models with the answer in `openingSameDay` on Jul 2, Jul 8 and Aug 2; in New York, Honolulu, Auckland and UTC.
- CF2-2: a paycheck in question at an Update balance (E70): Yes Rcv 2,000.00, L 2,020.00, A 2,020.00; No Exp 2,000.00, SaveHeld 0, L 4,020.00, A 2,320.00 (by hand; both models).
- CF2-3: spending entered ahead for the balance's day: Yes B 3,520.00, Due 1,200.00, L 2,020.00; No B 3,475.00, L 1,975.00 (by hand; both models); the Salary item, still unanswered, is still asked.
- Generated scenarios (gen.ts, seeds 20261217 and 20261218): each balance's D19 answers removed and given later, on the next reading day, through these functions, compared with the original on every Numbers field. In each of New York, Honolulu, Auckland and UTC: 350 scenarios (150 of seed 20261217, 200 of 20261218), 312 balances with answers, 206 compared (189 answers given later), **0 differences** (824 comparisons in all). Histories where the open item was already settled by then (a tick, D19 point 5) or where a later action's outcome depended on the reading (a take-out refused in one history and allowed in the other) were not comparable and were counted apart (settled 92, diverged 14).

### CF2-4: a "Yes" without its tick owed again next month

README D19 point 2: Yes = "Paid, inside the balance: in bills paid (a), not in Due"; §11: inside "with its amount even when no tick exists". The screens save a tick (`sameDayTick`) with each Yes to a bill that is not automatic. If that tick is deleted (Spent list), or the answer is given later (above, which saves no tick), the bill's own month read it as paid (sameDayReading) but `monthSummary.dueFromEarlier` (D8, unpaid bills of ended months) applied the answer to autopay rows only, so from the 1st it was Due again: Due +86.13 and A −86.13 in the smallest case (Phone 86.13 answered Yes on Mar 31; Apr 1 Due 172.26 instead of 86.13, A 1,294.18 instead of 1,380.31), in every later month (May 2: Due 258.39 instead of 172.26). Fixed: every row is read with its answer; a bill whose answer counts it paid (`sameDayPaid` set) is not handed on. Autopay rows read as before (answered: paid; unanswered: still due).

### B5 / RQ-6 checked by hand (not changed)

CUST-12 (customer #3, Aug 6 2027): A = −2,053.81, L = −2,203.84, the month's saving 237.93. README §4.1: "When L < 0 it first eats this month's saving ('into your savings by …'), then reads 'over by …'": over by 2,203.84 − 237.93 = 1,965.91. §4.2: "When the month is also over, the deeper shortfall is shown": the deeper of 2,053.81 and 1,965.91 = 2,053.81, which the app shows. D4 read literally (How Today's total = min(A, L)) gives −2,203.84. Both readings come from README text; the user decides (RQ-6). CUST-12 stays `todo` and still fails with `REGRESSION_STRICT=1`.

## Files changed

| File | Change |
|---|---|
| `src/services/balanceMoment.ts` | `openSameDayItemOf`, `withSameDayAnswer` (new, pure) |
| `src/services/correction.ts` | `openSameDayQuestionsOf`, `OpenSameDayQuestion` (new) |
| `src/services/monthSummary.ts` | `dueFromEarlier`: every row read with its D19 answer; a bill answered paid is not owed on (CF2-4) |
| `src/components/SameDayAsker.tsx` | new: D19 point 4's question on each opening |
| `src/components/MainApp.tsx` | mounts `SameDayAsker` next to `TickConflictAsker` |
| `tests/regressionsCustomerFix2.test.mts` | new: CF2-1 .. CF2-4 (each over four zones) |
| `tests/regressionsCustomers.test.mts` | CUST-3's comment only (says where re-asking is built now); no expectation changed |

## Tests

- CF2-1 .. CF2-4 fail on the frozen copy of the code before this stage ("nothing asks again (correction.openSameDayQuestionsOf missing)"; CF2-4: "the tick deleted, the answer still says paid", A 129,418 ≠ 138,031) and pass now.
- `REGRESSION_STRICT=1` on the customer regressions: only CUST-12 fails (RQ-6), as before.
- Property framework, 1,000 + 100 scenarios (default seed, New York + Auckland), before and after this stage: every property's pass / fail / check counts identical, and the merged report identical apart from timings (P2 234, P3 168, P5 3, P7 10, P8 38, P9 23, P10 86 failing scenarios; P1, P4, P6, P11 0).
- `npm test`: 1,072 tests, 1,019 pass, 0 fail, 53 todo (was 1,068 / 1,015 / 0 / 53: the 4 new tests).
- `npx tsc --noEmit`: clean. `node scripts/verify-i18n-consistency.js`: in sync.

## Rerun of the whole audit

| Run | Seed | Customers | Code | Time | Result folder |
|---|---|---|---|---|---|
| Main | 20261217 (the audit's) | 1,200: 500 x 12, 400 x 24, 300 x 36 months; New York 480, Honolulu 240, Auckland 240, UTC 240 | frozen copy of this stage's `src/` and `tests/` (sha1 of `src/services/*.ts src/utils/*.ts tests/money/*.ts` = `9c4f113c…`), taken 00:10 HST Dec 18 | 00:10-02:17 HST, 10 processes, 0 harness errors | `/private/tmp/claude-501/s/765621734997/scratchpad/cf2/full` (`summary.json`, `causes.json`, `causes-by-customer.json`, `tables.md`) |
| Fresh seed | 20261218 | 100 x 12 months | the same | 02:14-02:17 | `…/cf2/fresh` |

The only change after the freeze adds the `limit` and `skip` parameters of `openSameDayQuestionsOf` (read by `SameDayAsker` only, never by the audit or the adapter); `npm test` ran after it.

**Result: identical to customer-fix-1's rerun, customer by customer.** All 1,200 main-run customers and all 100 fresh-seed customers have the same failed sub-checks with the same counts, the same over / under / neither split, the same days and the same oracle count as in `…/cf1/full` and `…/cf1/fresh`. This is expected: the audit's customers never leave a D19 question open and then answer it on opening (the simulator has no such step), and no customer deletes a screen tick, so neither change of this stage is on any simulated path; and no figure the audit reads moved anywhere else (the property framework agrees: identical before and after).

Denominators: 803,957 customer-days, 853,451 events, 26,400 month ends, 142,000 model moments (3,124,000 field comparisons).

| Check | Checks made | Failed | Customers failing / checked | Over / under / neither | Max (USD) | Median | p95 |
|---|---|---|---|---|---|---|---|
| C1 | 905,538 | 1,174 | 97 / 679 | 1,174 / 0 / 0 | 4,445.08 | 463.04 | 2,357.77 |
| C2 | 819,389 | 9,808 | 630 / 1,200 | 9,808 / 0 / 0 | 3,779.86 | 318.61 | 961.63 |
| C3 | 2,516,148 | 24,658 | 68 / 1,200 | 12,676 / 11,982 / 0 | 6,056.93 | 82.19 | 1,460.70 |
| C4 | 3,131,000 | 9,546 | 131 / 1,200 | 9,546 / 0 / 0 | 5,873.39 | 254.84 | 3,881.00 |
| C5 | 161,956 | 397 | 18 / 588 | 397 / 0 / 0 | 1,402.59 | 131.87 | 608.77 |
| C6 | 942,818 | 54 | 6 / 679 | 0 / 54 / 0 | 904.68 | 141.71 | 904.68 |
| C7 | 13,746,539 | 50,412 | 361 / 1,200 | 22,749 / 20,443 / 7,220 | 6,506.76 | 28.21 | 834.71 |
| C8 | 79,200 | 752 | 63 / 1,200 | 390 / 362 / 0 | 6,056.93 | 83.02 | 1,460.70 |
| C9 | 488,330 | 2,081 | 46 / 673 | 1,582 / 0 / 499 | 2,502.08 | 28.72 | 492.93 |
| **All** | | **98,882** | | 58,322 / 32,841 / 7,719 | | | |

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

- Reference models: 0 disagreements in 142,000 moments (3,124,000 field comparisons); fresh seed 0 in 6,500 moments (143,000).
- Held everywhere (0 failures): never overdrawn (452,769 feasible customer-days), no silent fall of protected savings (802,757), B and C equal the customer's own ledger every day (803,957 each) and at every month turn (26,359), month deltas (25,200), Today ≤ A and Today ≤ L (624,758 each), checks M and H (803,957 each), How Today adds up (799,716) with no residual line (3,233,193), graph today (624,758), D24 graph drags (84,470: no earlier day moved), graph predictions (122,844), B and C rounding drift at 26,400 month ends.
- Fresh seed (20261218, 100 x 12 months, 36,556 customer-days, 37,312 events, 1,200 month ends): C1 183, C2 430, C3 726, C4 524, C5 35, C6 0, C7 2,151, C8 21, C9 104 failed checks; causes Q3 2,108, Q4 1,251, Q1 430, Q2 202, Q5 183 only; 0 harness errors; 0 model disagreements.

## Needs from other stages

| Stage | What |
|---|---|
| rules / user | RQ-6 (B5) and Q1-Q5 (unchanged; customer-outcomes.md §10, fixlog-R2-customer-fix-1.md). Also: D19 point 4's re-asking now exists; PROPOSED P-9 (no skip) is still open |
| contract (types.ts), oracle-1, oracle-2, adapter | An event "answer a balance's same-day question later" (writes `sameDayIn` on that balance), read by both models and `toApp.ts` through `withSameDayAnswer`, so the property framework draws later answers itself. Until then CF2-1 .. CF2-3 and the later-answer sweep stand in |
| customer audit (`customer.ts`) | Customers who leave a D19 question open (`sameDay: "later"`, 309 personas) could answer it truthfully on their next opening through `openSameDayQuestionsOf` / `withSameDayAnswer`, as the app now asks. The audit's B3 customers would then show the asked-again path end to end. customer-outcomes.md §5.1 / §11 still list B1-B5 and M1 as open (customer-fix-1 and this stage settled all but B5 = RQ-6) |
| adapter | A way to delete a screen-made `sameDayTick` (no contract event names it), so CF2-4's path is drawn by the generator |
| UI review | The asked-again alert on a real phone: timing at launch, next to the D11 alert, and with VoiceOver |

## Risks

- **The asker runs at every opening.** For a budget with many balances it reads one month per balance day (about 25 ms for 36 months on a Mac; more on an older phone), only during the first 20 s after opening and after each answer. A question can appear right at launch; one at a time, and dismissable.
- **Answers to old balances change old months.** An answer about an item of a past month changes that month's income or bills paid as README says (a later "Yes" makes pay income of m, `result(m)` §3), so R and S can move, as they do for any later D7 or D22 change. B never moves (D22).
- **CF2-4 changes Due only where a bill answered Yes has no tick**, a state the property framework and the customer audit do not draw (the property runs are identical before and after).
- **Untested on a device**: `SameDayAsker` was checked through its functions and `tsc`; AppState transitions and Alert stacking were not exercised.

## Translations

None: no new strings (`home.in_balance_question`, `common.yes`, `common.no` are reused). `node scripts/verify-i18n-consistency.js`: in sync.
