# Validation report: Budget Geek money rules

[← Money rules](README.md) · [Reconciliation (all 72 bugs + new ones)](reconciliation.md) · [Test changes](test-changes.md)

**Date:** 2026-12-16. **Branch:** `calculation-running-fixes`, working tree; nothing committed or deployed. **Seed:** 20261216.

## 0. Summary

- **Regression tests: 72 of 73 pass in strict mode** (MR-55 has two). MR-28 is the only one still marked todo. Its last line expects the rule before D3; README D3 gives another figure (§7.1).
- **71 of the 72 bugs are fixed.** MR-64 is partial: a bill settled below its planned amount is not yet shared as new money (§7).
- **20 more app bugs were found by the framework.** All are fixed, each with a permanent test in `tests/regressionsFound.test.mts` ([reconciliation.md §2](reconciliation.md)).
- **The two independent oracles agree exactly:** model.ts and model2.ts give 0 disagreements over 3,000 scenarios (40,570 check moments).
- **100,000-scenario run:** see §4. It is not clean. Every remaining failure falls into one of the classes in §5. Each class is either a point of the rules that needs your decision, or a named gap that is listed.
- **Checks:**
  - `npx tsc --noEmit` is clean.
  - `npm test` is green (0 fail).
  - `node scripts/verify-i18n-consistency.js`: 10 locales in sync.
  - `functions` tests: 50 of 50 pass.

## 1. What the framework is

The framework lives in `tests/money/`. It checks the app against the rules page, not against itself.

| Part | File | What it does |
|---|---|---|
| Generator | `gen.ts` | Makes a whole budget from a seed: pay and bills on every rhythm, card use, partners, Apple Pay, typos, late and early ticks, balances (some typed wrong), savings moves, legacy budgets (§10), and 0-, 2- and 3-decimal currencies. Each scenario has about 100 events over one to three months, with check moments. |
| Oracle 1 | `model.ts` | The reference ledger, written from README v3 only, in integer minor units. It never imports app code. It has 69 hand-worked tests in `tests/moneyModel.test.mts`. |
| Oracle 2 | `model2.ts` | A second ledger written independently, by another stage, from the same README. `tests/moneyOracles.test.mts` requires the two to agree on every number. It now runs strict by default. |
| Adapter | `toApp.ts` | Turns the same events into the app's stored entries, the way each screen saves them (Add, Quick add, receipts, Apple Pay, partner, Plan circle, Setup, Update balance, card, savings, D7/D10/D15/D18 answers). It reads every number back from the app's own functions (`monthFigures`, `planCorrection`, `monthMoney`, `graphDays`, `affordCheck`). |
| Properties | `properties.ts` | The eight properties below. |
| Shrinker | `shrink.ts` | Cuts a failing scenario down to the fewest events and check days that still fail. |
| Runner | `run.ts`, `tests/moneyProperties.test.mts` | Runs in worker threads. It tags each shrunk failure with a suspected cause (`MONEY_CAUSE_SAMPLE`) and saves new failures to `found/` (`MONEY_SAVE_FAILURES=1`). The main time zone can be chosen (`MONEY_TZ`); a tenth of the scenarios run again in Pacific/Auckland. |
| Replay | `tests/moneyFound.test.mts` | Replays every saved failure in `tests/money/found/` forever. While a failure still fails it is a todo naming its cause, so `npm test` stays green; `MONEY_STRICT=1` makes it fail. |

**The eight properties:**

| | Property | README |
|---|---|---|
| P1 | Model self-check: checks M and H hold in the model, L matches its §4.1 definition, and the §6 identity for L − A holds | §3, §4.1, §6 |
| P2 | App vs model, exact, field by field: B, Rcv, Exp, Due, C, SaveM, SaveNow, SaveHeld, S, R, L, P, H, DueBeforeP, Ahead, A, Short, cash(t), most, run-out, U, LB | all |
| P3 | App-only invariants: checks M and H on the app's own figures; today ≤ min(L, A), or the deeper shortfall on a short day; most = max(0, min(L, A)); probes (a purchase lowers L by itself, a tick at its amount leaves L, a card payment is a transfer or D15); Update balance gives B = X; add-then-delete leaves no trace; entry order doesn't matter | §3, §4, §5.4, §6, D7, D15 |
| P4 | Sustainability: spending exactly the app's amount every day keeps every deadline funded (feasible budgets) | §5.4, D13 |
| P5 | Infeasible budgets: no positive amount, and a shortfall shown, whenever the model's A < 0 | §4.2, principle 5 |
| P6 | Entry-method equivalence: one purchase entered another way (manual, Quick add, receipt, Apple Pay, partner) gives the same numbers | principle 7 |
| P7 | Graph: a tried spend shows exactly what entering it would show. *(Revised by D24, 2026-12-17: days before the dragged day d keep their figures; day d and later show the purchase made on day d.)* | §5.5 |
| P8 | Can I afford it?: the verdict at today's left, +1 unit, most and most + 1 follows §6 | §6 |

