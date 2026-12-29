# Customer-outcome audit

[← Money rules](README.md) · [Validation report](validation-report.md) · [Fix log](fixlog-R2-customer-audit.md)

**Date:** 2026-12-17. **Stage:** customer-audit (independent). **Branch:** `calculation-running-fixes`, working tree; nothing committed or deployed. **Code audited:** a frozen copy of `src/` and `tests/money/` taken at 19:06 HST (fingerprint `7d9a07b0…`, §2), so other stages' later edits are not in these numbers.

## 0. In plain words

The audit simulated **1,200 customers** using Budget Geek exactly as intended: 500 for 12 months, 400 for 24 and 300 for 36. That is **803,957 customer-days** in New York, Honolulu, Auckland and UTC, in 8 currencies with 0, 2 and 3 decimals; 290 of the budgets (24%) are infeasible. Every day each customer read the app and spent exactly what Today showed. Their money was tracked by an independent ledger written from the rules page.

**What held everywhere (no failure at all):**
- The app's bank figure and card figure matched real money to the minor unit on every one of those days, at every month end and across every month turn and migration. No money was created or destroyed, and no rounding drift built up over 36 months.
- Following Today never overdrew a feasible customer's bank.
- Today was never above "until payday" (A) or "this month" (L).
- Checks M and H held exactly.
- "Can I afford it?" always matched.
- How Today's lines always added up.
- Dragging a day on the graph never moved an earlier day (your graph bug stays fixed), and the graph's figure for tomorrow came true every time the day went as scheduled.

**What is wrong in the app (5 bugs, each with a failing test waiting for its fix):**
- **B2.** How Today contradicts Today for anyone with no regular paycheck (104 customers, every day).
- **B1.** A card balance confirmed at setup is counted as spent on day one (183 customers exposed).
- **B3.** An autopay bill due on the setup day, if the "already in this balance?" question is left open, stays "due" for ever (18 customers).
- **B4.** A later balance can silently move a late paycheck into the next month and wipe that month's saving (2 customers).
- **B5.** The deeper of two shortfalls is not shown (2 customers).

**What needs your decision (the app follows its reading of the rules, but the outcome is questionable):**
- **Q1, the biggest.** At 59% of month ends with a goal, the saving the Savings screen showed as "held" was not what the month kept. The difference quietly became spendable, and occasionally it went the other way.
- **Q3.** A paycheck or bill ticked late counts in the day it was ticked (app) or its own day (both models). It decides which month keeps the saving. Every case where the app showed more to spend than the auditor's own cash projection (C4, C5: 44 customers) comes from this one question, apart from 1 B4 customer.
- **Q2.** People with irregular income got no daily amount on 84% of their days.
- **Q5.** 68 of 153 existing customers are told they are "short" right after the update, because their old savings figure includes money their bills need.
- **Q4.** Small: which amount counts for a bill whose amount varies.

**The two reference calculators** disagreed 7,120 times, in 34 customers, all from one gap in model2.ts (weekly pay starting more than a week after setup). The app sides with model.ts in each, except a few fields where it also differs for one of its own causes above.

---

## 1. Method

### 1.1 What a simulated customer does

Each customer is a seeded persona (§3) who uses the app the way it is meant to be used, every day of a 12, 24 or 36-month life:

| Time | What happens | How the app is told |
|---|---|---|
| 06:00 | Pay arrives; autopay bills leave | Direct deposit and autopay count by themselves |
| 07:00 | Bills not on autopay are paid | Ticked on Plan at 07:10, or late (1-3 days, "late" personas), or entered 1-3 days ahead ("ahead" personas) |
| 07:06-07:30 | Sometimes: Update balance, typed from the real bank (every 7, 14 or 30 days) | With D19 answers for items due that day ("answer" personas), or first without and answered at the next open ("later" personas) |
| 07:35-07:45 | One-off income (gigs, gifts) arrives and is entered; sometimes a take-out from savings; goal changes | Manual, Quick add, receipt or partner entry |
| **08:00** | **The customer opens the app and reads Today, How Today, Plan, Card, Savings and the graph** | The app's own functions (`toApp.ts`: `appTodayAmount`, `appNumbersAt`, `appTriedSpend`, `explainToday`) |
| 08:01 | **Spends exactly Today's amount** (variant "zero": nothing; variant "over": sometimes a seeded amount more), split between card and bank, by manual entry, Quick add, receipt, Apple Pay (imported 1-90 minutes later) or the partner's phone; sometimes moves part of it into savings | As each entry method saves it |
| 08:15 | The graph's figure for tomorrow is recorded (every third day) | |
| 09:00 | On the card's payment day: pays the card (in full; in full plus an extra; or half) | Card screen; D21 answer "credit" or none |
| 10:00 | Sometimes a refund of a recent purchase, back where it was paid | Refund entry |
| 23:59 | Day end: the auditor's ledger is checked | |

Legacy customers start on the released app on Sep 1, Oct 1 or Nov 1 2026, spend a fixed planned amount (the released app cannot be run), and are migrated in late December 2026 (`migratedAt`, README §10); every check starts at the migration. Some customers have the migration steps run again later by "another phone" (`migrationRuns`).

The scenario the app is driven with is recorded event by event in the framework's contract (`types.ts`), so every customer's history can be replayed, shrunk and handed to the reference models.

### 1.2 The auditor's own ledger

Written from README §2.3, §3, §4.2 and §10.3 only, in integer minor units, without reading `model.ts`, `model2.ts` or `src/` (`tests/money/customer.ts`, "own ledger"):

