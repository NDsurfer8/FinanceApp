# Fix log R2: regressions stage (2026-12-17)

Scope: failing regression tests for the user's decisions D19–D24, the open half of MR-64, How Today's "Spent" filler, the 11 P6 entry-method failures and the P3 app-only invariant failures of the 110,000-scenario run. Every expected value is worked out by hand from README.md (rules version 2) and examples.md (E23, E70–E80), with the arithmetic in a comment above it. None was taken from the app or a model.

**Files.**
- New: `tests/regressionsDecisions.test.mts` (38 tests).
- New, under `tests/money/found/` (shrunk scenarios only):
  - P3: `P3_balanceB_d19UnansweredAutopay`, `P3_tickL_partnerPartThenRest`, `P3_todayLeft_incomeAheadShort`, `P3_addThenDelete_d21AnswerAfterDelete`, `P3_cardPayL_d21CreditAfterRefund`, `P3_checkM_deletedMoveBeforeBalance`, `P3_checkH_deletedMoveBeforeBalance`.
  - P6: `P6_applePay_cardPaymentOrder`, `P6_partner_cardPaymentOrder`, `P6_partner_cardSetOrder`.
- Not touched: app code, models, properties, the adapter, older tests, locales, package files.
- Nothing committed or deployed.

**Results.**
- `npx tsc --noEmit` is clean.
- The new file passes in the default mode: 38 tests, 4 pass, 0 fail, 34 todo.
- With `REGRESSION_STRICT=1`, all 34 todo tests fail, and the 4 active tests pass. Why each active test already passes is below.
- `npm test`: 920 tests, 772 pass, **3 fail**, 145 todo. The 3 failures are in `tests/regressionsFound.test.mts`, not in this stage's files: #101 P2 C, #117 P2 A and #50 P2 LB. Each compares the app with `model.ts`, which another stage changed at 11:56 (D20 makes LB 0; D21 makes an unanswered extra a credit). They fail on the model change, not on anything this stage added (see NEEDS).

## Tests

