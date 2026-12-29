# Fix log, round 2: stage triage-3 (2026-12-17)

Task: run the 5,000-scenario four-zone property check, the 3,000-scenario oracle comparison and the strict found/ replay; for every failure category decide app bug (fix + permanent regression), oracle disagreement (fix only the oracle that contradicts the README, logged in model-changes.md) or README gap (needs the user, with a cautious proposal).

Order of work (rule 1): the oracle comparison ran first, before any file under `src/` was read in this stage. It found **0 disagreements**, so no model file was edited (model-changes.md has no new row). The models were not touched afterwards either.

Every property run was made on a frozen copy of the code: start = `/private/tmp/claude-501/s/765621734997/scratchpad/t2/wt1` (the code triage-2 ended with, byte for byte the working tree at the start of this stage); final = `/private/tmp/claude-501/s/765621734997/scratchpad/t3/wt-final2` (the working tree now: `src/` and `tests/money/*.ts` identical).

## 1. Runs and their denominators

### 1.1 Oracles (tests/moneyOracles.test.mts, MONEY_ORACLE_SCENARIOS=3000, seed 20261216, New York)

| When | Scenarios | Check moments | Field disagreements |
|---|---|---|---|
| start of stage | 3,000 | 41,386 | **0** |
| end of stage | 3,000 | 41,386 | **0** (models unchanged) |

### 1.2 Found replay (tests/moneyFound.test.mts, MONEY_STRICT=1)

| When | Saved failures replayed | Pass | Fail | Locked in fixed.json |
|---|---|---|---|---|
| start of stage | 327 | 284 | 43 | 284 |
| end of stage | 334 (7 new, §4) | 292 | 42 | 292 |