## 2. Coverage

Scenarios hitting each coverage item in the 100,000 run are in §4.3, from `MONEY_COVERAGE=1`. Every rhythm, every entry method, every currency group, legacy budgets, partners, card sets and excess payments, D7/D10/D15/D18 answers, typos and Auckland are all hit thousands of times.

## 3. Triage run (5,000 scenarios + 500 in Auckland, cause sampling, failures saved)

| Property | Pass | Fail | Skip | Fail rate | First run (README audit) |
|---|---|---|---|---|---|
| P1 | 5,500 | 0 | 0 | 0% | 0% |
| P2 | 3,089 | 2,411 | 0 | 43.8% | 99.4% |
| P3 | 5,282 | 218 | 0 | 4.0% | 94.5% |
| P4 | 3,538 | 31 | 1,931 | 0.9% | 44.9% |
| P5 | 5,373 | 127 | 0 | 2.3% | (high) |
| P6 | 5,416 | 1 | 83 | 0.02% | – |
| P7 | 5,500 | 0 | 0 | 0% | high |
| P8 | 4,916 | 584 | 0 | 10.6% | high |

- **Wall time:** 641 s for New York plus 402 s for Auckland, on 10 threads, with shrinking, cause tags and saving.
- **Saved:** 60 new shrunk failures went into `tests/money/found/`; there are 235 files in all. The replay shows 173 fixed and 62 still failing; those are todos that name their cause.
- **Fixed after the run:** the leading cause of P2's `Exp` failures (pay linked two weeks early, F20).

## 4. The 100,000-scenario run

**Command:**

```
MONEY_SCENARIOS=100000 MONEY_COVERAGE=1 MONEY_REPORT_JSON=… node --no-warnings --import ./tests/ts-loader.mjs --test tests/moneyProperties.test.mts
```

- **Seed:** 20261216.
- **Scenarios:** indices 0–99,999 in America/New_York, plus indices 0–9,999 again in Pacific/Auckland (110,000 in all).
- **Threads:** 10 worker threads, interleaved shards.
- **Code:** the final code of this run, including F20.

### 4.1 Results

| Property | Pass | Fail | Skip | Fail rate | Checks | CPU (summed) |
|---|---|---|---|---|---|---|
| P1 model self-check | 110,000 | **0** | 0 | 0% | 13,457,754 | 2,876 s |
| P2 app vs model, exact | 62,685 | 47,315 | 0 | 43.0% | 32,312,416 | 35,516 s |
| P3 app-only invariants | 105,443 | 4,557 | 0 | 4.1% | 13,087,908 | 128,370 s |
| P4 sustainability (feasible) | 70,901 | 750 | 38,349 | 1.0% | 4,569,670 | 10,406 s |
| P5 infeasible: shortfall shown | 107,082 | 2,918 | 0 | 2.7% | 1,183,722 | 1,299 s |
| P6 entry-method equivalence | 108,361 | 11 | 1,628 | 0.01% | 3,357,328 | 172,840 s |
| P7 graph = entering the spend | 110,000 | **0** | 0 | 0% | 5,218,059 | 12,708 s |
| P8 Can I afford it? verdicts | 97,477 | 12,523 | 0 | 11.4% | 598,453 | 1,133 s |

The harness had no crashes, and both time zones were applied.

**Failing scenarios per sub-check:**
- **P2:**
  - A 39,900; cash 36,860; L 36,046; R 27,648; B 26,822; most 25,353; Short 21,699;
  - LB 9,001; S 8,807; C 7,899; runOut 6,986; SaveHeld 6,490; SaveNow 6,092; Rcv 5,395; Due 4,466; DueBeforeP 4,189;
  - Exp 1,475; Ahead 508; P 138; H 110; SaveM 47.
