# Fix log, round 2: stage triage-2 (2026-12-17)

Task: run the 5,000-scenario four-zone property check, the 3,000-scenario oracle comparison and the strict found/ replay; for every failure category decide app bug (fix + permanent regression), oracle disagreement (fix only the oracle that contradicts the README, logged in model-changes.md) or README gap (needs the user, with a cautious proposal).

Order of work (rule 1): the oracle comparison ran first, before any file under `src/` was read in this stage. It found **0 disagreements**, so no model file was edited in this stage (model-changes.md has no new row). After `src/` was read, no model file was touched.

Runs were made on frozen copies of the code (`scratchpad/t2/wt0` = the code at the start of the stage, `wt1` = the code at the end), so code edited during a run never mixed into it (triage-1's later zones had seen mid-run fixes).

## 1. Runs and their denominators

### 1.1 Oracles (tests/moneyOracles.test.mts, MONEY_ORACLE_SCENARIOS=3000, seed 20261216)

| When | Scenarios | Check moments | Field disagreements |
|---|---|---|---|
| start of stage (`wt0`) | 3,000 | 41,386 | **0** |
| end of stage | 3,000 | 41,386 | **0** (models unchanged) |

### 1.2 Found replay (tests/moneyFound.test.mts, MONEY_STRICT=1)

| When | Files replayed | Pass | Fail | Locked in fixed.json |
|---|---|---|---|---|
| start of stage | 312 | 278 | 34 | 276 |
| after R2 / R5 | 310 + 0 | 280 | 32 | 279 (3 added: P5 noShortfall d19Setup, P5 todayPositive d19Setup, P8 verdict@most d19Unanswered) |
| end of stage (10 new files, see §4) | 320 | 284 | 36 | 284 (5 new t2 files added) |
| end of stage, after the final run (7 more files for README-gap root causes that had none, §3) | 327 | 284 | 43 | 284 |

(312 at the start counts the 310 saved failures plus the two lock checks the test file reports; the "saved failures replayed" line of the test is the 310 / 320.)

The 43 still failing at the end: the 31 of triage-1's 34 not fixed here (attributed in fixlog-R2-triage-1 §1.2 and §3, unchanged), the 5 open files saved during the fixes (R1, the M3 (b) reading, P-3 pay duplicate, R9 D19 Yes + later amount, D19 Yes + skip) and the 7 saved after the final run (G-legacyUnpaid, G-D19NoThenD7, same-day share order, G-aheadTick ×2, G-restAhead, G-payTickAhead).

### 1.3 Property runs

Seed 20261216, `MONEY_SCENARIOS=5000 MONEY_TZ="America/New_York,Pacific/Auckland,Pacific/Honolulu,UTC" MONEY_SHRINK=all`, checkpointed (`MONEY_RUN_DIR`): New York #0–4999 and the same #0–499 in Auckland, Honolulu and UTC = **6,500 scenario runs**, 10 threads.

- **Start run** (code `wt0`): report `/private/tmp/claude-501/s/765621734997/scratchpad/t2/r5k.json`, run dir `…/t2/run5k`, tables `…/t2/stats-start.md`, root-cause attribution `…/t2/cls-start-*.json`.
- **Final run** (code `wt1` = `src/` and `tests/money/*.ts` now; the found files added after it do not change any code): report `/private/tmp/claude-501/s/765621734997/scratchpad/t2/r5k-final.json`, run dir `…/t2/run5k-final`, output `…/t2/p5k-final.txt`, tables `…/t2/stats-final.md`, attribution `…/t2/cls-final-*.json`. The run was interrupted once in Honolulu and resumed from its checkpoints (same code fingerprint; 60 chunks and 609 shrinks reused, Honolulu and UTC computed after the resume: 140 s + 139 s wall). 1,449 ms per scenario per core.

Denominators. "Checks made" counts every sub-check evaluated; a scenario fails a property when one check fails. Over / under: "over" = the app shows more money to spend (or less owed) than the reference.

| Property | Start: scenarios pass / fail / skip | Start: failed checks (over / under / neither) | **Final: scenarios pass / fail / skip** | Checks made | **Final: failed checks** | Final over / under / neither |
|---|---|---|---|---|---|---|
| P1 | 6500 / 0 / 0 | 0 | **6500 / 0 / 0** | 813,519 | **0** | 0 / 0 / 0 |
| P2 | 4896 / 1604 / 0 | 41,503 (22,867 / 18,632 / 4) | **4951 / 1549 / 0** | 1,988,602 | **39,537** | 22,137 / 17,396 / 4 |
| P3 | 5626 / 874 / 0 | 2,193 (0 / 2,193 / 0) | **5626 / 874 / 0** | 792,521 | **2,193** | 0 / 2,193 / 0 |
| P4 | 4195 / 0 / 2305 | 0 | **4195 / 0 / 2305** | 269,273 | **0** | 0 / 0 / 0 |
| P5 | 6471 / 29 / 0 | 116 (116 / 0 / 0) | **6474 / 26 / 0** | 83,916 | **88** | 88 / 0 / 0 |
| P6 | 6406 / 0 / 94 | 0 | **6406 / 0 / 94** | 198,384 | **0** | 0 / 0 / 0 |
| P7 | 6403 / 97 / 0 | 99 (98 / 1 / 0) | **6402 / 98 / 0** | 362,137 | **100** | 99 / 1 / 0 |
| P8 | 6205 / 295 / 0 | 345 (183 / 162 / 0) | **6220 / 280 / 0** | 32,991 | **327** | 174 / 153 / 0 |
| P9 | 1238 / 174 / 5088 | 308 (146 / 162 / 0) | **1239 / 173 / 5088** | 13,037 | **307** | 147 / 160 / 0 |
| P10 | 3868 / 661 / 1971 | 1,753 (1,116 / 637 / 0) | **3996 / 533 / 1971** | 227,052 | **1,165** | 769 / 396 / 0 |
| P11 | 2234 / 0 / 4266 | 0 | **2234 / 0 / 4266** | 6,516 | **0** | 0 / 0 / 0 |

Every change from start to final is the four fixes of §2: P2 −55 failing scenarios and −1,966 failed checks (over −730, under −1,236), P5 −3, P8 −15, P9 −1, P10 −128 scenarios (−588 checks). Nothing got worse except P7 +1 scenario, checked one by one below.

**The graph (D24, the user's report).** P7 `before` (a day before the dragged day, today included, must not move): **62,507 checks, 0 failed**. `dragToday`: 177,860 checks, 0 failed. `after`: 109,001 checks, 3 failed (unchanged from the start, 3 scenarios). `dayD`: 12,769 checks, 97 failed in 95 scenarios (start: 96 in 94). The one new `dayD` scenario was found by running P7 alone over New York #0–4999 with the start code and the end code (`…/t2/p7-wt0.txt`, `…/t2/p7-wt1.txt`, 79 vs 80 failing scenarios, every other line equal): **#2455**. With the start code the app showed A = 519.16 where both models show 0 (R2 over); now the app shows exactly the models' figures (A = 0, Short = 0), and a drag on that day shows "nothing left" (0) where the property wants a figure below zero. That is README gap G7 (below), not a regression: the fix removed an over-statement and exposed the G7 reading.

**Overstate vs understate (final run, every failed check):** P2 22,137 over / 17,396 under / 4 neither; P3 0 / 2,193; P5 88 / 0; P7 99 / 1; P8 174 / 153; P9 147 / 160; P10 769 / 396. Total **23,414 over / 21,299 under / 4 neither of 43,717 failed checks** (of 4,763,935 checks made).

Max / median / p95 of |app − reference| in minor units per sub-check and per category are in `…/t2/stats-final.md` and the run output (`p5k-final.txt`, "per sub-check" blocks). The largest P2 sub-checks: cash 5,655 failed of 90,391 (max 4,336,504, median 12,448, p95 329,063); A 5,492 of 90,391 (max 4,336,504, median 13,887, p95 329,063); L 5,410 of 90,391 (max 4,336,504, median 16,418, p95 388,000).

## 2. What changed (app fixes, each with an active regression test in tests/regressionsTriage2.test.mts, seen failing on the start code first)

| # | Root cause | Fix (file: function) | README | Direction before the fix | Smallest example |
|---|---|---|---|---|---|
| R2 | A late tick (pay, or a bill answered "already in"), made after a balance that was given after its due day and that holds it, counted in the month it was ticked. D7 dates its money on the due day, so it belongs to the due day's month (its result, kept saving and R) | `balanceMoment.ts`: new `lateTicksOnDueDays` (an entry linked to an occurrence of an earlier month, inside a balance given on or after its due day and before the entry, is read on noon of its due day, `localDate` too); `monthSummary.ts`: `summarizeMonth` reads entries through it | D7 ("uses the occurrence's due day as the money-moved date"), §8.5 class F, P-2 (agrees for ticks inside a balance) | **over**: last month's saving shown as this month's money (L over by the kept part; in the regression test 458.47) | #1823 (2 events) |
| R5 | A paycheck of last month ticked late this month: its pay period (its day → the day before the next scheduled payday) starts last month, but its saving share was capped with this month's bills only, so last month's bills of that period were not seen | `monthSummary.ts`: `laterMonthsOf` also carries last month's repeating bills and paydays (`earlierBills`, `earlierPay`, `earlierMonth` on the returned list); `cashInHand` adds them to the pay-period lookup only (last month's carried Due rows are then left out once) | §3 SaveNow ("its day → the day before the next scheduled repeating payday, across month end") | under in the example (A 7.95 lower), see note | #4436 (1 event) |
| R4 | D10 asked about at most three fitting occurrences, oldest first: when a bill had four or more open occurrences that fit (twice-a-month or every-two-weeks bills left unpaid), the one the payment was for could never be linked, stayed Due and the payment counted too | `recurring.ts`: `billLinkOf` default `limit` 3 → all candidates (still one question at a time, "No" goes on, dismissing stops) | D10 ("when more than one fits … it asks") | under (Due counted twice) | #2473 (1 event, typed receipt), #1947 (1 event, Apple Pay) |
| R8 | An Apple Pay purchase made on a balance's own day **after** the balance (its `purchasedAt` is known), reaching the budget a later day, was treated as having no time: asked "already in the balance?", and a Yes kept it inside the balance | `balanceMoment.ts`: `isAfterBalance` (new `boughtAfter`: a purchase bought after the balance on its own day is plainly after it, not ambiguous, not asked) | D7 ("Delayed Apple Pay imports … carry their own purchase time"), D22 (inside only when its money moment is at or before τ_K) | **over** (B, L, A by the purchase; 211.96 in #4956) | #4956 (2 events) |

Note on R5's direction: in #4436 the uncapped share held 141.37 instead of 133.42, so A was 7.95 **lower** than the README (under, cautious). With a bill of the period larger than the pay the cap is 0 and the uncapped share held money that the bill needs; either way A, SaveHeld and cash(t) were wrong.

No new strings, screens, packages or stored fields. No stored data is changed (every fix is in how stored entries are read).

## 3. Root causes of every remaining mismatch

**How each mismatch was attributed.** Every shrunk example of the final run (394 category examples in New York, 201 in each other zone) was replayed with the end code and then with counterfactual variants of its own events (script `/private/tmp/claude-501/s/765621734997/scratchpad/t2/classify.mts`, triage-1's method; results `…/t2/cls-final-*.json`). A variant that makes the failure disappear names the root cause (same buckets as triage-1 §3). None of the 997 examples passes on the end code ("fixedNow" 0), so no failure in the final run is stale. The rest ("unresolved by variants") were traced by hand from their smallest examples (not exhaustively).

| Root cause | Kind | NY category examples / distinct scenarios (all zones: examples / zone-scenarios) | \|app − ref\| of the shrunk example's failing check, all zones: max / median / p95 (minor units) | Direction | Severity | Smallest example |
|---|---|---|---|---|---|---|
| Pre-migration check moments (P2/P5/P8 compare version-2 code on unmigrated data) | harness | 79 / 36 (181 / 72) | 1,081,428 / 16,728 / 453,988 | both | none for customers (never shown) | #3078 P2 A (1 event) |
| **D** hidden minute / same-day order (P-1) | README gap | 62 / 30 (143 / 72) | 788,203 / 4,074 / 129,572 | both | medium; high where pay ticked after a same-day balance counts on top (#1943) | #4684 P2 R (1 event) |
| **F** month or day of a late / early tick, card payment dated the day typed (P-2: the outside-the-balance and no-balance cases) | README gap | 46 / 19 (88 / 34) | 1,587,321 / 4,059 / 244,991 | both | medium | #2684 P2 runOut (1 event); #1823 P2 Rcv (3 events: pay ticked late, answered "not in" the balance between) |
| D11 two people's ticks of one occurrence, different amounts (the question is not built) | **app bug R3** (open) | 26 / 12 (62 / 21) | 25,965 / 784 / 10,000 | mostly under (both payments count) | low | #4759 P2 A (2 events) |
| A3 unanswered spending entered ahead for a balance's day | **app bug R1** (open) | 21 / 11 (84 / 29) | 9,355 / 3,189 / 5,793 | cash(t) on the balance's day over; DueBeforeP → Ahead when the next day is payday; across a month end, the month it counts in | low | #1059 P2 cash (2 events), found `P2_cash_unansweredAheadSpend-t2R1.json` |
| v1 balance emulation (a legacy budget's version-1 balance and what the released app stored), incl. R6 | README gap (was "app bug R6"; reclassified, see below) | 15 / 14 (30 / 26) | 47,700 / 6,151 / 29,449 | both (A equal in the traced example) | low | #1529 P2 S (1 event), found `P2_S_legacyUnpaidBeforeV1Balance-t2.json` |
| Unresolved by variants, traced by hand below | mixed | 145 / 73 (409 / 178) | 1,783,399 / 8,677 / 360,624 | both | – | #1908 P3 cardPayL (0 events) |

Signed counts (app − reference of the example's check, NY): pre-migration 22 + / 36 −; D 20 + / 29 −; F 17 + / 17 −; D11 14 + / 3 −; A3 2 + / 15 −; v1 emulation 3 + / 8 −; unresolved 60 + / 42 − (the sign is "over" for A, L, B, most, cash and "under" for Due, DueBeforeP, Short).

Traced by hand (smallest example of each distinct reading):

| Root cause | Kind | Smallest example | Hand reading |
|---|---|---|---|
| A.4.10 card payment before card tracking (P3 cardPayL: 874 scenarios, 2,193 checks, all under, max 7,003, median 703, p95 7,003) | README gap | #1908 (0 events, Auckland) | unchanged from triage-1 |
| **R6 reclassified.** A legacy bill left unpaid (Electric 124.48 due Jan 30) before a version-1 balance of the same month (3,067.03, Jan 31), migration Feb 1 | **README gap** (new G-legacyUnpaid) | #1529 (1 event) | The released app (commit 53c6481, `monthSummary.balanceByEntries`) did not take an unpaid bill out of the bank, so it stored the balance's difference as 3,067.03 − 0; at month end its carry (`savings.carryInto`: income − all expenses) counted the bill, so the released app's January result was **2,942.55**. The app keeps exactly that (B = S = 2,942.55 on Feb 1; §10.5 "every legacy month's value unchanged", decision 2). The models follow §10.3 "for B as well" and §10.2's framework sentence (stored difference = X − B⁻ with the bill inside): **3,067.03**. L (−124.48) and A (−1,618.24) are equal; only B and S (protected, LB = 0) differ by the bill. The README contradicts itself for this case; neither side is changed. |
| R2 F-outside: pay ticked late, answered "not in" the balance between its due day and the tick | README gap (P-2) | #1823 (3 events) | models count it in its due day's month but move B after the balance; the app counts it in the month ticked. R2 (fixed) covers only ticks the balance holds |
| **New: a bill answered No at setup (D19), ticked by the partner after a later balance and answered "already in" that later balance (D7)** | **README gap** (new G-D19NoThenD7) | #4956 (3 events), found `P2_most_d19NoThenLaterBalance-t2.json` | models: D19 point 2 "when ticked later, B − a at the tick's moment" (after the later balance): B ¥806,453; the app follows the later balance's D7 answer (the payment is inside the newest typed balance): B ¥825,532. B, L, A and most are **over** by the bill (¥19,079) if the models' reading is the right one; the app's reading follows decision 1 ("never count the same transaction twice") and decision 4 (the newest balance is authoritative) |
| **New: two pays on one day, one received and one still expected: their order for the cumulative rounding of saving shares** | README gap (§3 rulings order pays "first on the same day" but not among themselves) | #1895 (2 events, KRW), found `P2_SaveHeld_sameDayShareOrder-t2.json` | SaveHeld 83,352 (app) vs 83,353 (models): **1 minor unit**, A over by 1. Cumulative rounding makes the shares add to SaveM exactly at month end, so it never accumulates across days or months |
| G-aheadTick: a bill payment typed ahead for a balance's day and linked to its bill | README gap (D19 point 1 says both "settled before K" and "entered ahead, asked") | #934 (2 events), #1779 (2 events); found `P2_B_aheadTickLinked-t2.json`, `P2_R_aheadTickLinked-t2.json` | the app asks (unanswered: "not yet", out of B the next day; B 226.17 lower, cautious); the models read it as settled before the balance (inside) |
| G-restAhead: a payment of an overdue bill's rest typed for a later day | README gap (minor) | #797 (1 event), #2473 (2 events); found `P2_cash_restPaidAhead-t2.json` | the app keeps the paid-ahead part due on the payment's day (cash path; DueBeforeP vs Ahead); the models keep the whole rest due now. L equal; A over by 22.43 in #2473 when the payment's day is after the next payday |
| G-payTickAhead: pay ticked before its day | README gap (D1 vs a tick) | #3672 (2 events), found `P2_Exp_payTickAhead-t2.json` | app keeps it expected until its day (cautious); models count it received |
| M3 (b) for an entry made ahead for a version-1 balance's day | README gap | #1132 (2 events), found `P2_DueBeforeP_v1AheadEntry-t2.json` (saved earlier this stage) | the app's M3 records "in" (the released app's `balanceByEntries` counted an entry dated today as paid); README (b) says false for anything not automatic ("counted when ticked", which is about occurrences, not entries) |
| D19 point 5, a later tick of pay answered Yes, for another amount | **app gap R9** (open) | #4168 (2 events), found `P8_verdict@most+1_d19YesTickAmount-t2.json` | Plan shows the occurrence ticked (the balance's answer), so the circle cannot take another amount; the adapter enters nothing. README: the tick's amount replaces the scheduled one (JPY: Rcv ¥185,341 in the models vs ¥166,246 in the app; the share held is ¥1,741 smaller, A over by ¥1,741) |
| D19 Yes, then the occurrence skipped | README gap | #4495 (2 events), found `P8_verdict@most_d19YesThenSkip-t2.json` | as saved earlier this stage |
| P-3 / P-7 the same person ticks a pay occurrence twice | README gap (§8.5 class G) | #3803 (2 events), found `P8_verdict@most+1_samePersonPayTwice-t2.json` | the second is typed and counts as income (over) |
| G7 a dragged day whose overspend is covered by this month's saving held (A exactly 0) | README gap | #2665 (P7 dayD, 5 events), #2455 | 0 shown where the property wants below zero; 96 of the 97 failed dayD checks |
| Legacy netting with income typed late for a legacy month; card payment with an amount-varies bill | not root-caused (v1 emulation bucket) | #4690 (2 events), #2539 (2 events) | unchanged from triage-1 |

**App-bug categories still failing at the end: 3** — R1 (A3, unanswered ahead spending held as "not yet" instead of Due), R3 (the D11 question is not built), R9 (D19 point 5: Plan cannot take a different amount for pay answered Yes). Fixed this stage: R2, R4, R5 (triage-1's) and R8 (found here). R6 was reclassified as a README gap on the released app's own code (above). R1 was not fixed: D19 point 4 needs unanswered entered-ahead spending kept out of B and in Due for as long as it is unanswered, including after its month ends (D8), which no row of the app can be today (an entry is either spent on its date or dated later); it touches `summarizeMonth`, `balanceByEntries`, `billsStillDue`, `cashInHand`, `dueFromEarlier`, the month result and export, too wide for the time left with a verification run after it. Proposed fix: a read-time flag (`heldDue`) set by `sameDayEntryReading` for an unanswered entry, treated like `aheadDue` (no bank effect, in Due and DueBeforeP from its own day, carried by D8). R3 needs a screen question and strings (one question per screen: "Two amounts were ticked for Rent. Which is right?"). R9 needs Plan to let a ticked pay take another amount (or the adapter to map it to an edit of the answer's tick, which the app allows in Spent; `edit` events are behind `MONEY_GEN_PENDING`).

**P9 `history`** (173 scenarios, 307 checks): the app right after the migration against the model at that moment (§10.5): P2's differences at the migration moment, with P2's root causes (the v1-emulation reading above among them).

**Oracle disagreements:** none (0 of 41,386 check moments at 3,000 scenarios, at the start and at the end of the stage).

## 4. Tests added / activated

- `tests/regressionsTriage2.test.mts` (new): 5 tests, all active, each seen failing on the start code (`wt0`) and passing now: R2, R5, R4 (typed receipt), R4 (Apple Pay), R8.
- `tests/money/found/` new files, failing on the start code and locked in fixed.json now: `P2_Rcv_lateTickInside-t2R2.json`, `P2_A_lateTickLastMonth-t2R5.json`, `P2_Due_d10ManyOpen-t2R4.json`, `P2_DueBeforeP_applePayManyOpen-t2R4.json`, `P2_most_applePayBoughtAfter-t2R8.json`.
- New found files for root causes still open (replayed as todo; `MONEY_STRICT=1` fails them): `P2_cash_unansweredAheadSpend-t2R1.json` (R1), `P2_DueBeforeP_v1AheadEntry-t2.json` (M3 (b)), `P8_verdict@most+1_samePersonPayTwice-t2.json` (P-3), `P8_verdict@most+1_d19YesTickAmount-t2.json` (R9), `P8_verdict@most_d19YesThenSkip-t2.json`.
- After the final run, one found file for each root cause that had none (smallest shrunk example of the final run; each fails now, replayed as todo): `P2_S_legacyUnpaidBeforeV1Balance-t2.json` (#1529), `P2_most_d19NoThenLaterBalance-t2.json` (#4956), `P2_SaveHeld_sameDayShareOrder-t2.json` (#1895), `P2_B_aheadTickLinked-t2.json` (#934), `P2_R_aheadTickLinked-t2.json` (#1779), `P2_cash_restPaidAhead-t2.json` (#797), `P2_Exp_payTickAhead-t2.json` (#3672).
- fixed.json: 276 → 284 (3 earlier saved failures now pass: P5 noShortfall d19Setup, P5 todayPositive d19Setup, P8 verdict@most d19Unanswered; and the 5 t2 files).
- No old test's expectation changed (test-changes.md has no new row). No model changed (model-changes.md has no new row).

## 5. NEEDS FROM OTHER STAGES / the user

1. **The user (README gaps; PROPOSED cautious rules, none built):**
   - **G-legacyUnpaid (R6, #1529)**: a legacy bill left unpaid before a version-1 balance of the same month. §10.3 ("for B as well") and §10.2's framework sentence give the models' 3,067.03; §10.5 and decision 2 ("never silently change historical records") give the released app's 2,942.55, which the app keeps. PROPOSED: keep the released app's figures (decision 2; A and L are equal either way), and reword §10.2's framework sentence to "the stored difference is what the released app stored (`balanceByEntries`: unpaid bills not taken)". If approved, both models change that one reading (logged in model-changes.md then).
   - **G-D19NoThenD7 (#4956)**: an item answered No at one balance, ticked after a later balance and answered "already in" that later balance. PROPOSED: the newest balance's answer decides (decision 4: the most recent reconciled balance is authoritative; decision 1: never count it twice), which is the app's reading; the models would follow D7 for the later balance. The cautious alternative (models today) can show ¥19,079 less than the bank.
   - **Same-day share order (#1895)**: the order of two pays on the same day for cumulative rounding. PROPOSED: received before expected, then by amount, then by name; 1 minor unit at most, never accumulating.
   - **G-aheadTick (#934, #1779), G-restAhead (#797, #2473), G-payTickAhead (#3672), M3 (b) for entries (#1132), D19 Yes then skip (#4495), P-3 (#3803), G7 (#2665, #2455), A.4.10 (#1908), P-1 (class D), P-2 (class F incl. #1823)**: as in triage-1 §4 and the table above. PROPOSED readings are the app's current ones where it is the cautious side (G-aheadTick, G-payTickAhead, G7, M3 (b) for entries = the released app's reading); G-restAhead: the models' reading (whole rest due now) is the cautious one and the app should follow it if approved (A over by up to the payment).
2. **App stage:** R1 (A3; proposed `heldDue` reading, see §3), R3 (D11 question: needs one new question screen and strings in all 10 locales), R9 (Plan: a pay answered Yes on a balance can take its real amount; D19 point 5).
3. **Harness:** (a) pre-migration check moments (79 NY examples) should read the app with M1–M4 applied at that moment or be left out of P2/P5/P8; (b) the adapter could map a `tickPay` of an occurrence answered Yes, with another amount, to an edit of the answer's tick if the app keeps that path (R9); (c) `classify.mts` could become part of run.ts.
4. **Validation stage:** the 110,000 same-seed rerun and the fresh 100,000 were not run by this stage (its task was 5,000 × 4 zones).

## 6. Risks

- `lateTicksOnDueDays` (R2) caches its result per entries array (WeakMap, checked by length). An array changed in place with the same length would read a stale result; every caller passes a new array (React state, `summarizeMonth` lists), so none does today.
- R2 moves a late tick the balance holds into its due day's month: last month's result, its saving kept and R change for budgets that ticked pay late after a balance (the README's month). B is unchanged (the entry is inside the balance either way).
- `billLinkOf` asks about every fitting occurrence (was at most 3): a bill with many open occurrences can ask more "Is this Rent for …?" questions, one at a time; "No" goes on, dismissing stops.
- R5 summarizes last month's repeating bills and paydays once more for the pay-period lookup of a paycheck ticked late (small extra work on Today and Spent).
- R8 trusts `purchasedAt` from the Apple Pay function: a wrong purchase time from the server would place a same-day purchase after a balance when it was before it.
- R6 left as is: after the update, a legacy budget whose version-1 balance came after an unpaid bill of the same month shows B lower than the typed balance by that bill (the released app's own figure); A is unaffected.

## 7. Checks at the end

- `./node_modules/.bin/tsc --noEmit`: clean.
- `npm test`: **1,037 tests, 986 pass, 0 fail, 51 todo** (start of stage, triage-1's end: 1,015 / 973 / 0 / 42). The 22 new tests are the 5 regressions of tests/regressionsTriage2 (active) and 17 found files; pass +13 = 5 regressions + 8 found files now locked (3 earlier ones fixed here + 5 t2 files); todo +9 = 12 new open found files − 3 that pass now.
- `tests/moneyOracles.test.mts` at 3,000 scenarios: 41,386 check moments, 0 disagreements.
- `tests/moneyFound.test.mts`: 327 saved failures replayed, 284 pass (all locked in fixed.json), 43 fail (todo; `MONEY_STRICT=1` fails them, as intended); attributed in §1.2 and §3.
- `node scripts/verify-i18n-consistency.js`: clean (10 languages). No strings added, so no unreviewed translations.
- Not touched: package.json, package-lock.json, functions/, the reference models, properties.ts, toApp.ts. Nothing committed or deployed; this run of the stage ran no `git add`. Files from earlier in the stage (tests/regressionsTriage2.test.mts, the first 10 t2 found files) already showed as staged in git when this run picked the stage up; the 7 found files added after the final run are untracked.

## 8. Files changed

- `src/services/balanceMoment.ts`: `lateTicksOnDueDays` (new, R2), `isAfterBalance` with `boughtAfter` (R8)
- `src/services/monthSummary.ts`: `summarizeMonth` reads entries through `lateTicksOnDueDays` (R2); `laterMonthsOf` carries last month's bills and paydays, `cashInHand` uses them for a pay period that starts last month (R5)
- `src/services/recurring.ts`: `billLinkOf` default `limit` = all fitting occurrences (R4)
- `tests/regressionsTriage2.test.mts` (new, 5 active tests)
- `tests/money/found/`: 17 new files (5 locked, 12 open); `fixed.json` 276 → 284
- `docs/money-rules/fixlog-R2-triage-2.md` (this file). No row added to model-changes.md or test-changes.md.