(The test file also reports its two lock checks, so node's own counts are 329 / 286 / 43 at the start and 336 / 294 / 42 at the end.)

Newly passing and locked: `P2_cash_unansweredAheadSpend-t2R1.json` (R1), `P8_verdict@most+1_d19Yes.json` (R1, triage-1's #1322), `P8_verdict@most_cardRefundD21.json` (R3 a, #1786), `P8_verdict@most+1_d19YesTickAmount-t2.json` (R9), `P5_todayPositive_d19WrongAnswer.json` (adapter's D11 answer, §2.2), and the new `P2_Due_unansweredAheadSpendHeld-t3.json`, `P2_A_d11PartlyPaidOffered-t3.json`, `P2_Due_d19YesBillReplacedAmount-t3.json`. The 42 still failing: the 38 of the start's 43 not fixed here (attributed in fixlog-R2-triage-1 §3 and fixlog-R2-triage-2 §3; `P2_B_aheadTickLinked-t2.json` stays open, G-aheadTick) and the 4 README-gap files saved here (§3).

### 1.3 Property runs

Seed 20261216, `MONEY_SCENARIOS=5000 MONEY_TZ="America/New_York,Pacific/Auckland,Pacific/Honolulu,UTC" MONEY_SHRINK=all`, checkpointed (`MONEY_RUN_DIR`): New York #0–4999 and the same #0–499 in Auckland, Honolulu and UTC = **6,500 scenario runs** per run, 10 threads.

- **Start run:** the code was byte-identical to triage-2's final run (same code fingerprint), so its checkpoints were reused: a copy of `t2/run5k-final` was resumed in `t3/run-start` (120 of 120 chunks and every shrink taken, report identical to triage-2's). Report `/private/tmp/claude-501/s/765621734997/scratchpad/t3/r5k-start.json`, tables `…/t3/stats-start.md`.
- **First final run** (`t3/wt-final`, 21 min 41 s wall): it found 3 new P5 and 6 new P8 failing scenarios caused by this stage's first adapter mapping of the D11 answer, and 1 (#4564) that exposed app bug R10 (§2). Both were fixed; report `…/t3/r5k-final.json` kept for the record.
- **Final run** (`t3/wt-final2` = the working tree now; 21 min 7 s wall, 1,390 ms per scenario per core in New York against 1,438 at the start; no slowdown from the new readings): report `/private/tmp/claude-501/s/765621734997/scratchpad/t3/r5k-final2.json`, run dir `…/t3/run-final2`, output `…/t3/p5k-final2.txt`, tables `…/t3/stats-final2.md` (every sub-check: failed / checks made, scenarios, max / median / p95 of |app − reference| in minor units), root-cause attribution `…/t3/cls-final-*.json`, `…/t3/root-final.md`.
- **Per-scenario comparison** (`…/t3/scan.mts`, `scanall.sh`): P2, P3, P5, P7, P8, P9 and P10 replayed scenario by scenario with the start code and the final code, every zone (New York #0–4999; Auckland, Honolulu, UTC #0–499). **No scenario fails a property with the final code that passed it with the start code**, in any zone; 59 scenario-property pairs fixed in New York (P2 36, P8 10, P10 10, P9 2, P5 1) and 3 in each other zone.

Denominators: "checks made" counts every sub-check evaluated; a scenario fails a property when one of its checks fails. "Over" = the app shows more money to spend (or less owed) than the reference.

| Property | Start: scenarios pass / fail / skip | Start: failed checks (over / under / neither) | **Final: scenarios pass / fail / skip** | Checks made (final) | **Final: failed checks** | Final over / under / neither |
|---|---|---|---|---|---|---|
| P1 | 6500 / 0 / 0 | 0 | **6500 / 0 / 0** | 813,519 | **0** | 0 / 0 / 0 |
| P2 | 4951 / 1549 / 0 | 39,537 (22,137 / 17,396 / 4) | **4990 / 1510 / 0** | 1,988,602 | **37,063** | 21,147 / 15,912 / 4 |
| P3 | 5626 / 874 / 0 | 2,193 (0 / 2,193 / 0) | **5626 / 874 / 0** | 792,515 | **2,193** | 0 / 2,193 / 0 |
| P4 | 4195 / 0 / 2305 | 0 | **4195 / 0 / 2305** | 269,273 | **0** | 0 / 0 / 0 |
| P5 | 6474 / 26 / 0 | 88 (88 / 0 / 0) | **6475 / 25 / 0** | 83,916 | **86** | 86 / 0 / 0 |
| P6 | 6406 / 0 / 94 | 0 | **6406 / 0 / 94** | 198,384 | **0** | 0 / 0 / 0 |
| P7 | 6402 / 98 / 0 | 100 (99 / 1 / 0) | **6402 / 98 / 0** | 362,137 | **100** | 99 / 1 / 0 |
| P8 | 6220 / 280 / 0 | 327 (174 / 153 / 0) | **6233 / 267 / 0** | 32,991 | **314** | 168 / 146 / 0 |
| P9 | 1239 / 173 / 5088 | 307 (147 / 160 / 0) | **1244 / 168 / 5088** | 13,037 | **298** | 139 / 159 / 0 |
| P10 | 3996 / 533 / 1971 | 1,165 (769 / 396 / 0) | **4006 / 523 / 1971** | 227,052 | **1,123** | 755 / 368 / 0 |
| P11 | 2234 / 0 / 4266 | 0 | **2234 / 0 / 4266** | 6,516 | **0** | 0 / 0 / 0 |

**Overstate vs understate, every failed check:** start 23,414 over / 20,299 under / 4 neither of 43,717 failed checks; **final 22,394 over / 18,779 under / 4 neither of 41,177 failed checks**, of 4,787,942 checks made (start 4,787,948: P3's denominator moved by 6 checks as card figures moved). (Triage-2's §1.3 gave "21,299 under" and "4,763,935 checks made"; summed from its own table they are 20,299 and 4,787,948, which is what this stage's report shows for the same run.)

P2 by sub-check, start → final failed checks (of 90,391 checks each): cash 5,655 → 5,375; R 5,547 → 5,375; A 5,492 → 5,237; L 5,410 → 5,160; Short 2,975 → 2,863; most 2,638 → 2,493; B 2,637 → 2,306; S 2,363 → 2,271; Rcv 1,550 → 1,521; DueBeforeP 1,475 → 1,087; Due 1,474 → 1,085; SaveHeld 583 → 570; SaveNow 579 → 566; runOut 384 → 379; the rest unchanged. Final max / median / p95 (minor units): cash 4,336,504 / 13,034 / 334,885; A 4,336,504 / 13,954 / 335,659; L 4,336,504 / 16,418 / 399,880; R 4,505,468 / 24,970 / 682,522 (all sub-checks in `stats-final2.md`).

**The graph (D24, the user's report).** P7 `before` (a day before the dragged day, today included, must not move): **62,507 checks, 0 failed**. `dragToday`: 177,860 checks, 0 failed. `after`: 109,001 checks, 3 failed (3 scenarios, unchanged). `dayD`: 12,769 checks, 97 failed (95 scenarios, unchanged; README gap G7).
## 2. What changed

### 2.1 App fixes (each with an active regression test in tests/regressionsTriage3.test.mts, seen failing on the start code `t2/wt1` and passing now)

| # | Root cause | Fix (file: function) | README | Direction before the fix | Smallest example |
|---|---|---|---|---|---|
| R1 | Spending entered ahead for a balance's day and left without an answer was read as "not yet" (spent at the next day's start): out of B from the next day, not in Due, not in cash(t) on the balance's day, in Ahead instead of DueBeforeP when the next day is payday, and counted in the month of the next day | `balanceMoment.ts`: `sameDayEntryReading` marks it `heldDue` (read time only, nothing stored) while it is unanswered and no balance was given on a later day; `isHeldDue`, `heldDueEntries` (new); `rowEffectAt` gives it no bank effect. `monthSummary.ts`: `balanceByEntries` (not paid), `billsStillDue` (still due), `cashInHand` and `cashWithoutPay` (owed from its day, not paid, not a repeating bill of a pay period), `summarizeMonth` carries it into later months like an unpaid bill (D8, `heldBefore`). `savings.ts`: `carryOf` leaves it out of its own month's result. `monthResult.ts`: `monthMoney` does not count it as spent | D19 point 4 ("Entered-ahead items dated day(K): … spending as a bill still due"; "not taken from B until it is answered"), D8 | B under (from the next day), Due/DueBeforeP under, cash(t) on the balance's day over by the amount; L and A equal within the month | #1059 (2 events, cash), #3241 (3 events, Due) |
| R3 (a) | D10 offered only the open occurrences whose amount fits. A bill paid in part by one person and then paid in full by the other (Apple Pay or typed) was never offered for the part-paid occurrence when the bill has later occurrences of the full amount (weekly, every two weeks), so the second payment was not linked and both counted, and the rest stayed due | `recurring.ts`: `findBillMatches` adds part-paid occurrences of the same name paid again with more than their rest to the ones asked about (oldest first, never linked on its own) | D10 ("When more than one fits, or only some evidence fits, it asks"), D11 (two people's payments of one occurrence count once; until answered the larger for a bill) | under (both payments out of B; A under by the second payment) | #4759 (2 events), #1786 (3 events) |
| R10 (new) | A bill answered "Yes, already in this balance" and then paid (typed, Apple Pay, or the partner's payment) with another amount: the payment replaced the answer's tick but was read as a partial payment, so the difference stayed due and was owed on into later months (D8) | `balanceMoment.ts`: `withoutReplacedSameDayTicks` marks the payment that replaces an answer's tick (`replacesSameDayTick`, read time only); `recurring.ts`: `occurrencesForMonth` (`rest`) treats such a payment as settling the occurrence | D19 point 5 ("Answered Yes: the tick is the same money. It counts once; its amount replaces the scheduled amount") | under (the difference held as still due; Due and DueBeforeP over, A under) | #4564 cut by hand to 2 events (found `P2_Due_d19YesBillReplacedAmount-t3.json`) |
| R3 (question) | The D11 question was not built: two people's ticks of one occurrence with different amounts were read with the cautious amount, silently, forever | `recurring.ts`: `tickGroupsOf`, `tickConflictsOf` (new), `oneTickPerOccurrence` keeps the chosen person's amount once answered (`tickChosenAt` on their entry; a tick made after the answer opens the question again). `src/components/TickConflictAsker.tsx` (new, mounted in MainApp next to ImportLinker): one Alert, "Two amounts were entered for \<Rent\>. Which is right?", one button per amount, asked once each time the app opens until answered; nothing is deleted. `utils/entryAlerts.ts`: `askWhichAmount`. README §11: the stored field | D11 ("if amounts differ, ask"), §3 rulings ("until then the cautious amount counts") | numbers unchanged until answered (cautious); the answer now exists in the app | unit test in tests/regressionsTriage3 |

### 2.2 Harness (tests/money/toApp.ts, the adapter), justified by the app's own screens

| # | What the adapter did | Now | Why (README and app path) |
|---|---|---|---|
| R9 | A tick of pay with another amount, after a balance screen's "Yes, already in this balance" (the answer's `sameDayTick`): Plan shows the occurrence ticked, so it entered nothing | When every entry settling the occurrence is the answer's tick and the amounts differ, the real amount is typed with the item's name, as for any tick with another amount. D10 asks "Is this Paycheck for Feb 12?" (`billLinkOf` leaves the answer's tick out) and the entry replaces the answer's tick (`withoutReplacedSameDayTicks`), counted once | D19 point 5 ("its amount replaces the scheduled amount; B does not change"). The app already had this path; the adapter did not use it. So R9 was a harness gap, not an app bug |
| D11 answer | `tickConflictIs`: the other tick deleted by hand in every case (the app had no question) | Two people's saved amounts: the chosen person's newest entry gets `tickChosenAt`, as TickConflictAsker saves it. One person's own two bill payments: nothing (they add up, §3 rulings; the app asks nothing). Otherwise (one person's two amounts for one pay; a tick that saved nothing because Plan showed it ticked) the wrong entry is deleted by hand, or the only one's amount edited, as before | The question now exists for the case D11 names. The same-person bill case is what made `P5_todayPositive_d19WrongAnswer.json` pass (the partner's own two Rent ticks and an answer naming one: the old adapter deleted the other, the models add both). A first version of this mapping also skipped the hand deletion for one person's two pay amounts; the first final run caught it (#1032, #2627, #4803: an unlinked second paycheck counted as income: A over by 519,312 minor units in #1032) and it was put back before the second final run (§1.3) |

No model file was edited; model-changes.md has no new row. No existing test's expectation changed; test-changes.md has no new row. One string was added (10 locales). One stored field was added (`tickChosenAt`, optional, a number; no migration: absent means unanswered, the reading before this stage). No package changes.

## 3. Root causes of every remaining mismatch

**How each mismatch was attributed.** Every shrunk example of the final run (391 category examples in New York, 201 in each other zone; 994 in all) was replayed with the final code and then with counterfactual variants of its own events (`/private/tmp/claude-501/s/765621734997/scratchpad/t3/classify.mts`: triage-2's method, with two additions: an A3 example whose spending was followed by a balance on a later day is G-heldLater, and the D11 examples are split by what the app could take). None of the 994 passes on the final code ("fixedNow" 0), so no failure is stale. **No example is left in the A3 bucket (R1) or the D11 bucket (R3) as app bugs.**

Direction: "over" = the app shows more money to spend or less owed than the models (A, L, B, most, cash, R, S, SaveHeld, SaveNow, Rcv, C above; Due, DueBeforeP, Short, Exp, Ahead below). |diff| is the example's failing check (shrunk), in minor units; "n.a." = a check with no amount (runOut, P, H, verdicts, a day count).

| Root cause | Examples NY / all zones | Distinct scenarios NY / all zone-scenarios | |diff| max / median / p95 | over / under / n.a. (all zones) | Smallest example |
|---|---|---|---|---|---|
| unresolved | 140 / 389 | 71 / 179 | 1,783,399 / 16,418 / 561,391 | 174 / 140 / 75 | #150 Pacific-Auckland P3 cardPayL (0 events) |
| preMigration | 81 / 189 | 37 / 73 | 1,081,428 / 20,222 / 1,081,428 | 63 / 83 / 43 | #70 Pacific-Auckland P2 Exp (1 events) |
| D:hiddenMinute | 67 / 154 | 31 / 73 | 788,203 / 6,550 / 129,572 | 31 / 88 / 35 | #4684 America-New_York P2 R (1 events) |
| G-heldLater | 26 / 89 | 13 / 31 | 13,713 / 3,263 / 5,793 | 72 / 3 / 14 | #167 America-New_York P2 DueBeforeP (3 events) |
| F:tickOrCardDate | 46 / 88 | 19 / 34 | 1,587,321 / 18,267 / 334,990 | 46 / 24 / 18 | #2684 America-New_York P2 runOut (1 events) |
| v1BalanceEmulation | 15 / 33 | 14 / 29 | 47,700 / 8,128 / 47,700 | 3 / 23 / 7 | #96 Pacific-Auckland P2 S (1 events) |
| D11:G-d11Shown | 9 / 27 | 5 / 11 | 25,965 / 6,029 / 25,965 | 24 / 0 / 3 | #2428 America-New_York P2 Rcv (2 events) |
| D11:G-d11Rest | 1 / 19 | 1 / 4 | 7,547 / 7,547 / 7,547 | 9 / 0 / 10 | #315 Pacific-Auckland P2 DueBeforeP (2 events) |
| D11:G-d11Settled(P-3) | 6 / 6 | 4 / 4 | – / – / – | 0 / 0 / 6 | #1654 America-New_York P2 H (3 events) |

| Root cause | Kind | Severity | Notes and hand reading |
|---|---|---|---|
| unresolved (389 examples) | mixed, traced by hand (triage-1 §3, triage-2 §3) | – | Pre-existing: the per-scenario comparison (§1.3) shows no scenario newly failing. Largest named groups traced earlier: A.4.10 card payment before card tracking (P3 cardPayL: 874 scenarios, 2,193 checks, all under, unchanged), G7 (P7 dayD), P-3 / P-7, D19 Yes then skip, G-aheadTick, G-restAhead, G-payTickAhead, M3 (b) for entries, G-D19NoThenD7, same-day share order |
| preMigration (189) | harness | none for customers | P2/P5/P8 compare version-2 code on unmigrated data before the migration moment (triage-2 §5.3a) |
| D: hidden minute (154) | README gap P-1 | medium | unchanged |
| **G-heldLater (89; new)** | **README gap** | low (all over by the spending held: max 13,713, median 3,263, p95 5,793) | Spending entered ahead for a balance's day, left unanswered, then a balance given on a later day. D19 point 4 holds it until answered (models); D7 and D22 put an entry made before a balance and dated before it inside that balance (app). Smallest: #167 (3 events); found `P2_L_heldThenLaterBalance-t3.json` (#3455, 4 events: KWD, L 201,088 models vs 205,588 app). Before this stage these examples were in the A3 bucket with the in-month ones; R1 fixed the in-month ones and these are what remains |
| F: tick or card date (88) | README gap P-2 | medium | unchanged |
| v1 balance emulation (33) | README gap (G-legacyUnpaid, R6) | low | unchanged |
| **D11 G-d11Shown (27; R3 b)** | **README gap** | low (over: max 25,965, median 6,029) | The second person ticks an occurrence Plan already shows ticked by the other, with another amount: the app has no way to take that amount. Smallest #2428 (2 events); found `P2_R_d11TickAfterShownTicked-t3.json` (#2931) |
| **D11 G-d11Rest (19; R3 c)** | **README gap** | low (7,547 in #315; A equal in the traced example) | The other person pays no more than the rest of a part-paid bill: the app adds it up (paying the rest), the models count one payment (D11). Smallest #315 (2 events); found `P2_Due_d11RestOrSame-t3.json` |
| **D11 G-d11Settled (6; R3 d)** | **README gap (P-3 with D11)** | low (P, H move a week) | A typed pay entry for an occurrence the other person already ticked: D10 links it to the next occurrence. Smallest #1654 (3 events); found `P2_P_d11TypedForSettled-t3.json` |

**Max / median / p95 per failure category (every failed check, not just the examples):** `stats-final2.md` gives them per sub-check; the run report (`r5k-final2.json`, `properties.<P>.categories[<sub-check>|<cause tag>].summary`) gives them per category with exact histograms.

**App-bug categories still failing at the end: 0.** R1 (in-month and across month end), R3 (a) and the D11 question, R9 (harness), and R10 (found here) are fixed; what the start's R1 and R3 buckets still hold is README gaps (G-heldLater, G-d11Shown, G-d11Rest, G-d11Settled), each with a proposal in §5. Every other bucket was already a README gap or a harness gap in triage-2's report and is unchanged.

**Oracle disagreements:** none (0 of 41,386 check moments at 3,000 scenarios, at the start and at the end).

## 4. Tests added / activated

- `tests/regressionsTriage3.test.mts` (new): 6 tests, all active.
  - R1 #3241 (B, Due, DueBeforeP, L on the balance's day and five days on) and R1 #1059 (cash(t) on a month's last day, DueBeforeP vs Ahead).
  - R3 (a) #4759 (B, Due, L).
  - R9 #4168 (B, Rcv, Exp, SaveNow, SaveHeld).
  - The D11 question (`tickConflictsOf`, `oneTickPerOccurrence` with `tickChosenAt`: asked, cautious amount until answered, the chosen amount after, asked again when a tick comes after the answer, no question for equal amounts).
  - R10 #4564 (Due on Nov 2 and Dec 1).
  - Seen failing: every app-fix test fails on the start app code with the current harness (`t3/wt-check`: start `src/` plus a stub `tickConflictsOf`); R9 passes there, as it should, since R9 was the harness's (the app already had the path), and fails on the start code with the start harness. All six pass now. Each figure is worked by hand in the test's comment.
- `tests/money/found/` new files:
  - fixed, failing on the start code and locked in fixed.json now: `P2_Due_unansweredAheadSpendHeld-t3.json` (R1, #3241), `P2_A_d11PartlyPaidOffered-t3.json` (R3 a, #4759), `P2_Due_d19YesBillReplacedAmount-t3.json` (R10, #4564 cut by hand to its 2 events);
  - README gaps, replayed as todo (`MONEY_STRICT=1` fails them): `P2_L_heldThenLaterBalance-t3.json` (G-heldLater, #3455), `P2_R_d11TickAfterShownTicked-t3.json` (G-d11Shown, #2931), `P2_Due_d11RestOrSame-t3.json` (G-d11Rest, #315 UTC), `P2_P_d11TypedForSettled-t3.json` (G-d11Settled, #1654).
- fixed.json: 284 → 292 (the 3 new fixed files and 5 earlier saved failures that pass now: `P2_cash_unansweredAheadSpend-t2R1.json`, `P8_verdict@most+1_d19Yes.json`, `P8_verdict@most_cardRefundD21.json`, `P8_verdict@most+1_d19YesTickAmount-t2.json`, `P5_todayPositive_d19WrongAnswer.json`).
- No old test's expectation changed (test-changes.md has no new row). No model changed (model-changes.md has no new row). `tests/regressionsResidue.test.mts` #133 (a bill payment typed ahead and linked, unanswered: out of B at its own moment, D19 point 5) failed against the first version of R1, which held linked payments too; R1 was narrowed to plain spending, which is what D19 point 4 names, and #133 passes unchanged.
## 5. NEEDS FROM OTHER STAGES / the user

1. **The user (README gaps found or sharpened here; PROPOSED cautious rules, none built beyond what the app already does):**
   - **G-heldLater (new; 31 of the 84 A3 examples of the start run, every one with an A, L, most, Short or verdict difference):** spending entered ahead for a balance's day, left unanswered, and then a balance given on a later day. D19 point 4 says it stays "still due" until answered (the models hold it: L lower by the amount); D7 and D22 say an entry made before a balance and dated before it is inside that balance (the app: the later balance already holds it). Smallest: #3455 (4 events, KWD 4.500), found `P2_L_heldThenLaterBalance-t3.json`. PROPOSED: the later balance decides (decision 4: the most recent reconciled balance is authoritative; decision 1: never count the same transaction twice): the question stops and the entry counts as spent inside the later balance. That is the app's reading. If the user prefers the models' reading instead, the app holds it until answered (one line in `sameDayEntryReading`).
   - **G-d11Shown (R3 b):** the second person "ticks" an occurrence Plan already shows ticked by the other, with another amount. The app has no way to take that amount: one record per occurrence, the circle is done; the person can only untick or edit the other's tick. The models count the cautious amount. Smallest: #2931 (2 events), found `P2_R_d11TickAfterShownTicked-t3.json`. PROPOSED: tapping a circle ticked by the other person offers "Change the amount" (an amount field on the tick, one question), which saves the person's own amount as a second entry, so the D11 question (now built) follows. Not built: it needs a screen element the user has not seen.
   - **G-d11Rest (R3 c):** the other person pays no more than the rest of a bill one person part-paid. The app reads it as paying the rest (payments add up: §3 rulings, the Plan "rest" circle); the models read two people's payments of one occurrence as one payment (D11), so Due is lower in the app by the payment (B lower by the same: A equal in the traced example). Smallest: #315 (UTC, 2 events), found `P2_Due_d11RestOrSame-t3.json`. PROPOSED: ask "Is this the rest of \<Phone\>, or the same payment \<name\> entered?"; until answered, the app's reading (adds up: money out of B, cautious for B).
   - **G-d11Settled (R3 d, = PROPOSED P-3 with two people):** a typed entry for an occurrence the other person already ticked. D10 sees that occurrence settled and links the entry to the next open one (pay early within EARLY_DAYS), so P moves; the models read it as the same occurrence (D11, the smaller pay). Smallest: #1654 (3 events, GBP), found `P2_P_d11TypedForSettled-t3.json`. PROPOSED: P-3 as written in README §8.5.
   - Unchanged from triage-2 §5.1 (still open, still the app's cautious or released reading where noted): G-legacyUnpaid (R6), G-D19NoThenD7, same-day share order (1 minor unit), G-aheadTick, G-restAhead, G-payTickAhead, M3 (b) for entries, D19 Yes then skip, P-3 / P-7, G7, A.4.10, P-1 (class D), P-2 (class F).
2. **Harness:** (a) pre-migration check moments (still the largest bucket, §3) should read the app with M1–M4 applied at that moment or be left out of P2/P5/P8 (triage-2 §5.3a); (b) `t3/classify.mts` (triage-2's with the new A3 and D11 sub-causes) could become part of run.ts; (c) the generator's partner tick of an occurrence already shown ticked (G-d11Shown) has no app action: once the user decides, map it to that action or stop generating it.
3. **App stage (if the user approves):** G-d11Shown's "Change the amount" on a circle ticked by the other person; G-d11Rest's question; P-3.
4. **Validation stage:** the 110,000 same-seed rerun and the fresh 100,000 were not run by this stage (its task was 5,000 × 4 zones). The run of this stage uses the final code: `/private/tmp/claude-501/s/765621734997/scratchpad/t3/wt-final`.

## 6. Risks

- **R1 changes what B, Due and Spent show** for a budget with spending entered ahead for a balance's day and not answered: B stays the typed figure and the spending shows as still to pay (Plan's "Still to pay", Today's breakdown "bills left"), not as spent, until it is answered or a balance is given on a later day. Left to spend (L, A, Today's number, "Can I afford it?") is unchanged within the month. Across a month end it is now owed on in the next month (like an unpaid bill, D8), and its own month's result leaves it out: last month's kept saving and R move by its amount for such budgets (the README's month).
- `heldDueEntries` reads every entry through `sameDayEntryReading` on each month read that carries earlier months' dues (small extra work on Today, Spent and Plan; the property run's time per scenario is in §1.3).
- R1's hold ends at any version-2 balance given on a later day (G-heldLater). A balance saved later by a version-1 phone (P-8, a partner not yet updated) does not end it.
- Card payments entered ahead for a balance's day and left unanswered keep the earlier reading (spent at the next day's start, with the card moving with the bank: `cardPaymentsAsAnswered`); bill payments typed ahead and linked to the bill keep D19 point 5's reading (out of B at their own moment; tests/regressionsResidue #133). Only plain spending is held.
- R3 (a) asks one more "Is this Phone for Jan 1?" when a bill is part-paid and a payment of its full amount comes (Apple Pay's check dot, or the typed entry): no automatic link in that case where there used to be one when exactly one later occurrence fit.
- TickConflictAsker shows an Alert on app open when two people's amounts differ for one occurrence. Dismissing it keeps the cautious amount and asks again next time the app opens. Its look and wording were not seen on a device (no build was made); the 9 non-English strings are unreviewed translations.
- R10: a bill answered "Yes, already in this balance" and later paid with a smaller amount is now settled at that amount (no rest due). If the person in fact paid only part and means to pay the rest later, the rest no longer shows as due; README D19 point 5 says the later amount replaces the scheduled one, so this follows the rule, and a further payment still counts when entered.
- `tickChosenAt` is a new optional numeric field on entries: the database rules accept it (`$other` allows numbers), older app versions ignore it (they keep the cautious amount, which is what they did before).

## 7. Checks at the end

- `./node_modules/.bin/tsc --noEmit`: clean.
- `npm test`: **1,050 tests, 1,000 pass, 0 fail, 50 todo** (start of stage: 1,037 / 986 / 0 / 51). +13 tests: 6 in tests/regressionsTriage3 and 7 found files. Pass +14: 6 regressions and 8 found files now locked. Todo −1: 5 earlier open files now pass, 4 new README-gap files are open.
- `tests/moneyOracles.test.mts` at 3,000 scenarios: 41,386 check moments, 0 disagreements.
- `tests/moneyFound.test.mts`: 334 saved failures replayed, 292 pass (all locked), 42 fail (todo; `MONEY_STRICT=1` fails them, as intended); attributed in §1.2 and §3.
- `node scripts/verify-i18n-consistency.js`: clean (10 languages). **Unreviewed translations** (one new key, `home.tick_conflict_question`): es "Se anotaron dos importes para {{name}}. ¿Cuál es el correcto?", fr "Deux montants ont été saisis pour {{name}}. Lequel est le bon ?", de "Für {{name}} wurden zwei Beträge eingetragen. Welcher stimmt?", pt "Foram registrados dois valores para {{name}}. Qual está certo?", ru "Для «{{name}}» введены две суммы. Какая верная?", zh "{{name}} 记录了两个金额。哪个是对的？", ja "{{name}}に2つの金額が入力されています。どちらが正しいですか？", hi "{{name}} के लिए दो राशियाँ दर्ज की गईं। सही कौन-सी है?", ar "أُدخل مبلغان لـ {{name}}. أيهما الصحيح؟".
- Not touched: package.json, package-lock.json, functions/, the reference models (model.ts, model2.ts), properties.ts, gen.ts. Nothing committed, staged or deployed; this stage ran no `git add`.

## 8. Files changed

- `src/services/balanceMoment.ts`: `sameDayEntryReading` (R1 `heldDue`), `isHeldDue`, `heldDueEntries` (new), `rowEffectAt` (R1), `withoutReplacedSameDayTicks` (R10 `replacesSameDayTick`)
- `src/services/monthSummary.ts`: `balanceByEntries`, `billsStillDue`, `cashInHand`, `cashWithoutPay`, `summarizeMonth` (`heldBefore`) (R1)
- `src/services/savings.ts`: `carryOf` (R1)
- `src/services/monthResult.ts`: `monthMoney` (R1)
- `src/services/recurring.ts`: `findBillMatches` (R3 a), `tickGroupsOf`, `tickConflictsOf` (new), `oneTickPerOccurrence` (D11 answer), `occurrencesForMonth` `rest` (R10)
- `src/components/TickConflictAsker.tsx` (new), `src/components/MainApp.tsx` (mounts it), `src/utils/entryAlerts.ts` (`askWhichAmount`)
- `src/locales/{en,es,fr,de,pt,ru,zh,ja,hi,ar}.json`: `home.tick_conflict_question`
- `tests/money/toApp.ts`: `tick` (R9), `tickConflictIs` (D11 answer), APP_NO_FEATURE text, header
- `tests/regressionsTriage3.test.mts` (new, 6 active tests)
- `tests/money/found/`: 7 new files (3 locked, 4 open); `fixed.json` 284 → 292
- `docs/money-rules/README.md` §11: the `tickChosenAt` row
- `docs/money-rules/fixlog-R2-triage-3.md` (this file). No row added to model-changes.md or test-changes.md.