- **P3:** cardPayL 2,961 (class C: MR-33 against the model's D15); todayLeft 1,013; tickL 303; balanceB 303; checkM 28; checkH 25; addThenDelete 17.
- **P4:** B 740, committed 12.
- **P5:** noShortfall 2,918; todayPositive 1,935.
- **P6:** partner 11, applePay 10.
- **P8:** most + 1: 7,996; most: 4,784; todayLeft + 1: 1,535; todayLeft: 910.

Every class is described in §5. The rates match the 5,000-scenario triage run (§3) to within 1 point, so no new class appears at 100,000.

### 4.1a The 500-scenario run with the main time zone in Pacific/Auckland

The command was `MONEY_TZ=Pacific/Auckland MONEY_SCENARIOS=500`: 500 scenarios plus the 50-scenario shard, all in Auckland. It took 60 s.

| Property | Pass | Fail | Skip |
|---|---|---|---|
| P1 | 550 | 0 | 0 |
| P2 | 333 | 217 | 0 |
| P3 | 530 | 20 | 0 |
| P4 | 344 | 4 | 202 |
| P5 | 539 | 11 | 0 |
| P6 | 544 | 0 | 6 |
| P7 | 550 | 0 | 0 |
| P8 | 506 | 44 | 0 |

The rates are the same as in New York, so no class depends on the time zone. Entries keep their local day (MR-59).

### 4.2 Performance

| Measure | Value |
|---|---|
| Wall time | 35,940 s for New York, then 782 s for Auckland. Started 23:42, ended 09:54 (10 h 12 min), but the machine slept and ran on low battery for about 6 hours of that. The active time on 10 threads was about 3 h 40 min |
| Per scenario, per core | 3,580 ms (all 8 properties, with shrinking of the reported examples) |
| CPU per property | P6 172,840 s; P3 128,370 s; P2 35,516 s; P7 12,708 s; P4 10,406 s; P1 2,876 s; P5 1,299 s; P8 1,133 s |
| `npm test` (789 tests, including the 330-scenario property run and 235 found replays) | about 82 s |
| 5,000-scenario triage with shrinking and saving | 641 s + 402 s |

The task estimated about 35 minutes. That figure came from the first framework run, where most checks failed early. Now most properties run every check to the end, and P6 and P3 (every probe and every entry method) are the cost. Sharding by worker threads is in place; more cores, or `MONEY_SHARDS`, scale it.

### 4.3 Coverage (scenarios, of 110,000)

| Item | Scenarios |
|---|---|
| `applePay:acrossDays` | 68473 |
| `autoOnlyMonth` | 11603 |
| `autoOnlyMonth:noBalance` | 8041 |
| `autoOnlyMonth:thenBalance` | 3562 |
| `balanceTypo` | 26789 |
| `balanceTypo:fixedLater` | 26786 |
| `card:enteredAfterSetDatedBefore` | 2725 |
| `cardExcessIs:credit` | 11993 |
| `cardExcessIs:olderBalance` | 10793 |
| `confirmIncome` | 36380 |
| `confirmIncome:late` | 6784 |
| `confirmIncome:otherAmount` | 6014 |
| `d7:answeredNo` | 27135 |
| `d7:answeredYes` | 61037 |
| `d7:asked` | 63414 |
| `d7:unanswered` | 26634 |
| `dd:arrivedOtherAmount` | 11327 |
| `dd:missingNoSkip` | 7167 |
| `dd:skipped` | 7279 |
| `dd:tickedByHand` | 17095 |
| `dd:tickedOtherAmount` | 6130 |
| `dd:withBalance` | 50926 |
| `delete:cardPayment` | 8978 |
| `delete:cardSpend` | 8969 |
| `delete:income` | 28948 |
| `delete:moveToSavings` | 26143 |
| `delete:refund` | 26171 |
| `delete:setGoal` | 27996 |
| `delete:spend` | 77827 |
| `delete:takeFromSavings` | 16382 |
| `delete:tickBill` | 19204 |
| `delete:tickPay` | 21851 |
| `delete:updateBalance` | 36070 |
| `editTemplate:amount` | 9650 |
| `editTemplate:day` | 4111 |
| `incomeEnteredAhead` | 45164 |
| `laterDated:cardPayment` | 12302 |
| `laterDated:cardSpend` | 21399 |
| `laterDated:moveToSavings` | 22361 |
| `laterDated:payRest` | 2123 |
| `laterDated:refund` | 12184 |
| `laterDated:spend` | 65551 |
| `laterDated:takeFromSavings` | 13961 |
| `laterDated:tickBill` | 20966 |
| `legacy:movesBeforeUpdate` | 11839 |
| `legacy:updateInHorizon` | 12256 |
| `legacy:wholeHorizon` | 4212 |
| `parsedRounding` | 75308 |
| `parsedRounding:3decimals` | 27634 |
| `partner:conflictAnswered` | 11126 |
| `partner:daysLate` | 92058 |
| `partner:duplicateDifferent` | 15944 |
| `partner:duplicateSame` | 20903 |
| `pay:3sources` | 6883 |
| `payRest` | 17552 |
| `reimport:later` | 29577 |
| `reimport:within2min` | 30132 |
| `setSavings:0` | 6128 |
| `setSavings:amount` | 4649 |
| `takeFromSavings` | 66739 |


## 5. What still fails, and why

Each class below is backed by shrunk examples (seed 20261216; indices given). No class is an unexplained difference.

*Rules stage, 2026-12-17:* classes A, B, C, E and H are now settled by the user's decisions D19, D20, D21, D22 and D23 (README §8.4); classes D, F and G are answered in README §8.5, with PROPOSED rules P-1, P-2 and P-3 awaiting the user. The table below is the state before those decisions.

| Class | Main fields | What differs | Decision / status |
|---|---|---|---|
| **A. Pay due on a balance's own day, ticked after the balance** (D6 against D7) | B, L, A, R, most, P8 | The app takes a tick made later the same day as new money: D6 asked about pay due today when the balance was given. The model treats it as ambiguous, with the cautious default that it is already in the balance. Examples: #50, #202. | **Needs your decision.** README "D7 for ticks" says "due before the balance's moment". Is an occurrence due on the balance's own day before it? An app rule that treats it as ambiguous was tried; it breaks the approved allowance test (`allowanceD13`: balance at 7:00, pay ticked later that day). |
| **B. §10 legacy months** | LB, S, A, Short | (1) The bridge LB: the model counts legacy savings including jar moves; the app counts the leftover only, since the old version did not count jar money as cash. (2) The app nets legacy months together; the model splits each month (positive v to S, negative to R). Example: #50. | **Needs your decision** on what "as the app counted them before" covers. Two other legacy points (unpaid bills, untracked months) were settled by §10's "no figure changes" and both models were aligned (§6). |
| **C. D15 with a refund already on the card** (MR-33) | C, L, P3 cardPayL | The active MR-33 test measures a payment's excess against charges, so a refund stays a credit. The model measures it against what is owed after the refund, so the refund is used up and the extra is older debt. Examples: P3 #63, regressions4 MR-33. | **Needs your decision.** README D15's cautious reading against bugs.md MR-33's fix. |
| **D. Card order within a day for entries typed for another day** | C, L | A card payment typed for a later day, or a purchase typed later for an earlier day, has no time of day in the app. The app puts a payment at the end of its day and a purchase at the start. The model has the real minute. Examples: #244, #350. | Known limit of a day-level app. The model's exact minutes cannot be known by the app. |
| **E. Deleting an entry dated before a balance** | B, L, A | The app stores a correction as a difference, so deleting an older entry after the balance changes B. D7 says the typed balance is right at its moment. Example: #93. | **Open app gap** (MR-25 family). The fix is to work out each correction from its typed balance when it is read. That is a redesign of how corrections are stored, not done here. |
| **F. D7 money date of a late tick after a balance** | R (L, B, A equal) | A tick made after a balance for an earlier month's occurrence counts in the month it was entered (app) or on the occurrence's due day (model). Only the R/L split differs. Example: #160. | Interpretation of "uses the occurrence's due day as the money-moved date". Low impact. |
| **G. Card purchases entered by Quick add for a later day; Apple Pay typed twice; misc. typed ticks of an already settled occurrence** | Due, Rcv, Exp | Small residual D10/D11 matching differences: which occurrence a typed duplicate links to. | Each is the app's D10 rule at work (link only on full evidence). |
| **H. P4 / P5 residue** | P4 B (31), P5 (127) | Mostly classes A and B (a legacy bridge or a same-day pay counted as cash), plus 2 known horizon cases: weekly or biweekly pay with a monthly bill larger than the pay before H (E3's NEEDS 5). | Horizon length: **your decision** (E3 suggests H at least one month past P). |
| **I. P8 verdicts** | most / most + 1 | They follow from A and L above. A same-day pay tick (class A) moves most. | As A–C. |

## 6. Model changes in this run (README basis and hand checks)

| Change | Files | Basis | Hand check |
|---|---|---|---|
| Card "set" and D7: a payment or refund to the card entered after a set is already in it, unless answered no | model2 | ruling "card set and D7"; FW NEEDS 1 | FW #692, #1290, #2574 |
| An automatic item on a balance's own day: a deposit is in, a bill not yet out | model2 | D6/D7 cautious reading; FW NEEDS 2c | as model.ts |
| Ended legacy month: a bill left unpaid counts as spent there, and D8 starts at rolloverFrom | model, model2 | §10 "keep the legacy rule", "every existing Savings figure stays exactly as the user sees it now" | #50: savings 187.57 kept |
| Ended legacy month with nothing entered adds nothing | model, model2 | same | #36: ¥350,289 kept |

**Oracle agreement after the changes:** 0 disagreements at 500 and at 3,000.

**Known model2 errors on other seeds** (FW NEEDS 2a, b, d, e, f) are not fixed. They do not occur on the default seed:
- D7 answers on partners' ticks;
- take-out refusal judged past the reading moment;
- ticks of occurrences an edit removed;
- two crashes;
- a second D15 answer.

## 7. Remaining risks

- **MR-64 (partial):** a bill settled lower is not yet new money from its day.
- **Correction as a difference (class E):** deleting or editing an entry dated before a balance moves B.
- **Repeating items store their start as a moment:** a template's day can shift on a phone in another time zone. MR-59 covered entries only.
- **D7 for card payments** dated before a balance (W NEEDS 4) is not asked. Applying it needs the card figure inside the balance check first.
- **The app linking Apple Pay imports on arrival** (`ImportLinker`) runs on whichever phone sees the import first. It is idempotent per entry, but two phones may each write the same link.
- **Deploys needed:**
  - Firebase rules: `budgetPlan/rolloverFrom`, `budgetPlan/currency`, `transactions/…/savedAt` (server time, never in the future), `localDate`. Until they are deployed:
    - every budget stays on the legacy rule (§10) and the currency stays per phone, because those plan writes are refused harmlessly;
    - `savedAt` passes the existing `$other` rule, so entries save either way.
  - Functions: Apple Pay dedupe by purchase time, `purchasedAt`, the `day` in the ask link, and the AI amount decimals.
- **Emulator rule tests** were added (`tests/rules/rules.emulator.mjs`) but not run here (they need the Firebase emulator).

### 7.1 Unresolved assumptions

- **MR-28:** the regression test assumes the rule before D3 (L 3,000). Under D3 a new budget gives L 3,800, and a legacy budget gives 3,000. Proven both ways.
- **Classes A, B, C and F in §5.**
- **"First day of use"** is taken from entries only. A template alone does not count, so a pay set up today for a budget kept before (MR-50) still waits.
- **A balance being given counts as a use of the budget.** At setup, what came before is history even without Setup's ticks.

## 8. Changes to older tests

[test-changes.md](test-changes.md) has every row: 59 rows over 16 files. By decision:
- D2 and D13, the spread across deadlines: about 14 rows, mostly `rollover.test.mts` and `regressions.test.mts`;
- D8: 3;
- D15 / MR-29 and the card-set rulings: 6;
- README §6 / MR-40 and MR-23: 3;
- §5.5 / MR-21: 2;
- §2.1 / MR-37: 1;
- §2.2 / MR-59: 1;
- §10: 1;
- the setup-history ruling: 2;
- D7 for Apple Pay time: 1;
- the framework's P3 and P7 checks: 3;
- D3 / MR-28: 1 (todo, unchanged).

No expected value of a regression test was changed.

## 9. Translations needing review

This run added **no new on-screen text**. The integrator's UI changes reuse existing keys. Strings added by earlier stages in all 10 locales, with the non-English ones **unreviewed**:
- `add_transaction.amount_varies`
- `common.yes`, `common.no`
- `home.in_balance_question`, `home.is_this_bill`
- `home.catch_up_undo_over`, `home.catch_up_undo_short`
- `how.runs_out`
- `notify.bill_overdue`, `notify.bill_overdue_title`, `notify.short_until`
- `savings.set_title`, `savings.set_desc`, `savings.set_confirm`, `savings.this_month_of`
- `spent.planned`
- `export.transfers`, `export.net`
- `cell.short`

## 10. Needs your decision

1. **§10 migration** (README §10, "Needs your confirmation before release"):
   - freeze the past with `rolloverFrom` set at first run;
   - the legacy savings count as cash until the first payday after it (LB);
   - D3 applies from then on.
   - The rules for `rolloverFrom` must be deployed first, or every budget stays legacy.
   - Also class B in §5: what "as the app counted them before" covers (jar moves in LB; netting legacy months).
2. **MR-28's test:** keep it as todo, or change its last line to 3,800 (D3).
3. **D6/D7 for pay due on the balance's own day** (class A).
4. **D15 with a refund already on the card** (class C): MR-33's credit, or the cautious older-balance reading.
5. **The horizon H** for weekly or biweekly pay with a monthly bill larger than the pay before H.
6. **Correction storage** (class E): store the typed balance and work out the difference when it is read. This is a redesign; your call.