| Item | Tests | Strict result |
|---|---|---|
| D19 | E70 Y, N, U1 and U2 (N and U2 with later ticks, U2 with the later "No"); a later tick by me and by my partner of pay answered "in"; the answer stored as `sameDayIn["tick-payA-2026-12-15"]` and `balanceAnchor` = `adjustmentTo`; E71 bills (by hand and autopay) answered Yes, No and not at all, the same day and the next; Setup's own question (`openingSameDay`) answered Yes and No | 7 fail. E70 N passes (active): the app already treats pay due today and unticked as expected and not cash, and a tick adds it |
| D20 | E72 figures after the migration (LB 0, A 180000, today ≤ A); running the steps again changes no entry, no plan field and no number; the storage fields `rulesVersion`, `legacy` and `balanceAnchor` of K0 and K1; rollover in January after the migration | 3 fail (LB 33500 and A 213500 today; no `rulesVersion`). The rollover test passes (active): the bridge is 0 after the update month, and D3 is built |
| D21 | E73 (refund, payment above the debt, credit used); confirmed older debt; a payment above the debt with no refund and no answer is a credit; MR-33 | 2 fail: the app measures the extra against purchases and still defaults to "older". E73 and MR-33 pass (active): the app's MR-33 refund credit gives the same figures |
| D22 | E74 delete, edit, delete (B stays 45000, correction recomputed, Due and L legitimately change); a later-entered earlier entry, unanswered and then answered Yes; E72's converted older correction (delete before K1 keeps B and S; delete after K1 changes them as §10.3 says) | 3 fail |
| D23 | E75 weekly, E76 biweekly, E77 twice-monthly, E78 monthly (P, H, A, Ahead, DueBeforeP and cash at every named intermediate deadline); E79 irregular (A −1815000, nothing shown as safe) | 5 fail (old horizon) |
| D24 | E80 drags on +1 (an overspend), +2 and +5, plus today, through `graphDays` and `daysAhead`; the E46/E47 budget (a payday and short days) dragged on +1, +2 and +5: every earlier day equals the untried graph exactly, the dragged day is lower by x, and no later day is raised | 2 fail (today 97.73 and Dec 11 195.45 instead of 100 and 200; a short day before the drag moves from −100 to −150) |
| MR-64 | E23 "amount varies": the phone paid 70 against 80 gives today 680.63 and tomorrow 761.25 | fails (685.16) |
| How Today | Until payday with a balance given: the lines are the bank and the bills before payday, with no "Spent" filler (seed #7, shrunk) | fails: "Spent −37.76" replaces the Nov 25 phone, because `billsStillDue` looks at this month's bills only |
| P6 | #15280 (GBP), #8815 (KWD) and #78342 (card set), each for all 5 entry methods | 3 fail |
| P3 | balanceB #1052; tickL #255 (Plan's tick probe); todayLeft #681 and #335; addThenDelete #2042; cardPayL #63; checkM and checkH #6146 | 6 fail |
| Time zones | Pacific/Honolulu, Pacific/Auckland, America/New_York and UTC: D19 E70 Y, D22 E74, D23 E78 and D24 E80, the same hand figures in each zone | fails (on the D19 figures, in the first zone) |

## The 11 P6 entry-method failures

**How they were found.**
- The run's own generator is in the baseline snapshot (`baseline-1217/tests/money/gen.ts`). The contract stage's generator changes events for half of the seeds, so the baseline generator was needed to get the same scenarios.
- I ran P6's comparison (manual against Apple Pay and against partner, at the same picks and moments) with the current adapter and app over all 110,000 indices:
  - indices 0–99,999 in New York, 2,887 s on 10 threads;
  - indices 0–9,999 in Auckland, 303 s.
- **Denominator:** 110,000 scenarios generated. The run checked 108,372 of them; 1,628 have no purchase to vary.
- **Failing scenarios:** exactly 11, as in the run.
  - New York (9): 3683, 8815, 15280, 24514, 72939, 78342, 84322, 85595, 89680.
  - Auckland (2): 3683, 8815.
  - By method: partner 11, Apple Pay 10. 78342 fails for partner only.
- Each failing scenario was shrunk to its smallest form. Every one shrinks to 2 events, except 3683, which reached 43 events when the time budget ran out; its pattern is the same.

| Root cause | Scenarios | Field | Monetary impact (C, in each currency's minor units) | Severity | Smallest example |
|---|---|---|---|---|---|
| **A.** A card payment above what is owed and a card purchase on the same day. A manual purchase is dated when it is typed, after the payment. An Apple Pay or partner entry keeps its earlier purchase time. The withdrawn D15 default ("older balance") is measured at the payment's moment, so the order decides C. Under D21 (credit by default) C = purchases − refunds − payments in any order | 10 (all but 78342) | C, and so L and A | 40628 KRW (twice), 11658 KWD fils (twice), 4325 GBP, 3586 KRW, 5598 USD, 53852 OMR baisa, 601 USD, 25994 JPY | medium. Relative to manual, Apple Pay and partner give a smaller C, so L and A are higher by the purchase. Under D21 both methods are wrong: the extra is booked as older balance, which understates L by the extra | #15280: payment 939.14 at 15:03 and a 43.25 purchase made at 14:55, entered at 15:06 |
| **B.** A card purchase made just before a card "set" but entered after it. The partner entry keeps its earlier purchase time and is put inside the set. The rule (§3 ruling A.1.4, D7): an entry dated before a set but entered after it is outside the set until answered | 1 (78342, partner) | C, L, A | 515 USD | low–medium: the partner method understates C, so it overstates L and A by the purchase | #78342: set 13.11 at 18:17; 5.15 bought at 18:12, entered at 18:19 |

## P3 app-only invariant failures

**How they were found.**
- I ran the run's P3 property (the version in place at 11:27; the properties stage changed P3 at 12:05) on indices 0–19,999 of the 110,000 run's scenarios, in New York, with the baseline generator.
- **Denominator:** 20,000 scenarios. 824 of them fail.
- Each sub-check below gives the failing scenarios; the monetary error is the first failure's |actual − rule| in the scenario's own minor units, so currencies are mixed.
  - Over = the app's figure is above the rule's, so spendable money is overstated.
  - Under = below it.
- Every sub-check was shrunk on 3 to 6 examples. Each gave one root cause.

| Sub-check | Failing / 20,000 | Over / under | Max / median / p95 | Root cause | Shrunk examples |
|---|---|---|---|---|---|
| cardPayL | 544 | the old probe expected D15. Under D21 the app is **below** the rule in all 544 | 7003 / 703 / 7003 | D21 is not built. The app books the extra above what was owed as "older balance" (lowering L), measured against purchases and not after refunds. Under D21 it is a credit and L does not change. The P3 probe (since changed by the properties stage) also encoded D15 | #63, #36, #75, #1007 (0 events: a payment with nothing owed) |
| todayLeft | 165 | 165 over | 5043870 / 96777 / 704061 | One-off income entered ahead (still to come, README §2.3) while A < 0, with no repeating pay. Today shows 0 instead of "short X" | #681, #335, #429, #824, #904, #919, #2264, #4447, #5697 |
| tickL | 60 | 60 over | 312488 / 6861 / 170767 | A partner part-paid a bill. Ticking the rest on Plan settles the occurrence at the rest only, so the partner's part of the bill disappears from L | #255, #472, #567, #764, #1151, #4140, #9311 |
| balanceB | 58 | 58 under | 2857119 / 15697 / 481356 | An autopay due on the balance's day and left unanswered is taken from B again, so B ≠ the typed X (D19 point 4, D22) | #1052, #1817, #1857, #2145, #2927, #5423, #9450 |
| checkM and checkH | 4 (the same 4) | 3 over, 1 under | 46319 / 7741 / 46319 | A move into, or take-out from, savings dated in an earlier month, then a balance, then the move deleted. The earlier month's rollover keeps the deleted move (it is pinned with the balance), so both checks are off by its amount (D22: worked out when read) | #6146, #16356, #18331, #18920 |
| addThenDelete | 2 | 2 under (C) | 20411 / 2301 / 20411 | A card answer binds to a card payment that was later deleted. Under D21 an unanswered extra is a credit anyway, so the answer cannot change C | #2042, #124 |

## Tests asserting the opposite of D24 (for the fix stage)

- `tests/graphDays.test.mts:66`, "a tried spend on a coming day changes every day, today included, exactly as entering it":
  - `pick(tried) = pick(entered)` for 50 tried on +2;
  - `tried[0].amount === 97.73`.
  - Under D24, today stays 100 and Dec 11 stays 200 (E80).
- `tests/regressions.test.mts:375`, the "a spend tried on a coming day shows what entering it would" test, lines 397–404: `onlyLater.amount === 195.45`. E80 and README D24 say the older expectation, 200, is right again.
  - This needs a test-changes.md row: decision D24, old 195.45, new 200. It reverses the stage E4 row at test-changes.md line 58.
- test-changes.md line 63 (the integrator's P7 row) is superseded by D24. P7 in `tests/money/properties.ts` already compares the days before d with the untried graph (the properties stage, 12:05).
- `tests/money/found/P7_day+*_graph.json` (17 files) were saved under the withdrawn reading. They replay through the new P7, so their status follows it.

## NEEDS FROM OTHER STAGES

1. **App fix stages:** make the 34 todo tests pass, then remove their `todo(...)` wrappers (rule 2). Each failing figure is in the table above.
2. **Adapter (toApp.ts):**
   - map `sameDay` answers for items that are not automatic, and for entries made ahead, to `sameDayIn` (today they are noted as "no-feature");
   - run M1–M4 at `migratedAt` and again at each `migrationRuns` moment, writing `rulesVersion`, `legacy` and `balanceAnchor` into the snapshot's plan and entries.
   - Without these, D19's storage test and D20's storage and idempotency tests cannot pass, even once the app is right.
   - Seen while writing the tickL test: the adapter's `tickBill` event and Plan's `withBillTicked` probe save a tick differently. The scenario-event version of #255 passes, and the probe version fails. Worth checking that `tickBill` saves the way Plan does.
3. **Model / regressionsFound owner:** these 3 tests in `tests/regressionsFound.test.mts` fail since the 11:56 model change:
   - #101 P2 C;
   - #117 P2 A;
   - #50 P2 LB.
   - They need todo wrappers until the app is fixed, or test-changes.md rows if their premise changed. I did not edit them, because they are outside this stage.
4. **Integrator:** the two older D24 expectations above, with test-changes.md rows.
5. **Not covered here (outside this stage):** the overall category report (P2 discrepancies by root cause, frequency and money), the reruns of 110,000 and 100,000 scenarios, and the full time-zone run.

## Risks

- **Seen while probing How Today, not filed as a test:** a card payment typed today appears as "spent today" in How Today's `today.spent`, although README §2.3 says a card payment is a transfer, never spending. It shows only in How Today's day block.
- **D23's irregular-income test** asserts the strict reading (A −1815000), which PROPOSED P-5 may change; E79 says so.
- **#335's figure** (−3883491) also depends on D23's 13-month cap (Appendix A.7.8).
- **Translations:** no new strings.