- **Real bank**: opening balance + every real money movement at the moment it happened.
- **Informed bank** (what the app can know, README D22 with truthful answers): the last typed balance, plus every entry known by now whose money moved after it. This is the figure compared with the app's B.
- **Card owed**: purchases − refunds − payments + the verified opening debt (D17). Below 0 is a card credit (D21).
- **Protected savings S**: legacy V⁺ + Moved_legacy (§10.3) + Σ kept(m) over finished months, with kept(m) = min(SaveM(m), max(result(m), 0)), SaveM(m) = min(goal, pay + income of m), result(m) = income received − spending − bills paid − card purchases + refunds − older card debt (§3), + moves − take-outs.
- **Own projection** (README §4.2's window, pure cash): cash(t) = informed bank − max(card, 0) − max(S, 0) + scheduled pay after today − unpaid bills (overdue included) up to t, for every day from today to Cap = max(P ⊕ 1 month, today ⊕ 13 months − 1 day). It holds no saving shares, so the app's A must never be above its minimum.
- **Feasibility** (truth, decided once per customer): with no discretionary spending, scheduled pay (irregular earners: their average income) covers every bill on its day from the first day to 13 months past the end, with the monthly goal reserved at each month end.

### 1.3 The checks, and what each counts

| Check | Rule checked | Unit (denominator) |
|---|---|---|
| **C1** feasible obligations covered | Feasible budget, customer following the allowance ("exact" or "zero"): at every day's end the real bank covers the card and protected savings (`dayEndCovered`) and is never below 0 (`neverOverdrawn`) | customer-days of feasible, non-overspending customers |
| **C2** protected savings protected | S never falls except by a take-out (or a change to a finished month the own ledger makes too) (`noSilentFall`, per read); the saving Savings showed as held at a month's close is what the month keeps (`heldSavingKept`, per month end with a goal) | customer-days; month ends with a goal |
| **C3** conservation | App B = informed bank, app C = own card, app S = own S at every read; over each month ΔB(app) = Σ informed movements; across each month turn B, C and S change only by what the rules say | customer-days; month ends |
| **C4** no future income early | A ≤ own lowest cash in the window (`AwithinOwnWindow`); Today ≤ max(A, 0), ≤ max(L, 0), ≤ max(own lowest cash, 0); and (feasible, following) the real bank covers card + S + bills before the next payday at every day's end | customer-days |
| **C5** shortfalls detected | When the own projection goes below 0 anywhere in the window, the app shows a shortfall that same day (short / over / A < 0) | customer-days with a foreseeable shortfall |
| **C6** sustainability | Feasible and following: no day with no amount while the own lowest cash is above one month's goal (`zeroWhileMoneyFree`). Report only: days with no amount, money not spendable on the eve of each payday | customer-days of feasible, non-overspending customers |
| **C7** explainability | Checks M and H = 0 exactly; most = max(0, min(L, A)); How Today's lines add up to its total, the total is min(A, L), no unexplained line, "In your bank" = informed bank, the card and savings lines = own figures, the day block adds up to Today; the graph's first point = Today; dragging a later day never moves an earlier one (D24); the graph's point for tomorrow = tomorrow's Today when the day goes as scheduled; every field of the app = model.ts at sampled moments (every 7th day and every month end) | per read, per field |
| **C8** no rounding drift | App B, C, S = own at every month end, per currency group (0, 2, 3 decimals) | month ends |
| **C9** infeasible budgets told clearly | While a shortfall is foreseeable: no positive Today, Short ≥ own shortfall, a run-out day is given; the text key shown is recorded; an unmeetable goal is shown as behind ("This month: X of Goal" below Goal) | customer-days with a foreseeable shortfall; month ends |

Every failure records its signed error in minor units (app or outcome minus the independent figure), and whether it **overstates** spendable money (more shown spendable, or an obligation or savings understated), **understates** it, or neither (a count, a date, a sum that does not add up). Errors are converted to US dollars with each persona's rate only for the max / median / p95 columns.

The two reference calculators (`model.ts`, `model2.ts`) are compared with each other at the same sampled moments, on every field, and every disagreement is reported (§6), even when the app agrees with one of them.

---

## 2. Runs, seeds and code

| Run | Seed | Customers (index) | Lives | Zones | Result folder |
|---|---|---|---|---|---|
| **Main** | 20261217 | 1,200 (#0-1199) | 500 x 12, 400 x 24, 300 x 36 months | 4 New York, 2 each Honolulu, Auckland, UTC (by index mod 10) | `/private/tmp/claude-501/s/765621734997/scratchpad/cust/full1` (`c<index>.json`, `summary.json`, `causes.json`, `tables.md`, `classify.mts`) |
| Fresh independent seed | 20261218 | 100 (#0-99) | 12 months | same | `/private/tmp/claude-501/s/765621734997/scratchpad/cust/fresh1` |
| Pilots (harness shake-out, superseded) | 20261217 | 110, 60 | 12-36 months | same | `…/cust/pilot`, `…/cust/pilot2` |

- **Code:** a frozen copy of the working tree's `src/` and `tests/` (`…/cust/frozen1`), sha1 of `src/services/*.ts src/utils/*.ts tests/money/*.ts` = `7d9a07b041eb5f10ea8a3ee1420e87cc95f3615c`, taken 19:06 HST.
- **Time:** the main run took 19:06-21:14 HST on 10 processes, 68,814 CPU-seconds. That is 18 s per 12-month life, 55 s per 24-month life and 126 s per 36-month life (with the machine shared with other stages).
- **Fresh seed:** the same causes (B1, B2, Q1, Q3, Q4, Q5) and no unexplained failure. B3-B5 are rare and did not occur in its 100 customers.
- **Commands** (from `money-pilot/`):
  - one shard: `CUSTOMER_TZ=Pacific/Honolulu CUSTOMER_SHARD=0/2 CUSTOMER_FROM=0 CUSTOMER_COUNT=1200 CUSTOMER_SEED=20261217 CUSTOMER_RUN_DIR=<dir> node --no-warnings --import ./tests/ts-loader.mjs --test --test-timeout=0 tests/customerOutcomes.test.mts`
  - all 10 shards: `…/cust/launchf.sh <dir> 0 1200 20261217`
  - report: `CUSTOMER_REPORT=<dir> node … --test tests/customerOutcomes.test.mts`
  - root causes: `node --import ./tests/ts-loader.mjs <dir>/classify.mts <dir>`
- A restarted run skips finished customers. In `npm test` the file runs 4 customers for 40 days (about 2 s).

## 3. Personas and coverage

- **months**: 12 500, 24 400, 36 300
- **tz**: America/New_York 480, Pacific/Honolulu 240, Pacific/Auckland 240, UTC 240
- **digits**: 2-decimal 500, 3-decimal 392, 0-decimal 308
- **currency**: USD 355, JPY 239, KWD 230, BHD 102, EUR 99, KRW 69, OMR 60, GBP 46
- **payStyle**: monthly 298, biweekly 269, twiceMonthly 204, weekly 185, several 140, irregular 104
- **kind**: feasible 827, infeasibleCash 156, infeasibleGoal 113, irregular 104
- **feasibleTruth**: feasible 910, cash-infeasible 175, goal-infeasible 115
- **spend**: exact 718, over 308, zero 174
- **entry**: onTime 597, late 265, mixed 169, ahead 169
- **sameDay**: answer 891, later 309
- **legacy**: new 1047, legacy (migrated) 153
- **card**: card 706, no card 494
- **partner**: alone 850, shared budget 350

- Infeasible in truth: 290 of 1,200 (24.2%): 175 with too little cash at some deadline, 115 with a goal that cannot be met. Another 104 customers are irregular earners. Their shortfalls are foreseeable on the known schedule (no future pay is counted), and 62 of them are feasible on their average income.
- Features exercised:
  - every pay rhythm (weekly, biweekly, twice-monthly including the 30th/31st collision, monthly including the 29th-31st, several sources, irregular);
  - fixed, varying and yearly / quarterly bills, on autopay and by hand;
  - card purchases, full, over-full and half payments, card credits with and without the D21 answer, refunds to the card and to the bank;
  - Apple Pay imports (delayed 1-90 minutes), Quick add and receipts (with sub-unit parsed amounts), partners' entries (shared budget);
  - savings goals, goal changes, moves into savings and explicit take-outs;
  - typed balances with D19 answers given at once or at the next open;
  - entries late by 1-3 days, bills entered ahead, add-then-delete typos;
  - legacy customers migrated in December 2026, and migration steps re-run by another phone.

## 4. Results

Units: the denominator of each sub-check is in the table. "Customers failing / checked" counts customers with at least one failure of that sub-check, over customers where it was checked.

### 4.1 Denominators

| Unit | Count |
|---|---|
| customers | 1,200 |
| customerDays | 803,957 |
| simulatedDays | 817,001 |
| events | 853,253 |
| monthEnds | 26,400 |
| modelMoments | 142,000 |
| oracleFieldComparisons | 3,124,000 |

### 4.2 Per check

| Check | Checks made | Failed | Customers failing / checked | Overstate | Understate | Neither | Max (USD) | Median (USD) | p95 (USD) |
|---|---|---|---|---|---|---|---|---|---|
| C1 | 905,538 | 1,174 | 97 / 679 | 1,174 | 0 | 0 | 4,445.08 | 463.04 | 2,357.77 |
| C2 | 819,389 | 9,819 | 630 / 1200 | 9,819 | 0 | 0 | 3,779.86 | 318.61 | 963.76 |
| C3 | 2,516,148 | 25,624 | 72 / 1200 | 13,126 | 12,498 | 0 | 6,056.93 | 77.68 | 1,460.70 |
| C4 | 3,130,931 | 9,676 | 134 / 1200 | 9,676 | 0 | 0 | 5,873.39 | 247.48 | 3,854.41 |
| C5 | 161,993 | 448 | 19 / 592 | 448 | 0 | 0 | 1,402.59 | 118.35 | 590.53 |
| C6 | 942,909 | 180 | 89 / 679 | 0 | 180 | 0 | 7,702.61 | 550.81 | 6,386.35 |
| C7 | 13,631,439 | 126,912 | 458 / 1200 | 91,738 | 26,614 | 8,560 | 40,951.01 | 14,211.73 | 32,151.82 |
| C8 | 79,200 | 782 | 68 / 1200 | 404 | 378 | 0 | 6,056.93 | 77.68 | 1,460.70 |
| C9 | 488,441 | 2,199 | 47 / 677 | 1,649 | 0 | 550 | 2,502.08 | 50.30 | 484.36 |

All checks together: **176,814 failed checks**.
- **128,034 overstate** spendable money (69,436 of them are B2's How Today total, on 104 customers' days).
- **39,670 understate** it.
- **9,110 are neither** (a date or a count).

### 4.3 Per sub-check

| Sub-check | Checks made | Failed | Customers failing / checked | Over | Under | Neither | Max (USD) | Median (USD) | p95 (USD) |
|---|---|---|---|---|---|---|---|---|---|
| C1:dayEndCovered | 452,769 | 1,174 | 97 / 679 | 1,174 | 0 | 0 | 4,445.08 | 463.04 | 2,357.77 |
| C1:neverOverdrawn | 452,769 | 0 | 0 / 679 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C2:heldSavingKept | 16,632 | 9,816 | 630 / 755 | 9,816 | 0 | 0 | 3,779.86 | 318.61 | 963.76 |
| C2:noSilentFall | 802,757 | 3 | 2 / 1200 | 3 | 0 | 0 | 2,021.64 | 1,712.42 | 2,021.64 |
| C3:B | 803,957 | 0 | 0 / 1200 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C3:C | 803,957 | 0 | 0 / 1200 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C3:monthDelta | 25,200 | 0 | 0 / 1200 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C3:monthTurnB | 26,359 | 0 | 0 / 1200 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C3:monthTurnC | 26,359 | 0 | 0 / 1200 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C3:monthTurnS | 26,359 | 790 | 61 / 1200 | 394 | 396 | 0 | 6,056.93 | 58.74 | 1,460.70 |
| C3:S | 803,957 | 24,834 | 71 / 1200 | 12,732 | 12,102 | 0 | 6,056.93 | 77.68 | 1,460.70 |
| C4:AwithinOwnWindow | 803,957 | 7,313 | 44 / 1200 | 7,313 | 0 | 0 | 5,873.39 | 207.94 | 4,680.35 |
| C4:billsBeforeNextPay | 452,769 | 1,896 | 103 / 679 | 1,896 | 0 | 0 | 4,445.08 | 489.63 | 2,124.01 |
| C4:todayWithinA | 624,735 | 0 | 0 / 1015 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C4:todayWithinL | 624,735 | 0 | 0 / 1015 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C4:todayWithinOwnCash | 624,735 | 467 | 24 / 1015 | 467 | 0 | 0 | 236.35 | 51.56 | 106.17 |
| C5:shownWhenForeseeable | 161,993 | 448 | 19 / 592 | 448 | 0 | 0 | 1,402.59 | 118.35 | 590.53 |
| C6:days | 452,769 | 0 | 0 / 679 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C6:zeroDays | 37,371 | 0 | 0 / 306 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C6:zeroWhileMoneyFree | 452,769 | 180 | 89 / 679 | 0 | 180 | 0 | 7,702.61 | 550.81 | 6,386.35 |
| C7:appVsModel:A | 142,000 | 8,066 | 321 / 1200 | 3,499 | 4,567 | 0 | 6,056.93 | 45.31 | 1,101.26 |
| C7:appVsModel:Ahead | 142,000 | 166 | 35 / 1200 | 91 | 75 | 0 | 354.76 | 10.98 | 61.95 |
| C7:appVsModel:B | 142,000 | 0 | 0 / 1200 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C7:appVsModel:C | 142,000 | 0 | 0 / 1200 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C7:appVsModel:cash | 142,000 | 8,303 | 326 / 1200 | 0 | 0 | 8,303 | 0.00 | 0.00 | 0.00 |
| C7:appVsModel:Due | 142,000 | 2,183 | 180 / 1200 | 495 | 1,688 | 0 | 2,080.66 | 147.38 | 1,586.17 |
| C7:appVsModel:DueBeforeP | 142,000 | 2,405 | 178 / 1200 | 599 | 1,806 | 0 | 2,080.66 | 92.27 | 1,586.17 |
| C7:appVsModel:Exp | 142,000 | 0 | 0 / 1200 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C7:appVsModel:H | 142,000 | 0 | 0 / 1200 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C7:appVsModel:L | 142,000 | 5,295 | 228 / 1200 | 2,140 | 3,155 | 0 | 6,056.93 | 149.98 | 1,586.17 |
| C7:appVsModel:LB | 142,000 | 0 | 0 / 1200 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C7:appVsModel:most | 142,000 | 6,409 | 277 / 1200 | 2,804 | 3,605 | 0 | 6,056.93 | 47.82 | 1,088.42 |
| C7:appVsModel:P | 142,000 | 0 | 0 / 1200 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C7:appVsModel:R | 142,000 | 3,974 | 105 / 1200 | 1,991 | 1,983 | 0 | 6,506.76 | 180.87 | 2,202.52 |
| C7:appVsModel:Rcv | 142,000 | 735 | 64 / 1200 | 735 | 0 | 0 | 4,099.00 | 1,331.00 | 2,589.00 |
| C7:appVsModel:runOut | 142,000 | 257 | 40 / 1200 | 0 | 0 | 257 | 0.00 | 0.00 | 0.00 |
| C7:appVsModel:S | 142,000 | 3,247 | 56 / 1200 | 1,657 | 1,590 | 0 | 6,056.93 | 134.57 | 2,022.74 |
| C7:appVsModel:SaveHeld | 142,000 | 3,235 | 172 / 1200 | 1,588 | 1,647 | 0 | 1,309.26 | 20.04 | 127.64 |
| C7:appVsModel:SaveM | 142,000 | 9 | 1 / 1200 | 0 | 9 | 0 | 1,014.00 | 1,014.00 | 1,014.00 |
| C7:appVsModel:SaveNow | 142,000 | 3,235 | 172 / 1200 | 1,588 | 1,647 | 0 | 1,309.26 | 20.04 | 127.64 |
| C7:appVsModel:Short | 142,000 | 848 | 87 / 1200 | 317 | 531 | 0 | 2,080.66 | 150.25 | 2,080.66 |
| C7:appVsModel:U | 142,000 | 0 | 0 / 1200 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C7:checkH | 803,957 | 0 | 0 / 1200 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C7:checkM | 803,957 | 0 | 0 / 1200 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C7:graphDragD24 | 84,401 | 0 | 0 / 1013 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C7:graphPredictsTomorrow | 122,860 | 0 | 0 / 1013 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C7:graphToday | 624,735 | 0 | 0 / 1015 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C7:howCard | 332,123 | 0 | 0 / 1012 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C7:howInBank | 388,691 | 0 | 0 / 1147 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C7:howLinesAddUp | 799,730 | 0 | 0 / 1198 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C7:howNoResidualLine | 3,186,710 | 0 | 0 / 1198 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C7:howSavings | 332,123 | 9,082 | 45 / 1012 | 4,771 | 4,311 | 0 | 2,380.67 | 58.01 | 704.88 |
| C7:howTodayAddsUp | 799,730 | 0 | 0 / 1198 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C7:howTodayIsToday | 624,735 | 0 | 0 / 1015 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C7:howTotalIsMinAL | 799,730 | 69,463 | 106 / 1198 | 69,463 | 0 | 0 | 40,951.01 | 24,034.80 | 34,970.56 |
| C7:most | 803,957 | 0 | 0 / 1200 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C8:B | 26,400 | 0 | 0 / 1200 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C8:C | 26,400 | 0 | 0 / 1200 | 0 | 0 | 0 | 0.00 | 0.00 | 0.00 |
| C8:S | 26,400 | 782 | 68 / 1200 | 404 | 378 | 0 | 6,056.93 | 77.68 | 1,460.70 |
| C9:goalBehindShown | 2,462 | 102 | 19 / 125 | 0 | 0 | 102 | 2,502.08 | 368.88 | 1,999.19 |
| C9:noPositiveWhileShort | 161,993 | 362 | 19 / 592 | 362 | 0 | 0 | 236.35 | 63.61 | 106.17 |
| C9:runOutDate | 161,993 | 448 | 19 / 592 | 0 | 0 | 448 | 0.00 | 0.00 | 0.00 |
| C9:shortAmount | 161,993 | 1,287 | 30 / 592 | 1,287 | 0 | 0 | 1,402.59 | 135.34 | 469.85 |

## 5. Root causes

Every failed check was attributed to one root cause (`classify.mts` in the run directory). The rules:

- check-specific signatures: C2 `heldSavingKept` and C9 `goalBehindShown` are the kept(m) rule (Q1); How Today's total is B2 or B5; a fall of S with no take-out is B4;
- the persona's own features: late or ahead entries, amount-varies bills, an unanswered automatic item at Setup, card debt confirmed at Setup, a legacy migration;
- the order of first failures: a consequence field (A, most, L, cash, Short, run-out, Ahead) is attributed to the primary difference that came first in the same customer.

Every customer whose failures matched no rule was investigated one by one and shrunk. Each found either a cause already listed or a new one, which was added. **No failure is left unexplained.** Each cause's smallest history is in `tests/money/customers-found/` with a permanent test in `tests/regressionsCustomers.test.mts`.

| Root cause | Failed checks | Customers | Overstate | Understate | Neither | Max (USD) | Median (USD) | p95 (USD) | Smallest example |
|---|---|---|---|---|---|---|---|---|---|
| B2 How Today shows L, not min(A, L), with no repeating pay | 69,436 | 104 | 69,436 | 0 | 0 | 40,951.01 | 24,034.80 | 34,970.56 | #124 C7:howTotalIsMinAL 2027-01-16 |
| Q3 late tick month | 64,495 | 124 | 37,049 | 24,313 | 3,133 | 6,506.76 | 83.99 | 1,460.70 | #14 C7:appVsModel:Rcv 2027-07-06 |
| Q4 amount-varies amounts | 21,028 | 261 | 8,208 | 8,346 | 4,474 | 2,384.67 | 12.46 | 91.66 | #103 C7:appVsModel:SaveNow 2027-01-31 |
| Q1 held vs kept saving | 10,062 | 630 | 9,960 | 0 | 102 | 3,779.86 | 313.13 | 961.63 | #10 C2:heldSavingKept 2027-04-01 |
| B3 setup item unanswered then ticked | 7,955 | 18 | 81 | 6,534 | 1,340 | 2,080.66 | 246.01 | 1,586.17 | #219 C7:appVsModel:Due 2027-02-23 |
| Q5 legacy savings above what the bank can spare | 2,227 | 68 | 2,227 | 0 | 0 | 4,445.08 | 642.52 | 2,606.61 | #176 C1:dayEndCovered 2026-12-17 |
| B4 a later balance moves a late tick's month | 1,400 | 2 | 970 | 369 | 61 | 2,380.67 | 16.33 | 2,380.67 | #88 C3:S 2027-10-02 |
| B1 card debt at setup counted as spent today | 83 | 82 | 0 | 83 | 0 | 7,702.61 | 3,674.76 | 7,123.45 | #132 C6:zeroWhileMoneyFree 2027-01-10 |
| V1 a varying bill came in above its schedule (not foreseeable) | 59 | 4 | 59 | 0 | 0 | 183.59 | 95.73 | 183.59 | #239 C4:billsBeforeNextPay 2028-02-01 |
| B5 deeper shortfall not shown when the month is also over | 27 | 2 | 27 | 0 | 0 | 104.40 | 8.86 | 104.40 | #3 C7:howTotalIsMinAL 2027-08-06 |
| H1 check threshold (future saving shares) | 25 | 2 | 0 | 25 | 0 | 904.68 | 326.64 | 904.68 | #254 C6:zeroWhileMoneyFree 2026-12-28 |
| Q2 irregular income (feasible only on average; gigs come after the 1st's bills) | 17 | 3 | 17 | 0 | 0 | 781.26 | 603.65 | 781.26 | #1156 C4:billsBeforeNextPay 2027-04-01 |

The over / under counts and the error percentiles of each cause are over every failed check attributed to it (consequence fields included). "Smallest example" is the shortest life that shows the cause; the shrunk histories are below.

| Test (`tests/regressionsCustomers.test.mts`) | Cause | Shrunk history (`tests/money/customers-found/`) | Kind | State now |
|---|---|---|---|---|
| CUST-1 | B1 | `CUST_cardSetAtSetupSpentToday.json` (#22: 1 event) | app bug | todo; fails with `REGRESSION_STRICT=1` |
| CUST-2 | B2 | `CUST_howTodayNoRepeatingPay.json` (#8: no events) | app bug | todo; fails strict |
| CUST-11 | B2 (A > 0) | `CUST_howTodayNoRepeatingPayPositive.json` (#3 shrunk) | app bug | todo; fails strict |
| CUST-3 | B3 | `CUST_setupAutopayUnansweredTicked.json` (#9: tick + answer) | app bug | todo; fails strict |
| CUST-10 | B4 | `CUST_balanceMovesLateTickMonth.json` (#88: 3 events) | app bug | todo; fails strict |
| CUST-12 | B5 | `CUST_howTodayDeeperShortfall.json` (#3, legacy) | app bug | todo; fails strict |
| CUST-9 | M1 (model2.ts) | `CUST_oracle_weeklyBeforeStart.json` (#161: no events) | reference model | todo; fails strict on model2.ts |
| CUST-4 | Q3 | `CUST_latePayTickNextMonth.json` (#14: 1 event) | pinned reading (app and models as they are) | passes |
| CUST-5 | Q4 (Due), closed 2026-12-24 | `CUST_variesAheadLower.json` (#34: 1 event) | asserted (all three agree) | passes |
| CUST-6 | Q4 (share cap), closed 2026-12-24 | `CUST_shareCapPaidAmounts.json` (#1: 4 events) | asserted (all three agree) | passes |
| CUST-7 | Q1 (held > kept) | `CUST_heldSavingNotKept.json` (#10: 5 events) | rule outcome | passes |
| CUST-8 | Q1 (kept > held) | `CUST_keptAboveHeld.json` (#13: 1 event) | rule outcome | passes |

Q2, Q5, V1 and H1 have no separate test: Q2 is README D23 point 5 / P-5, already tested; Q5 is §10.5 change 1 as designed; V1 is an unforeseeable real amount; H1 is a limitation of the audit's own check. Their examples are customers #1156, #176, #553 and #254 of the main run (`makePersona(20261217, index)` rebuilds each one exactly).

### 5.1 App bugs (the app breaks a README rule; both models and the auditor agree on the right figure)

**B1. Card debt confirmed at Setup is counted as today's spending** (CUST-1; README §3 ruling "a set above what the app knew is older card debt … not spending", D17, D21). Severity **medium**: wrong on the first day of every new customer who has card debt, and it understates.
- Smallest history: KWD; set up with 1,314.306 in the bank and pay every two weeks; the D17 question answered "213.672 owed". Today shows **−147.903, "Today's over"**, with "Spent today 213.672". A = 1,100.634 is correct and holds the debt already. The debt is taken a second time from the day's amount.
- Exposure: every new customer who confirms a card balance at Setup (183 in this run). C6 sees the 93 who are feasible and not overspending; 82 of them had no amount at all on day one, and the rest a smaller one.

**B2. How Today's total is L, not min(A, L), when there is no repeating pay** (CUST-2, CUST-11; README D4, D5, D23 point 5). Severity **high** for irregular earners: the screen that explains Today's number contradicts it on every day.
- Smallest history: USD, 2,080.04 in the bank, no repeating pay, Electric 85.26 twice a month. Today: **short 136.72 until Feb 1** (A = 2,080.04 − 26 × 85.26). How Today: **"Left to spend this month: 1,994.78"**.
- With A positive (CUST-11) the same: Today 187.02, How Today 2,384.52.
- Every irregular earner sees it, every day (104 customers, 69,436 customer-days).

**B3. An autopay bill due on the Setup day, left unanswered, stays due for ever** (CUST-3; README D19 points 4-5, D7). Severity **medium**: the bill is held twice, and Plan shows a paid bill as unpaid, which invites paying it again.
- Smallest history: GBP; Rent 672.19 on autopay, due on the Setup day and already taken that morning; Setup's D19 question left open. Next day the customer ticks Rent on Plan and says it was already in the balance.
- README: paid, inside the opening balance: Due 0, L 2,290.87. App: Due 672.19, L 1,618.68, A 672.19 lower, for the rest of the life. The month's result also comes out 672.19 too high, so too much is kept as savings at month end (customer #9: S 64.09 above the rules).
- Why: the Plan circle of an autopay bill saves nothing (it offers to switch autopay off), and D19 point 4's "asked again each time the app opens" is not built.
- Not affected: direct-deposit pay ticked the same way, and varying bills ticked at another amount (typed with the bill's name, D10 links them). 18 (#9, #217, #219, #223, #243, #349, #457, …) customers.

**B4. A later Update balance moves a late paycheck tick into another month, and protected savings fall silently** (CUST-10; README D7, D22 "inside every later balance", D20 "never silently change historical records", D3). Severity **high**: protected savings fell by a whole month's kept saving with no take-out, and A was overstated by the same money.
- Smallest history: EUR; salary 1,882.32 twice a month; goal 3,520.38.
  - Dec 1: Update balance.
  - Dec 3: the Nov 30 pay is ticked. It is inside the Dec 1 balance, so its money date is Nov 30 (D7). November keeps 1,882.32: app, model.ts and model2.ts all show S = 1,882.32.
  - Dec 8: another Update balance. The app now counts the pay in December: S drops to 0, A rises from 3,678.85 to 4,387.71. Both models keep S = 1,882.32.
- 2 (#88, #581) customer in this run (the late-entry personas who also type a balance after the late tick).

**B5. When the month is also over, the deeper shortfall is not shown** (CUST-12; README §4.2 "when the month is also over, the deeper shortfall is shown", D4). Severity **low**: the shortfall is shown, but too small.
- Smallest history: a legacy budget in August with A = −2,053.81 (short until Aug 20) and L = −2,203.84. Today and How Today both show 2,053.81, understating the shortfall by 150.03. 2 (#3, #1086) customer.

### 5.2 Rule questions (the app does what its reading of the README says; the user must decide)

**Q1. What a month keeps as savings is not what Savings showed as held** (CUST-7, CUST-8; README §3 kept(m), SaveNow caps). Severity **high** for "pursue savings goals". This is the most frequent outcome in the audit: 59% (9,816 of 16,632) of month ends with a goal.
- The rule: kept(m) = min(SaveM, max(result(m), 0)), where result(m) is the month's income minus its spending and bills.
- A customer who spends exactly what Today shows also spends their rollover (earlier months' leftover, the opening balance). That spending lowers result(m).
- So the saving that Savings showed as held all month ("This month: 400.60 of 400.60") is **not kept**. At midnight it silently becomes rollover, and spendable (CUST-7: 400.60 held, 337.05 kept, 63.55 released).
- The reverse also happens (CUST-8). The SaveNow caps ("bills come before saving", "never makes anyone short") hold back less than the goal before a large bill. At month end kept(m) takes the full goal anyway, out of money the allowance had already released. In the full history this left the real bank below card + protected savings the next day (C1, 9 customers).
- App, model.ts, model2.ts and the auditor's ledger all agree: the rule itself gives this outcome.
- **Question for the user:** should a month keep exactly what Savings showed as held at its close (SaveHeld at the close)? That would make "This month: X of Goal" a promise, and the release at midnight would disappear in both directions.

**Q2. Irregular earners are short every day** (README D23 point 5, PROPOSED P-5). Severity **high** for that persona.
- With no repeating pay, A holds 13 months of bills against today's cash. Customers whose real income covers their bills (feasible in truth) got no amount on 84% (33,573 of 39,837) of their days.
- The app communicates it consistently ("short X until the 1st"; and see B2). The rule makes the allowance useless for them.
- This is P-5, still awaiting the user's choice.

**Q3. The money date of a late tick: the day it was confirmed (app) or the occurrence's own day (both models)** (CUST-4; README §8.5 class F only covers ticks after a balance; useBillPayment dates a tick "the day it was confirmed" by MR-07 / MR-30). Severity **high** in effect: the largest app-versus-models difference in money.
- A pay or bill ticked late changes its month (when ticked after month end) and its pay period (within a month), and so kept(m), S, R, SaveHeld and A.
- Every C4 / C5 / C9 overstatement in this audit (A above the own projection, a shortfall the next day not shown) comes from this one difference. Under the app's reading the late paycheck's saving was never protected, so the app counts it as spendable.
- The real bank is the same either way: no money is created or lost, it is the label "protected saving" against "spendable" that differs.
- **Question for the user:** when a paycheck or bill is ticked after its day, which day's money is it? (The models use its own day; the app the day it was ticked. B4 shows the app is not even consistent with itself.)

**Q4. Amount-varies bills: the amount paid or the amount scheduled** (CUST-5, CUST-6; README D10, §3 SaveNow cap, §8.4 notation). Severity **low**: median 12.46 USD, p95 91.66 USD.
- **Closed 2026-12-24 (the user's ruling, "Real amount"):** once known, the real amount replaces the scheduled one in the saving cap and in Due. The app's reading; both models follow (model-changes r4-7, r4-8); CUST-5 and CUST-6 are asserted regressions.
- The app uses the amount actually paid or entered ahead: the saving share's cap ("bills of its own pay period") and Due for a varying bill entered ahead below its schedule.
- Both models use the scheduled amount until the bill's day.
- §8.4's notation ("an item's amount a is its scheduled amount, or the amount of a tick of it when one exists") supports the app; the models' reading is the cautious one.
- **Question:** which amount counts once a varying bill's real amount is known?

**Q5. Legacy customers start short right after the update** (README D20, §10.5 change 1). Severity **medium**.
- The released app netted every legacy month, the opening balance included, into V. D20 makes V⁺ protected savings.
- Money that December's bills needed is now protected. Right after the migration the real bank is below protected savings (C1 for 68 of 153 legacy customers, median 642.52 USD, max 4,445.08 USD), and the app shows "short" until income rebuilds it.
- README §10.5 foresees that A can fall by up to S_legacy. The audit shows how often and how much.
- **Question:** is "short on the day of the update" acceptable, or should the update keep, as legacy savings, only what the bank can spare after the bills before the next payday?

### 5.3 Reference-model disagreement

**M1. model2.ts counts weekly and every-two-weeks occurrences before the rhythm's start** (CUST-9; README A.4.1 "A repeating item has no occurrences before its first day").
- When a weekly item's rhythm starts more than one period after the template's first usable day, model2.ts goes back from the start (Feb 7 − 7 = Jan 31). model.ts and the app do not.
- Every one of the 7,120 field disagreements between the models in this run has this cause (§6).
- gen.ts never makes such a template, which is why the framework's own oracle test still shows 0 disagreements.
- Not changed: model2.ts belongs to the oracle-2 stage.

### 5.4 Limitations of the checks themselves

**V1. A varying bill above its schedule** (4 customers, max 183.59 USD): an autopay bill with "amount varies" took more than its scheduled amount. Nothing could foresee it; app and both models agree. (A question for later: hold a margin for varying bills?)

**Q2 timing.** 3 irregular earners who are feasible on average income: their gigs arrive mid-month, after the 1st's bills (C4 `billsBeforeNextPay`, 17 days). They spent nothing; it is the income timing Q2 is about.

**H1. C6's threshold.** `zeroWhileMoneyFree` allows one month's goal. A budget that must hold the coming months' saving shares before a yearly bill legitimately shows no amount, which this check reports (2 (#254, #526) customers, examined one by one: the app's A matches both models). Read the C6 failures net of H1.

## 6. Disagreements between the two reference calculators

model.ts and model2.ts were compared on every field (21 numbers and the cash(t) curve) at 142,000 sampled moments (3,124,000 field comparisons).

| Field | Disagreements | App agrees with |
|---|---|---|
| L / A / most / cash / Short / runOut | 319 / 293 / 212 / 308 / 91 / 14 | model.ts (all but 20 A, 18 most, 20 cash, 2 L, 2 Short, where the app also differs from model.ts for its own cause, B3 / Q3 / Q4) |
| S / R / B | 222 / 220 / 207 | model.ts |
| Exp / Rcv / SaveM / SaveNow / SaveHeld / P / H / Ahead / DueBeforeP | 86 / 32 / 21 / 42 / 42 / 28 / 18 / 27 / 12 | model.ts (3 SaveNow and 3 SaveHeld: neither) |
| **Total** | **7,120** at **142,000** moments, in **34** of 1,200 customers | |

The per-field counts above are over the disagreements kept for review (the first 200 per customer: 2,194 of the 7,120); the total is exact.

All 34 customers who disagree have a weekly or biweekly item whose rhythm starts at least one period after its first usable day; no customer without such an item disagrees, and 3 customers with one showed no disagreement. In legacy customers model2.ts's extra occurrence falls in the legacy months and so changes V, S and B.

All of them have one cause, M1 (§5.3). In every one the app agrees with model.ts. Smallest history: `CUST_oracle_weeklyBeforeStart.json` (CUST-9).

The framework's own oracle test still reports 0 disagreements because gen.ts never makes such a template; the customer audit's personas do.

## 7. What held everywhere (verified)

Each line is a check with zero failures over the stated denominator (§4):

- C3 `B`, `C`: 803,957 customer-days each. C3 `monthDelta` 25,200; `monthTurnB`, `monthTurnC` 26,359 month turns.
- C8 `B`, `C`: 26,400 month ends each, every currency group (0-decimal 7,008, 2-decimal 10,836, 3-decimal 8,556 month ends). The drift of B and C was 0 minor units at every one; S differed only at C8 `S`'s 782, all attributed (Q3, B3, B4).
- C1 `neverOverdrawn`: 452,769 customer-days.
- C4 `todayWithinA`, `todayWithinL`: 624,735 reads with an amount.
- C7 `checkM`, `checkH`, `most`: 803,957 reads each. `howLinesAddUp`, `howTodayAddsUp`: 799,730. `howNoResidualLine`: 3,186,710 lines. `howInBank`: 388,691. `howCard`: 332,123. `howTodayIsToday`, `graphToday`: 624,735.
- **D24** `graphDragD24`: 84,401 drags on 1,013 customers, 0 earlier days moved. `graphPredictsTomorrow`: 122,860 predictions, all came true.
- C7 `appVsModel` on B, C, P, H, Exp, U, LB: 142,000 moments each, 0 differences.
- No harness crash: 0 errors in 1,200 lives.

What this means:
- **No money was created or destroyed.** The app's bank figure equalled the auditor's own ledger on every customer-day, at every month end and across every month turn and migration run, in every currency and zone. The card figure did too, credits included. No rounding drift accumulated in B or C (0 minor units at every month end through 36 months, for 0-, 2- and 3-decimal currencies).
- **Following the app never overdrew a feasible customer's bank.**
- **Today never went above A or L**, the graph's first point was always Today's number, and **dragging a later day on the graph never moved an earlier day** (the user's D24 bug stays fixed).
- **Checks M and H held exactly** on every read, and "Can I afford it?" always equalled max(0, min(L, A)).
- **Protected savings differed from the ledger only through the causes in §5.** No difference came from a migration run, a refund, a card credit or an add-then-delete.

## 8. Infeasible budgets: how the app tells the customer (C9, C5)

- Budgets in this run: 290 of 1,200 are infeasible in truth (cash or goal), and 104 more are irregular earners whose shortfall is foreseeable on the known schedule.
- Customer-days with a foreseeable shortfall (own projection below 0): 161,993. The app showed a shortfall on all of them except the C5 failures in §4, which are all Q3.
- What the customer saw on those days (Today's text key): "Short X until <date>" (`home.short_until`) 161,016; "over by" (`home.over_by`) 529; "nothing left until <date>" (`home.until_date`) 7; a positive amount (`how.left_today`) 441, all of them C9 / C5 failures attributed to Q3 or B4. "Short X until <date>" gives the amount and the date; How Today adds "Money runs out <date>".
- Lead time from the first day the app showed a shortfall to the first day the money would really run out: median 380, p95 395, min 0, max 396 (most shortfalls are seen about a year ahead, because the window runs 13 months) (days, over 3,944 episodes).
- An unmeetable goal: Savings shows "This month: X of Goal" with X below Goal at month end in every case (C9 `goalBehindShown` failures are Q1: the month kept less than Savings showed).
- Gap: none of the infeasible budgets is told in words that "your bills are more than your pay" (§8.3, not proposed). The app shows short until the next payday, every pay period.

## 9. Sustainability and money left idle (C6, report only)

- Feasible customers following the allowance: 452,769 customer-days. Days with no amount: 37,371 (8.3%); 33,573 of them are irregular earners and 2,100 legacy customers.
  - Almost all are irregular earners (Q2) and legacy customers after the update (Q5).
  - The rest come from B1, B3 and the end of a run before payday.
- Money not spendable on the evening before each payday, as a share of one paycheck: median 0.43, p95 1.65 (27,046 paydays). This includes this month's held saving and the money held for bills after payday (Ahead); it is not all idle.
- Days the app showed a shortfall while the auditor's pure-cash projection did not: 14,513 customer-days. These are mostly irregular earners and future saving shares held before a large bill, which the rules hold on purpose.

## 10. Rule questions for the user

1. **Q1 savings kept at month end:** should a month keep exactly what Savings showed as held at its close? (Today: min(goal, the month's income − spending − bills), which released saving into spending at 59% of month ends and, in the other direction, protected money the allowance had released.)
2. **Q2 irregular income (P-5):** keep the strict 13-month rule (irregular earners got no amount on 84% of days), or let them state a cautious typical income?
3. **Q3 late ticks:** is a pay or bill ticked after its day money of its own day (models) or of the day it was ticked (app)? It decides which month keeps the saving, and it drives every overstatement this audit found.
4. **Q4 amount-varies bills:** once the real amount is known (paid, or entered ahead), does it replace the scheduled amount in the saving cap and in Due?
5. **Q5 legacy update:** should legacy savings be only what the bank can spare after the bills before the next payday, so that no one starts "short" on the day of the update?
6. **Appendix A.7.8 (13-month cap)** and **P-9 (no skip on the D19 question)**: B3 shows that an unanswered same-day question can leave a bill due for ever when it is not asked again.

## 11. Needs from other stages

| Stage | What |
|---|---|
| app (fix stages) | B1 (CUST-1), B2 (CUST-2, CUST-11), B3 (CUST-3), B4 (CUST-10), B5 (CUST-12): each test is todo and fails with `REGRESSION_STRICT=1`; remove the `todo` when the fix lands |
| oracle-2 (model2.ts) | M1 (CUST-9): no weekly or every-two-weeks occurrence before the rhythm's start (README A.4.1). Review against the README, not to make anything pass |
| oracle-1 and oracle-2 | Q4: both models use the scheduled amount of an amount-varies bill once its real amount is known; the app uses the real amount, which the §8.4 notation supports. Review after the user's ruling |
| generator (gen.ts) | Templates whose weekly / biweekly start is more than one period after `from` (M1 was invisible to the framework because gen.ts never makes them). `parseNoise` on an amount of 0 is not a round trip ("-0.5" → −1); gen.ts makes no 0 amounts today |
| adapter (toApp.ts) | Has no way to express "answer Setup's D19 question later" because the app has none (B3). Pre-existing type error at toApp.ts:581 (`link` on the refund branch), outside `tsc`'s scope (tests are excluded) |
| rules / user | Q1-Q5 above |

## 12. Limitations of this audit

- **The app's screens are read through `toApp.ts`.** It calls the same functions the screens call, but it is not the rendered screen. How Today's inputs are rebuilt the way `useBudgetMonth` passes them.
- **Legacy customers' months before the update** are lived on a fixed plan, because the released app cannot be run here. Checks start at the migration.
- **Truthful customers.** Every D7 / D19 / D21 answer is true, and nothing is forgotten for good: late entries arrive within 3 days. Wrong answers, forgotten entries and typo balances are covered by the property framework, not here.
- **The C6 threshold** allows one month's goal (H1).
- **Sampled model comparisons**: every 7th day and every month end, not every day. The own-ledger checks (C1-C5, C8) run every day.
- **Not covered**: template edits, skips, partner tick conflicts (D11), card "set" after setup, setSavings (D18). The property framework covers them.

## 13. For the release-readiness report

- **Verified** (this audit, §7): conservation of the bank and the card to the minor unit for up to 36 months in 4 zones and 8 currencies; no rounding drift; following Today never overdraws a feasible customer; Today ≤ min(A, L); checks M and H; "Can I afford it?"; the graph's today point and D24; How Today's lines adding up; Apple Pay, partner, Quick add and receipt entries; refunds to bank and card; card payments above what is owed (credits); migrations and repeated migration runs.
- **Remaining app bugs**: B1-B5 (§5.1), each with a failing todo test.
- **Unresolved decisions**: Q1-Q5 (§10), plus P-5 and P-9.
- **Untested here**: rendered screens on a device, the Firebase database and rules, the Apple Pay server function, push reminders and widgets, real bank data.
