# Fix log, round 2: fix-residue stage (2026-12-17)

**Stage:** fix-residue (may edit any file under the rules). Nothing committed or deployed; no npm packages; `package.json` untouched; models (`model.ts`, `model2.ts`) **not** edited (this stage read `src/`, so under rule 1 it must not).

## End state

- `npx tsc --noEmit`: clean.
- `npm test`: **1004 tests, 941 pass, 0 fail, 63 todo** (was 949 / 907 / 0 / 42; the 47 new todos are the failures this stage saved into `tests/money/found/` from the final run, rule 3).
- `node scripts/verify-i18n-consistency.js`: clean. **No new strings** (the card payment row on the D19 question reuses `home.card_title`).
- `functions` tests: 50 / 50.
- **The user's graph bug (D24) stays fixed:** in the final 2,600-scenario four-zone run, P7 `before` (an earlier day moving when a later day is dragged) failed **0** times; the 20 P7 graph files of `tests/money/found/` are now locked in `fixed.json`, so any return is a hard `npm test` failure.

## What was done, per item

### NEEDS FROM OTHER STAGES resolved
| From | Item | Done |
|---|---|---|
| fix-horizon 2 | Spent headline used one month with no pay | `spentLeft.headlineOf` uses `figures.available` (the D23 A) |
| fix-horizon 3 | Update balance preview showed L with no pay | `correction.leftToSpend`: with no repeating pay, A from `cashWithoutPay` (D23 window) when below the month figure; "until" the 1st of next month; a `ahead` row so the rows still add up |
| fix-horizon 1 / R1 | Today showed 0, never "short", with no pay and A < 0 | `spendableToday` returns `held` = {inHand, short, until} on both branches (no-pay: from `cashWithoutPay`, also when the month is over and A is deeper); `useBudgetMonth.tight`, TodayScreen, FirstNumber, widget, reminders (`budgetStatus`) and Savings read `held`. Label: README §4.2 "short X until P" (P-5 not built) |
| fix-horizon 5 | lock passing P7 files | `MONEY_FOUND_LOCK=update`: 64 + 17 files locked (D24 graph files included) |
| fix-card 1 | X: late earlier-month card purchase / refund moved B | `balanceMoment.notHeldSince`: card purchases (−) and refunds to the card (+) of an earlier month reaching the budget after the balance come on top of the pin (no bank effect, so no balance holds them); both X tests active |
| fix-card 2 | Y: card payment typed ahead for a balance's day read as inside | D19 point 1/4: card payments typed ahead join `isEnteredAhead` and `aheadTodayOf` (asked, row labelled "Credit card"); not answered Yes they are read as made at the next day's start, for the bank (`sameDayEntryReading`, `insideOf`) and for the card (`cardPaymentsAsAnswered` in `cardOwed`, and planCorrection's `owed` with the balance being given). Y active |
| fix-card 4 / fix-migrate 5 / rules-review | MR-28 | premise stated and set (legacy November, `setRolloverFrom(Dec 1)`), expected 3,000 unchanged (README §8.5 reviewer's correction), todo removed; logged |
| fix-migrate 6 | check-ins passed `carryInto` (a number) | `useCheckInSchedule` passes `carryOf(…)` (the split) |
| fix-migrate 8 | stale "legacy bridge ends on a payday" comment | updated |
| fix-migrate 1 | D22 with D20 (E72) | already active (fix-balance); confirmed passing |
| regressions 2 | Plan's tick vs the adapter's probe | `withBillTicked` now saves exactly what `useBillPayment` saves (`paidFor`, `paymentType`, `paidRest`) |
| contract todo | "regression (contract R2, D19/D22) … unanswered autopay" | passed already; activated |

Not done (listed under NEEDS below): fix-card 3 and 5 (rulings / optional wording), fix-migrate 4 and 7, harness 4 (performance), oracle 3 (flip `PENDING_FEATURES`), fix-horizon 4 partly (one payRest case remains, #644).

### App fixes from the failure analysis (each with an active regression test)
| Id | Root cause (README rule) | Fix | Example (seed 20261216) | Test |
|---|---|---|---|---|
| F1 | No repeating pay, A < 0: Today showed 0 (§4.2, P5) | `held` (above) | #335, #681 | regressionsDecisions "P3 todayLeft…", regressionsResidue "no repeating pay…" |
| F2 | How Today invented a "Spent" line (MR-20) | lines use the engine's DueBeforeP; no filler | #7 | regressionsDecisions "How Today…" |
| F3 | Ticking the rest of a partner's part payment dropped the part (D10/D11, §3 rulings) | Plan's tick of a `partlyPaid` row saves `paidRest: true` under its own record; the "already saved" check ignores the other part | #255 + 5 found files | regressionsDecisions "P3 tickL…" |
| F4 | Legacy months applied the first-day-of-use ruling (§10.3) | `summarizeMonth` and `monthResult.isHistory` skip it for legacy months | #41, #72, #128, #212 | regressionsResidue "legacy month (#72)…" |
| F5 | Late pay of last month typed in Quick add never matched (D10, D7) | `findBillMatches` offers last month's pay that has not come (not a direct deposit) | #171 | regressionsResidue "late pay of last month…" |
| F6 | Income entered ahead and confirmed later kept its old date (Appendix A.12) | Plan's "Received" dates it the day it arrived (keeps `enteredFor`, restored on untick), unless a balance of its day holds it (D19 point 5: `insideSameDayBalance`) | #222; #164 (P11) | regressionsResidue "income entered ahead…" |
| F7 | Unanswered autopay on a balance's day not owed after month end (D19 point 4, D8) | `dueFromEarlier` reads `sameDayReading`: `sameDayPaid === null` is still due | #105 | regressionsResidue "an autopay due on a balance's day…" |
| F8 | Linked payment typed ahead for a balance's day read as inside (D19 points 1, 4) | typed (not ticked) linked entries count as entered ahead | #133 | regressionsResidue "a bill payment typed ahead…" |
| F9 | Unanswered spending typed ahead for a balance's day read as inside (D19 point 4) | read as "not yet" (paid from the next day): L, A, most as README; B/Due split differs (see R-12) | #167 | (covered by F8 / Y) |
| F10 | Card payment typed ahead: B ≠ typed figure right after the balance (D22) | as fix-card 2 above | #32, #99 | regressionsResidue "a card payment typed ahead…" |
| F11 | Partial payment of last month's unpaid bill never offered (D10 "with partial evidence it asks") | the "name, other amount" list includes the month before | #833 | regressionsResidue "part of last month's unpaid bill…" |

### Harness (adapter `tests/money/toApp.ts`) emulation fixes
| Id | What the adapter did | Now | Examples |
|---|---|---|---|
| H1 | `tickConflictIs` deleted the only tick when the right one had saved nothing | edits the saved tick's amount; links a right typed entry to the occurrence | #223, #256, #161, #244, #248 |
| H2 | a second tick of an occurrence by the same person was dropped | typed as a payment of their own (§3 rulings: same person's ticks add up) | #32 |
| H3 | take-outs above the savings total were saved | refused, as MoveToSavingsScreen refuses them (D9) | #261 |
| H4 | the Plan probe and a confirmed income differed from the app's saves | mirror `useBillPayment` and `PlanScreen.confirmIncome` | #255, #222 |

## The 11 equivalent-entry (P6) failures
All investigated by the fix-card stage. 7 of 11 are fixed by D21 (credit by default). 4 remain behind the **D-older** ruling (order within a day once an extra was answered "older debt"); the D-older test stays todo. Final run: **P6 0 failures in 2,573 evaluated scenarios (79,504 checks; 27 skipped)**.

## Final run (rule 9 / task item 5)
`MONEY_SCENARIOS=2000 MONEY_TZ="America/New_York,Pacific/Auckland,Pacific/Honolulu,UTC" MONEY_SHRINK=all`, seed 20261216: 2,000 New York + 200 each Auckland, Honolulu, UTC = **2,600 scenarios**; wall 336 s + 82 s + 75 s + 74 s on 10 threads; 1,229 ms per scenario per core. Report: `/private/tmp/claude-501/s/765621734997/scratchpad/residue/final.json` (resumable run dir `…/final-run`).

| Property | Failing scenarios / evaluated (skipped) | Failed checks / checks | Over / under / neither |
|---|---|---|---|
| P1 model self-check | 0 / 2,600 | 0 / 320,229 | – |
| P2 app vs model | 681 / 2,600 | 19,592 / 782,782 | 11,753 / 7,837 / 2 |
| P3 app-only invariants | 369 / 2,600 | 953 / 314,188 | 37 / 916 / 0 |
| P4 sustainability | 0 / 1,698 (902) | 0 / 108,140 | – |
| P5 infeasible | 20 / 2,600 | 97 / 32,372 | 97 / 0 / 0 |
| P6 entry methods | 0 / 2,573 (27) | 0 / 79,504 | – |
| P7 graph | 39 / 2,600 | 48 / 145,596 (**before: 0**) | 47 / 1 / 0 |
| P8 Can I afford it? | 125 / 2,600 | 155 / 13,294 | 79 / 76 / 0 |
| P9 migration idempotency | 17 / 605 (1,995) | 31 / 5,527 | 18 / 13 / 0 |
| P10 D22 earlier entries | 300 / 1,819 (781) | 858 / 91,268 | 530 / 327 / 1 |
| P11 D19 answers | 1 / 879 (1,721) | 2 / 2,566 | 1 / 0 / 1 |

P3 by sub-check: cardPayL 910 / 7,514 (362 scenarios, all understate, max 7,003, median 703, p95 7,003); addThenDelete 40 / 66,212 (4 scenarios); balanceB 2 / 14,463; tickL 1 / 5,615; **todayLeft 0** (was 253 failed checks in the 780-scenario four-zone run at the start of this stage).
P5: noShortfall 54 / 16,186 (20 scenarios; max 493,201, median 107,249, p95 456,583); todayPositive 43 / 16,186 (max 213,295, median 9,249, p95 126,372). (Before this stage, 330-scenario run: 22 failing scenarios; 4-zone 780: 237 checks.)
P7: dayD 39 / 5,067 (max 735,780, median 1, p95 132,035); after 9 / 44,796 (max 192,816, median 71,673, p95 192,816); before 0.
P10: delta|d22Add 846 checks / 296 scenarios (max 4,982,581, median 20,552, p95 729,840); delta|d22Delete 10 (max 4,444).

P2 by cause tag (the tag `causeOf` gives a failing scenario; one scenario can carry several; scenario count is the largest per field): exact histograms in the report.

| Cause tag | Failed checks | Scenarios | Over | Under | Max / median / p95 (minor units) |
|---|---|---|---|---|---|
| partnerDuplicateTick | 2,646 | 54 | 1,749 | 896 | 1,642,232 / 29,920 / 343,726 |
| d22Delete | 2,612 | 99 | 1,471 | 1,141 | 3,604,095 / 11,723 / 323,093 |
| cardCreditD21 | 2,434 | 65 | 1,445 | 989 | 713,968 / 10,491 / 294,305 |
| d19Setup | 1,662 | 45 | 1,094 | 568 | 3,363,578 / 5,793 / 357,825 |
| horizonD23 | 1,468 | 224 | 912 | 555 | 1,331,521 / 11,723 / 370,518 |
| d19WrongAnswer | 1,128 | 21 | 819 | 309 | 778,243 / 9,262 / 226,910 |
| d19Yes | 1,090 | 30 | 646 | 444 | 939,154 / 9,056 / 301,379 |
| applePayReimport | 991 | 27 | 429 | 562 | 437,611 / 6,940 / 266,726 |
| migratedMidMonth | 809 | 24 | 479 | 330 | 619,656 / 20,791 / 619,656 |
| incomeAhead | 762 | 17 | 544 | 218 | 2,197,002 / 740 / 283,449 |
| d19Unanswered | 730 | 26 | 461 | 269 | 1,783,399 / 77,289 / 643,448 |
| legacy | 698 | 30 | 528 | 170 | 3,410,121 / 42,000 / 1,195,800 |
| d19No | 648 | 42 | 256 | 392 | 904,744 / 7,428 / 216,079 |
| cardRefundD21 | 585 | 19 | 247 | 338 | 957,169 / 37,000 / 356,859 |
| d7 | 526 | 25 | 187 | 339 | 475,442 / 4,471 / 227,777 |
| unlinkedPayment | 203 | 3 | 145 | 58 | 496,281 / 37,000 / 189,149 |
| payRest | 154 | 5 | 123 | 31 | 100,815 / 653 / 9,779 |
| takeout | 130 | 6 | 17 | 113 | 359,464 / 16,013 / 359,464 |
| v1PhoneBalance | 108 | 8 | 71 | 37 | 1,092,123 / 6,688 / 1,092,123 |
| balanceDayAutoItem, setSavings, editTemplate, delete, cardSet, laterDated, laterMoneyAsPayday, unclassified, payDueTodayOrLate, afford, unpaidOldBill, afterMonthEnd | 53, 53, 40, 16, 9, 9, 8, 8, 5, 5, 1, 1 | ≤ 6 each | 86 | 70 | ≤ 129,572 |

Cause tags are coverage features, not root causes. The root causes behind them, from the shrunk example of every P2 category (66 examples diagnosed one by one against the model):

| Root cause | Status | Smallest example | Direction | Severity |
|---|---|---|---|---|
| **D: the hidden real minute** (an entry made after a balance or a set the same day, or a tick made after midnight for money that moved the day before; the app knows only the day) | PROPOSED P-1, stays | #76 (2 events: a pay tick made at 14:47 for money at 08:16, balance 08:52); #120, #101, #206, #175, #881 | both | medium (P10 d22Add is mostly this) |
| **F: month of a late tick** (app: the month it is entered; model: the due month) | PROPOSED P-2, stays | #100 (2 events), #291, #51, #113, #280, #50, #797, #2573 | R/S/Rcv split; L, A, B usually equal | low |
| **G: typed duplicate of a settled occurrence** (Quick add of a pay a partner already ticked counts as one-off income) | PROPOSED P-3 / P-7, stays | P5 found #2026 (overstates: A 28,462 shown while the model is short 283,731) | **over** | **high** (hides a shortfall) |
| MR-18 / D11 offline ticks by two partners with different amounts (one record per occurrence: the later write wins; README asks, cautious amount until then) | open (needs the D11 question or per-person records) | #156 | either | medium |
| Pre-migration moments (P2/P9 read version-2 code on data the released app wrote, before M3 anchors it) | harness (fix-migrate NEEDS 4) | #70 (3 events), #282; P9 history 17 scenarios | either | not an app defect |
| Card payment before card tracking (A.4.10) | needs the user's ruling | P3 cardPayL 910 checks, max 7,003 | under | low |
| D-older | needs the user's ruling | regressionsCard D-older | either | low |
| Card payment typed ahead for a balance's day: the model makes B ≠ typed figure at K | model / rules reading (Appendix A) | #32 (model B 475,095 vs typed 500,000 one minute after the balance) | – | model-side |
| Legacy month part-paid bill: the model carries the rest as Due though §10.3 says a legacy bill "never comes back as Due" | suspected model error | #96 (1 event) | under (app) | model-side |
| Unanswered spending typed ahead: README keeps B and holds it in Due; the app takes it from B the next day (L, A equal) | approximation (F9) | #167 | B under, Due under | low |
| Rest of last month's weekly bill paid this month: B/Due split | not root-caused | P8 found #644 | over 3,253 | low |
| cash(t) path for a part payment typed ahead and linked (day 0 holds the rest only; A equal in the example) | pre-existing, not root-caused (8.6% of scenarios; 6% in the 330 run before this stage) | #180 Auckland | over | low |
| payRest after a D19 "Yes" (#230); partner + Apple Pay tick with a refund (#63); income entered ahead never confirmed and S (#236) | not root-caused | as given | mixed | low–medium |

**Overstate vs understate (every failed check of the final run):** P2 11,753 over / 7,837 under; P3 37 / 916; P5 97 / 0; P7 47 / 1; P8 79 / 76; P9 18 / 13; P10 530 / 327; P11 1 / 0.

## Older tests changed (logged in test-changes.md)
MR-28 premise (regressions4); four preview expectations under D23 with no repeating pay (corrections ×2, regressions, rollover); activations (moneyContract, regressionsCard X/Y, regressionsDecisions ×3); fixed.json lock additions.

## Tests added / activated
- New: `tests/regressionsResidue.test.mts`, 8 tests, all active (each case failed on the code at the start of this stage: seen in the diagnostic runs, values in the table above).
- Activated: moneyContract unanswered autopay; regressions4 MR-28; regressionsCard X ×2, Y; regressionsDecisions How Today, P3 tickL, P3 todayLeft.
- Found files: 81 newly locked; 47 new failures saved from the final run (todo until fixed).

## NEEDS FROM OTHER STAGES
1. **Rules / the user:** P-1 (class D), P-2 (class F), P-3/P-7 (class G: #2026 hides a 2,837.31 shortfall), P-5 label (no-pay "short X until P" is now shown everywhere; P-5 (a) would drop "until"), A.4.10, D-older, the D21 wording (fix-card 5), and an Appendix A reading for a card payment typed ahead for a balance's day (this stage reads it as spending entered ahead: asked, not inside until Yes).
2. **Oracle stages (model.ts / model2.ts; this stage may not edit them):** #32 (B ≠ typed figure right after a balance when a card payment is typed ahead for that day) and #96 (legacy part-paid bill carried as Due, against §10.3).
3. **Harness:** P9 `history` and P2 at moments before `migratedAt` should compare with the released app (fix-migrate NEEDS 4); P3 add-then-delete should skip variants whose take-out the screen refuses (H3 makes them path-dependent: 4 scenarios); P11's expectation after the balance is deleted (#1262: the model fails it too); P7 R2/R3 (fix-horizon NEEDS 5); performance (harness NEEDS 4).
4. **App, D11:** offline ticks of one occurrence by two partners keep one record (last write wins); the README's question (and cautious amount until answered) needs per-person records plus a question screen.
5. **Contract:** flip `PENDING_FEATURES` once `toApp.ts` maps `edit` and monthly `interval` (oracle NEEDS 3).
6. **Validation:** the 110,000 same-seed rerun and the fresh 100,000 were not run by this stage (its task was the 2,000 × 4-zone run).

## Risks
- With no repeating pay, Today, Spent, the Update balance preview, the widget and reminders now all show the strict D23 shortfall ("short X until the 1st"), often large (13 months of bills). This is the README's rule while P-5 is open; users with irregular income will see it at once.
- `useBillPayment`: the rest of a part-paid bill is saved as its own record (no shared key); two phones paying the rest offline would both save.
- `PlanScreen.confirmIncome` now moves a late confirmation to the day it arrived (possibly a later month) and stores `enteredFor` (passes the `$other` database rule).
- `findBillMatches` now offers last month's pay and last month's bills for part payments; both only ask unless a single full fit exists.
- The D19 question can now list a card payment typed ahead for today (label "Credit card").

## Translations
None: no new strings.
