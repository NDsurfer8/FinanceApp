# Bug register

[← Money rules](README.md)

As of 2026-12-16 (register); final status as of 2026-12-21 (§0)

Built from the audit (the audit): 6 `map:` areas and their `verify:` verdicts, 90 suspected bugs plus 5 identity checks. Line numbers are from the working tree on branch `calculation-running-fixes`. I re-checked the merges I was unsure of against the code: `monthSummary.ts` 379, 612/630-634/662, 1003/1043, 1374-1389; `budgetStatus.ts:56`; `correction.ts:318/320`; `SavingsScreen.tsx:57-58`; `afford.ts:58/86`. The amounts below come from the verifiers' reproductions, and I re-added each one in whole cents. Every Fix and Decision below follows the README; where a fix names a number (A, L, SaveNow, Ahead, S, Behind, Bridge), it is the README §3–§6 definition.

**Principles** (the ten in README §1):
- P1: every dollar is accounted for exactly once
- P2: the different kinds of money are kept apart, with one name per number
- P3: money that hasn't arrived is never available
- P4: nothing is counted twice
- P5: positions can go negative; a shortfall is never hidden
- P6: the daily number, rollover and payday protection are kept
- P7: every screen, widget, notification and export uses the same logic
- P8: it is defined exactly when "Can I afford it?" may differ from Left to spend
- P9: bills that later paychecks can't cover are reserved early
- P10: exact amounts in the currency's smallest unit; rounding never makes or loses money

**Severity.** Each row takes the highest severity any confirmed item in it was given. Rows are sorted by severity, then by how often a user would hit the bug.

## 0. Final status of every bug (report stage, 2026-12-21)

The status below is on the final code: freeze `008f20c6da16963ecb1fecf26e2166caca88beb44e98dec547e2a0ffaa501780`, recorded exactly by git commit `e6de588257d1eda8af6ee3b93cef4b2e8ce17195`.

**All 83 bugs are fixed.** Every one has an active regression test that passes with `REGRESSION_STRICT=1` (the final run's suite 1: regressions1–8 and regressionsBigRuns 0 failures; regressionsSixChecks 0 failures outside its 2 README-gap todos).
- MR-64 is finished: its open half, a bill settled lower, is built and tested.
- MR-28's test is active.
- MR-73 to MR-83 were found and fixed in this round.
- Bugs that the frameworks found without an MR number (F1–F20, triage R1–R10, BR-5 harness, CUST, CF1/CF2): [reconciliation.md](reconciliation.md).
- Points that are README gaps rather than bugs: [release-readiness.md](release-readiness.md), UNRESOLVED DECISIONS.

The register below (§1) keeps each bug's original description, root cause and fix, as found in the audit on 2026-12-16. Its line numbers refer to the code of that date.

| ID | Sev | Final status | Proving test(s) | Active |
|---|---|---|---|---|
| **MR-01** | critical | fixed | tests/regressions1.test.mts | yes |
| **MR-02** | critical | fixed | tests/regressions1.test.mts | yes |
| **MR-03** | high | fixed | tests/regressions1.test.mts | yes |
| **MR-04** | high | fixed | tests/regressions1.test.mts | yes |
| **MR-05** | high | fixed | tests/regressions1.test.mts | yes |
| **MR-06** | high | fixed | tests/regressions1.test.mts | yes |
| **MR-07** | high | fixed | tests/regressions1.test.mts | yes |
| **MR-08** | high | fixed | tests/regressions1.test.mts | yes |
| **MR-09** | high | fixed | tests/regressions1.test.mts | yes |
| **MR-10** | high | fixed | tests/regressions2.test.mts | yes |
| **MR-11** | high | fixed | tests/regressions2.test.mts | yes |
| **MR-12** | high | fixed | tests/regressions2.test.mts | yes |
| **MR-13** | high | fixed | tests/regressions2.test.mts | yes |
| **MR-14** | high | fixed | tests/regressions2.test.mts | yes |
| **MR-15** | high | fixed | tests/regressions2.test.mts | yes |
| **MR-16** | high | fixed | tests/regressions2.test.mts | yes |
| **MR-17** | high | fixed | tests/regressions2.test.mts | yes |
| **MR-18** | high | fixed | tests/regressions2.test.mts | yes |
| **MR-19** | medium | fixed | tests/regressions3.test.mts | yes |
| **MR-20** | medium | fixed | tests/regressions3.test.mts | yes |
| **MR-21** | medium | fixed | tests/regressions3.test.mts | yes |
| **MR-22** | medium | fixed | tests/regressions3.test.mts | yes |
| **MR-23** | medium | fixed | tests/regressions3.test.mts | yes |
| **MR-24** | medium | fixed | tests/regressions3.test.mts | yes |
| **MR-25** | medium | fixed by D22 (corrections worked out when read; class E resolved) | tests/regressions3.test.mts | yes |
| **MR-26** | medium | fixed | tests/regressions3.test.mts | yes |
| **MR-27** | medium | fixed | tests/regressions3.test.mts | yes |
| **MR-28** | medium | fixed; test **active** (premise stated as legacy, README §8.5); the D3 premise (3,800) is the active test "found (MR-28 under D3)" in tests/regressionsFound.test.mts | tests/regressions4.test.mts; tests/regressionsFound.test.mts | yes |
| **MR-29** | medium | fixed | tests/regressions4.test.mts | yes |
| **MR-30** | medium | fixed | tests/regressions4.test.mts | yes |
| **MR-31** | medium | fixed | tests/regressions4.test.mts | yes |
| **MR-32** | medium | fixed | tests/regressions4.test.mts | yes |
| **MR-33** | medium | fixed; README D21 settled class C in MR-33's favour (credit by default) | tests/regressions4.test.mts | yes |
| **MR-34** | medium | fixed (fix-3: the set is anchored, so deleting an earlier move leaves the total set) | tests/regressions4.test.mts, tests/regressionsFix3.test.mts | yes |
| **MR-35** | medium | fixed | tests/regressions4.test.mts | yes |
| **MR-36** | medium | fixed | tests/regressions4.test.mts | yes |
| **MR-37** | medium | fixed | tests/regressions5.test.mts | yes |
| **MR-38** | medium | fixed | tests/regressions5.test.mts | yes |
| **MR-39** | low | fixed | tests/regressions5.test.mts | yes |
| **MR-40** | low | fixed | tests/regressions5.test.mts | yes |
| **MR-41** | low | fixed | tests/regressions5.test.mts | yes |
| **MR-42** | low | fixed | tests/regressions5.test.mts | yes |
| **MR-43** | low | fixed | tests/regressions5.test.mts | yes |
| **MR-44** | low | fixed | tests/regressions5.test.mts | yes |
| **MR-45** | low | fixed | tests/regressions5.test.mts | yes |
| **MR-46** | low | fixed | tests/regressions6.test.mts | yes |
| **MR-47** | low | fixed | tests/regressions6.test.mts | yes |
| **MR-48** | low | fixed | tests/regressions6.test.mts | yes |
| **MR-49** | low | fixed | tests/regressions6.test.mts | yes |
| **MR-50** | low | fixed | tests/regressions6.test.mts | yes |
| **MR-51** | low | fixed | tests/regressions6.test.mts | yes |
| **MR-52** | low | fixed | tests/regressions6.test.mts | yes |
| **MR-53** | low | fixed | tests/regressions6.test.mts | yes |
| **MR-54** | low | fixed | tests/regressions6.test.mts | yes |
| **MR-55** | low | fixed | tests/regressions7.test.mts (2 tests) | yes |
| **MR-56** | medium | fixed | tests/regressions7.test.mts | yes |
| **MR-57** | medium | fixed | tests/regressions7.test.mts | yes |
| **MR-58** | medium | fixed | tests/regressions7.test.mts | yes |
| **MR-59** | low | fixed | tests/regressions7.test.mts | yes |
| **MR-60** | low | fixed | tests/regressions7.test.mts | yes |
| **MR-61** | low | fixed | tests/regressions7.test.mts | yes |
| **MR-62** | low | fixed | tests/regressions7.test.mts | yes |
| **MR-63** | low | fixed | tests/regressions7.test.mts | yes |
| **MR-64** | medium | fixed, **both halves**: the refund half (tests/regressions8.test.mts) and the "bill settled lower" half, finished in stage fix-horizon (tests/regressionsDecisions.test.mts "MR-64: a bill that 'varies' settled lower…", active) | tests/regressions8.test.mts; tests/regressionsDecisions.test.mts | yes |
| **MR-65** | medium | fixed | tests/regressions8.test.mts | yes |
| **MR-66** | low | fixed | tests/regressions8.test.mts | yes |
| **MR-67** | medium | fixed | tests/regressions8.test.mts | yes |
| **MR-68** | low | fixed | tests/regressions8.test.mts | yes |
| **MR-69** | low | fixed | tests/regressions8.test.mts | yes |
| **MR-70** | low | fixed | tests/regressions8.test.mts | yes |
| **MR-71** | low | fixed | tests/regressions8.test.mts | yes |
| **MR-72** | low | fixed | tests/regressions8.test.mts | yes |
| **MR-73** | high | fixed (big-runs BR-1) | tests/regressionsBigRuns.test.mts "BR-1" | yes |
| **MR-74** | low | fixed (big-runs BR-2) | tests/regressionsBigRuns.test.mts "BR-2" | yes |
| **MR-75** | high | fixed (finish-fixes BR-3, and BR-3b for a direct deposit) | tests/regressionsBigRuns.test.mts "BR-3", "BR-3b" | yes |
| **MR-76** | high | fixed (finish-fixes BR-4) | tests/regressionsBigRuns.test.mts "BR-4" | yes |
| **MR-77** | high | fixed (finish-fixes BR-6) | tests/regressionsBigRuns.test.mts "BR-6" | yes |
| **MR-78** | low | fixed (six-checks SC-1) | tests/regressionsSixChecks.test.mts "SC-1" | yes |
| **MR-79** | high | fixed (six-checks SC-2) | tests/regressionsSixChecks.test.mts "SC-2" | yes |
| **MR-80** | high | fixed (six-checks SC-3) | tests/regressionsSixChecks.test.mts "SC-3" | yes |
| **MR-81** | high | fixed (six-checks SC-4) | tests/regressionsSixChecks.test.mts "SC-4" | yes |
| **MR-82** | medium | fixed (six-checks SC-5) | tests/regressionsSixChecks.test.mts "SC-5" | yes |
| **MR-83** | medium | fixed (six-checks SC-6) | tests/regressionsSixChecks.test.mts "SC-6" | yes |

## 1. Register

| ID | Sev | What goes wrong (example) | Principle(s) | Root cause (file:line) | Fix (smallest) | Changes what the user sees? | Decision | Audit ids merged |
|---|---|---|---|---|---|---|---|---|
| MR-01 | critical | On Update balance, the app doesn't ask about pay or bills due today, so they get counted twice. Example: bank $2,300 with the $2,000 pay already in but not ticked, rent $900 due. Left to spend shows $3,400 instead of $1,400 (Today $775 instead of $368.75). If a bill due today was already paid, it comes off twice: Left $1,200 instead of $2,100. | P1, P3, P4 | correction.ts:318 (`tx.date < today`), :320 (`< payBefore`) | Also ask about items dated today (`< tomorrow`). They are questions only and stay unticked unless the user says so. | yes: one more question row on Update balance on due days | D6 | COR-1, COR-2 |
| MR-02 | critical | Before payday, the jar shows the whole month's saving as already saved, and it can be taken out as cash. Example: bank $279, pay of $4,800 due Dec 20, saving $500. The jar shows $500. Taking it out raises the money until payday to $779 ($194.75 a day instead of $69.75). | P1, P3, P4, P5 | SavingsScreen.tsx:57-58 (keptSoFar = month.saving − used; month.saving is built from savingBase, which includes expected pay, monthSummary.ts:112) | The jar's "this month" is SaveNow (README §3): the shares of income received so far, capped so it is never counted while spent or while it would make anyone short. The jar total is S + SaveNow, and the Take out maximum follows on its own (D9). In the example SaveNow is $0, so the jar's "this month" is $0 and taking out leaves A at $279. The code's nearest value, `today.waiting.saving`, still holds a later paycheck's share (MR-57), so fix that first. | yes: the jar's "this month" is lower until pay arrives | D9 | SB1, core-month B8(a) |
| MR-03 | high | A late paycheck is treated as arriving "tomorrow", every day. All cash is offered as today's money, and later bills are treated as paid by the missing pay. Example: $1,000 in hand, $2,000 pay late since Dec 5, rent $900 on Dec 20. Today shows $354.84 instead of about $10. Following it leaves $325.81 for the $900 rent. | P3, P5, P6, P9 | monthSummary.ts:379 (`dayOf = max(due, tomorrow)`), feeding :398-409 (dueFirst) and :427-445 (lacking) | Leave late pay out of the payday choice and out of `lacking` until it is ticked. P becomes the next on-time repeating pay (with D2, possibly next month's), and the money in hand is shared again, evenly, over today → the new P−1 (README §5.2 rule 7). Hold back the bills due before P (DueBeforeP) and Ahead from cash. | yes: Today, widget and morning notice are lower while a pay is late; they return when it is ticked | D1 | INC-1, COR-11, BUG-LATE, surfaces B4, core B2 |
| MR-04 | high | Payday protection stops at month end. Example: $1,000 paid Dec 15, $1,000 paid Dec 31, rent $1,500 on Jan 1, next pay Jan 15. Nothing is held back: Dec 31 offers the whole $1,000 in one day, and Jan 1 is $1,500 short. (It should hold back $500 from the Dec 15 pay and all of the Dec 31 pay.) | P5, P6, P9 | monthSummary.ts:427-445 (lacking sees only this month's bills); :995-1008 (the last pay period is spread to month end) | Extend the code's running total to the horizon H (README §4.2): next month's bills dated before P go in DueBeforeP; then walk the pay periods from P to before H in date order, running total += pay − bills of the period (no saving share), and Ahead = the deepest dip below 0. Spread the last run to P−1, across the 1st. In the example P = Dec 31 and H = Jan 15: period Dec 31–Jan 14 gives 1,000 − 1,500 = −500, so Ahead = $500, held from the Dec 15 pay. | yes: Today is lower in the last pay period of a month | D2 | INC-5, BUG-XMONTH, core B3 |
| MR-05 | high | Reminders and check-ins say "$0.00 to last until payday" when the user is actually short. Example: bank −$150, rent $400 due before the Dec 20 pay. The user is $550 short, but the reminder says "You have $0.00 to last until Dec 20" and the check-in says "Nothing to spend today". | P5, P7 | budgetStatus.ts:56 (copies `waiting.inHand`, which is clamped at 0 at monthSummary.ts:1083, and drops `waiting.short`); checkIn.ts:119 | Add `short` to `untilPayday` and say "You're $X short until \<date\>", as Today and the widget already do. | yes: notification wording | none - plain bug fix (README §4.2, Short) | COR-4, surfaces B8 |
| MR-06 | high | Items due today are assumed done without asking: autopay bills and direct-deposit pay count from midnight, and Setup ticks today's pay. A balance typed before they post creates money or spending that isn't real. Example: Setup at 9am on payday, balance $279, two $1,400 paychecks due. Setup ticks $2,800 as received and books −$2,521 of "Spending not tracked", so Today is $17.44 a day. Autopay rent $900 with $3,000 typed at 8am leaves a phantom +$900 once the rent is taken. | P1, P3 | recurring.ts:489-499 (isAutoPaid from 00:00); recurring.ts:441-447 (direct deposit counts on its day); SetupScreen.tsx:165, :192 (`overdueOf(…, true)`); correction.ts:306-321 | List today's autopay, direct-deposit and pay items as questions on Update balance and Setup (autopay defaults to "done"). "Not yet" keeps the item still to come. Setup auto-ticks only pay dated before today, as its own comment says. | yes: extra question rows | D6 | COR-5 |
| MR-07 | high | Last month's bill, paid late and typed in the new month, settles the new month's bill instead. The old one stays owed forever. Example: December rent $1,200 logged Jan 3, January rent logged Jan 10. Carry into February is $2,398 instead of $3,598. | P1, P4 | recurring.ts:741-747 (findBillMatch looks only in the entry's own month); QuickAddScreen.tsx:883-887; AddTransactionScreen.tsx:898-902 | First match the oldest unsettled, non-autopay occurrence of the previous month. Keep the entry's real date and record which occurrence it pays (`paidFor` / occurrenceKey). | no (optionally the toast names the month) | none - plain bug fix | INC-2 |
| MR-08 | high | A payment whose name matches but whose amount is more than 25% off isn't linked, so the item is counted twice. Example: rent $1,200 paid as $600 + $600 gives expenses of $2,400 with $1,200 still "due". Example: a $2,000 salary arrives as $1,400; income shows $3,400 and Left $3,400 instead of $1,400. | P1, P3, P4 | recurring.ts:719 (AMOUNT_TOLERANCE 0.25), :761-773 (byTitle needs `close()`), :455-457 (one link settles the whole occurrence) | When exactly one unsettled item of the same type matches by name, link it whatever the amount. Pay settles at the amount received. A bill paid short leaves a "remainder" row until it is paid, unless the bill is marked "amount varies". Anything paid above the bill counts as spending. | yes: Plan may show "Rent $600 left" | D10 | INC-3, INC-7 |
| MR-09 | high | A refund that arrives while the period's money is below zero becomes spendable. Example: pay $600, bill $650 unpaid, refund $60. The month has $10 left, but Today and Afford offer $60. Example: $400 short before payday plus a $100 refund. Today offers $100, and Afford says yes to $50. | P1, P5, P7, P8 | monthSummary.ts:1003, :1043 (`Math.max(…, 0)` drops the negative part); :612, :630-634, :662 (rolling starts with a negative share, has no catch-up at the start, and no upper cap) | Pass the signed money into payPeriod. In rolling, catch up at the start when the share is negative, cap the amount at what is left in the period, and clamp only the displayed plan at 0. | yes: Today and Afford are lower in these cases only | none - plain bug fix (README §5.4 invariant: today's left ≤ min(L, A)) | BUG-CLAMP, core B5 |
| MR-10 | high | Once the whole month is over budget, the cash gap before payday is no longer shown, so a worse balance shows a smaller problem. Example: bank $100, bill $500 on Dec 15, pay $3,000 on Dec 20, bill $2,700 on Dec 25. The app says only "Over by $100" and hides being $400 short before Dec 20. With a bank of $300 it says "Short until Dec 20: $200". | P5, P7, P9 | correction.ts:216-218 (cash = null when the month is short); monthSummary.ts:860 (spendableToday returns null when left < 0); budgetStatus.ts:52-57 | When the month is short and pay is still to come, still work out A. Show the deeper of the two shortfalls (README §4.2): here $400 short, not "Over by $100". | yes: shortfall wording on Update balance, Today and reminders | none - plain bug fix (README §4.2: Short is never hidden) | COR-3 |
| MR-11 | high | Savings from earlier months are counted as cash until payday while the jar still shows them untouched. It works as a loan from savings that the user is never told about. Example: November left $1,000 (jar $1,000); in December nothing received yet, $10 spent, pay due Dec 20. Today offers $832.11 while the jar still says $1,000. With no savings history the same December gives $0. | P2, P3, P4, P7 | monthSummary.ts:396, :461 (`known = carriedOf` inside untilPayday), compared with useBudgetMonth.ts:29-32 and explainToday.ts:64-87 vs :97-101 | Keep the bridge (D3): while it is in use the Savings screen shows "Lent until \<payday\>: X", and How Today lists it. Taking out bridged money does not raise A (MR-12). The alternative is to protect the jar: `known = min(carried, 0)`. | yes, either way | D3 | SB3 |
| MR-12 | high | Taking last month's leftover out of the jar counts that money twice in the money until payday. Example: carry $1,000, $500 taken out, bank $1,000. In hand shows $1,500 and Afford's most is $1,499.90. | P1, P3, P4 | monthSummary.ts:383-386 (a take-out counts as received), together with :396/:461 (`known` already holds that leftover) | Count a take-out as cash only up to money really moved into the jar. Equivalent: add `min(jarHeldNow, 0)` to untilPayday and afterPayday. In README terms A = B − DueBeforeP − Ahead − SaveNow − max(C, 0) − max(Moved, 0), and the Bridge is max(carry, 0) + min(Moved, 0) = 1,000 − 500 = $500, so A = $1,000 here, not $1,500. | yes: Today and Afford are lower in this case only | D3 (bridge rule) | SB2, core B1 |
| MR-13 | high | At month end a balance check stops anchoring the history, so an older entry added after it is subtracted twice from the next month on. Example: a forgotten $300 November expense is absorbed by a Dec 5 balance, then entered on Dec 10. January expects $2,400 against a real $2,700. Typing $2,700 then books +$300 as new spendable money. | P1, P4, P5 | savings.ts:44-52 (carryInto sums live month results and ignores a later month's carriedAt); monthSummary.ts:328-339 (carriedOf pins only its own month) | In carryInto and savingsJar, start a month that has a correction with carriedAt from that figure. A later savings reset still wins. | no (Savings history rows for months before a balance may change) | D7 | COR-7, core B4 |
| MR-14 | high | A past month with nothing typed is dropped from savings, even though the app counted its direct-deposit pay and autopay bills during that month. Example: November direct-deposit pay $3,000 and autopay rent $1,000; Nov 30 showed $2,000 left. On Dec 1 the carry is $0. Typing the real $5,000 turns $2,000 of savings into spending money. | P1, P5, P7 | savings.ts:47, :105 (a month counts as tracked only if some row is not projected) | Count a month as tracked when it has any automatic row that has happened (direct deposit received, or autopay day passed). | yes: Savings shows such months; next month's figures change | D14 | INC-4, core B7 |
| MR-15 | high | A card purchase back-dated to the day of a card payment, but entered after it, is applied after the payment. Example: buy $300 and pay $300 on the same day, enter the purchase the next day. The card shows $300 owed instead of $0. After the true balance is typed, Left is $2,400 instead of $2,700, and typing it again can't fix it. | P1, P4 | creditCard.ts:267-271 (same-day events ordered by createdAt); :279-281 (each payment clamped at 0 owed, the rest sent to "beyond") | Order same-day card events by entry date, using createdAt only within its own day. Or clamp once per day instead of per event. | no | none - plain bug fix | CB1 |
| MR-16 | high | Export, Year and search invent income for months before the budget existed. Example: budget set up Dec 2, pay of $3,000 entered with a start date of Nov 20. Export lists Nov 20 income $3,000 (and no rent), and Year shows November "Left over" $1,800, while savings counts November as $0. | P3, P7 | recurring.ts:51-61 (awaitsFrom treats earlier months as history, so as received); exportData.ts:103-131 and YearScreen.tsx:50-80 lack the tracked-month test at savings.ts:47 | Add one shared monthIsTracked helper. In Export, Year and search, skip projected rows of untracked past months, and occurrences dated before the template's creation month. | yes: Export, Year and search numbers | D12 | surfaces B2 |
| MR-17 | high | Year and Today's past-month panel count pay that never came. Example: a November pay of $2,000 never confirmed. Year shows November "Left over" $2,640, while savings and Spent show $640. | P3, P7 | YearScreen.tsx:56-78 and useBudgetMonth.ts:108-112 use totalIncome without subtracting `neverCame` (savings.ts:49-53 does subtract it) | Add one `pastMonthResult` = totalIncome − neverCame − totalExpenses, used by carryInto, savingsJar, Year and the past-month view. | yes: Year and past-month figures | D12 | surfaces B3 |
| MR-18 | high | Shared budget: when both partners tick the same paycheck or bill, it counts twice. Example: pay $3,000 and rent $1,500, both ticked by both partners. Left shows $3,000 instead of $1,500, and Today $1,548.39 instead of $774.19. | P1, P3, P4 | useBillPayment.ts:156-166 (duplicate check looks only at this phone's list; saves under a random push() key); monthSummary.ts:44-56 and recurring.ts:452-478 (every linked entry counted) | Save each tick under a fixed key per occurrence (`tick-<template>-<slot>`, set() instead of push()). When reading, keep one tick per (template, slot). | no | D11 | surfaces B1 |
| MR-19 | medium | "Left this month" names two different numbers. Example: Spent shows $4,529 (money in minus money out), while the reminder and widget say $2,729 (the plan, after unpaid bills and the saving). In the user's own case How Today's "Left this month" is $7,879, which includes $2,800 not yet received, while Spent shows $5,079. | P2, P7 | ExpensesScreen.tsx:104-107 (`spent.left_this_month` = balanceByEntries); budgetStatus.ts:119-125; useTodayWidget.ts:150; en.json `how.have_month` | Give each number one name: rename Spent's figure (for example "Net so far") or replace it with L, in all 10 languages. | yes: wording | D5 | surfaces B5, core B12 |
| MR-20 | medium | How Today (until-payday view) leaves out refunds and jar take-outs, so its lines don't add up to the money Today shares out. Example: $2,000 in, $1,500 spent, $100 refund. How Today totals $500, but Today uses $600. If a balance was typed, a made-up "Spent −$100" line fills the gap. | P1, P7 | monthSummary.ts:920-927 (basis.received leaves out refunds and take-outs) vs :383-388 (cashInHand includes them); explainToday.ts:78-79, :82 | Add refunds and take-outs to basis and show them as their own lines. In the "balance typed" branch, use basis.pool − spentToday. | yes: one more line in How Today; no figure changes | none - plain bug fix | BUG-HOW-REFUND, core B10 |
| MR-21 | medium | The draggable graph's coming days don't show what Today will show on those days. Example: with $100 in hand, trying $300 on Dec 18 shows −$300 that day and $0 after, but entering it makes Today say "$200 short". Example: a $300 purchase already entered for Dec 20 is left off that day ($2,000 shown; Today will show $1,700). A try that puts the month over shows later days as $0, not over. | P5, P7 | monthSummary.ts:1380 (short shown as 0), :1389 (tried spend subtracted again), :1374-1377 (null reading gives 0 and short = false); TodayScreen.tsx:109 | Set each day to what Today will show then (`short ? −waiting.short : reading.left`). Mark days "over" when the month goes negative. Don't subtract the tried spend twice. | yes: short or over days drawn below zero | none - plain bug fix (README §5.5) | BUG-GRAPH-SHORT, BUG-GRAPH-AHEAD, surfaces B16 |
| MR-22 | medium | A balance correction counts as income for the monthly saving. Example: no pay entered, starting balance $279, saving goal $500. All $279 is kept as saving, so Left is $0 ("Nothing left") instead of $279. | P2, P3 | monthSummary.ts:112 (savingBase doesn't exclude corrections; `earned` at :97 does) | Add `!isCorrection` to the savingBase filter. | yes: Left shows the balance; users who only type balances get no saving kept | D9 | SB6, core B8(b), COR-13 (refuted as a policy choice; see §2) |
| MR-23 | medium | Can I afford it gives no answer at all when the month has nothing left. Example (the user's own case): balance $279, rent $1,500 due, so the month is −$1,221. Every price gives a blank screen instead of "Not right now". | P5, P7, P8 | afford.ts:58 (`if (!before.today) return null`) | When there is income but nothing left, return `{kind:'no', most:0}`: the screen answers "Not right now" with most $0 (README §6). | yes: shows the existing "Not right now" message | none - plain bug fix (README §6) | BUG-AFFORD-NULL |
| MR-24 | medium | A bill left unticked in a month that has ended is assumed paid, never asked about again, and not kept as owed. Example: November rent $1,000 unpaid, real bank $3,000. The app expects $2,000, and typing $3,000 adds +$1,000 of spendable money while the rent is still owed. | P1, P5, P9 | savings.ts:49-52 (past unpaid bills counted as spent); correction.ts:306-322 (overdueOf looks only at this month) | Ask about last month's unticked, non-autopay bills on Update balance. "Not paid yet" keeps the bill due this month. Date the tick in the bill's month, or link it by scheduledFor. | yes: a question row, and a carried-over bill row on Plan | D8 | COR-9, core B6 |
| MR-25 | medium | A balance correction is stored as a fixed difference, so a purchase dated before it but entered after it comes off twice. Example: bank $2,750 typed (books −$50 untracked), then the forgotten $50 is entered. The app shows $2,700. | P1, P4 | correction.ts:165-196 (fixed amount stored); monthSummary.ts:230-234 (correctionOf adds up stored amounts) | When an entry dated on or before the correction is saved after it, run planCorrection again with the stored `adjustmentTo` and replace the correction. | no | D7 | COR-6 |
| MR-26 | medium | The jar's "this month" line is wrong when an earlier month is behind, or when this month is overspent. Example: November −$300; December +$1,000 in, −$300 spent, saving $500. The jar shows $100 against a real $400, then jumps to $400 on Jan 1 with no activity. Example: an overspent month shows a jar of $700 against a bank of $450. | P2, P4, P5, P7 | SavingsScreen.tsx:57 (`used` comes from month.left, which already includes the earlier shortfall, and is capped at the saving); savings.ts:96-113 (the negative month is also listed) | The jar's "this month" is SaveNow (README §3). Its cap SaveM + min(L, 0) already takes the earlier overspend, because L includes Behind; do not subtract Behind again. In the first example L = 1,000 − 300 − 500 − 300 = −100, so the cap is 500 − 100 = $400, the real figure. Show a negative carry only as Behind inside L, never in the jar; the jar total is S + SaveNow (D9). | yes: the jar number only | none - plain bug fix (README §3: S, Behind) | SB4, core B9, SB7 |
| MR-27 | medium | Paying a November card bill in December is saved as ordinary spending when there's no December card activity yet, so November's purchases count twice. Example: $600 bought on credit in November, statement paid in December. December Left is $1,400 instead of $2,000. | P1, P4 | creditCard.ts:291 (inUse looks only from CARD_TRACKING_START); this gates QuickAddScreen.tsx:911-917 and AddTransactionScreen.tsx:950-956 | Treat the card as in use when credit purchases exist in the roughly 2 months before tracking started (for inUse only). | no | none - plain bug fix | CB2 |
| MR-28 | medium | Card debt from before Dec 1, 2026 is invisible, so a typed balance turns the money set aside for it into spending money. Example: $200 bought on credit in November and still unpaid. Typing the real $4,000 adds +$200, so Left is $3,200 instead of $3,000. | P4, P5, P9 | creditCard.ts:125, :166-169 (CARD_TRACKING_START leaves out earlier credit); correction.ts:165-167 | On Update balance, if credit purchases exist in the 2 months before tracking and the card was never set, ask once "Do you owe anything on your card?" and save the answer as a set. | yes: one question | D17 | CB5 (also takes the CB7 variant) |
| MR-29 | medium | A card payment toward debt the app never saw (or raising the card's owed amount by hand) changes nothing until the balance is typed again. Example: income $3,000, $400 card payment on old debt. The app keeps showing $3,000 against a real $2,600. Only a toast that can be dismissed asks for the balance. | P1, P5 | creditCard.ts:271-284 (the excess goes to `beyond`, which no figure uses), :296-316 (detection only); utils/cardNudge.ts:8-15 | Under D15, a card payment above what the app knows is owed is booked as older card spending on the payment day (count `beyond` as money out), taken off rollover first, unless the user says it is a credit. In the example L becomes $2,600. Needs MR-27 and MR-33 first. | yes: one question when it happens; Today drops by the excess | D15 | COR-10, CB6 |
| MR-30 | medium | A matching bill or paycheck logged in the last 7 days of a month is moved to next month's due date. Example: January rent of $1,200 paid on Dec 28 with $300 in the bank. The app still shows $300 left and Today $218.18, but the bank is −$900. Example: a $2,900 bonus logged as "salary" on Dec 29 is moved to Jan 15 and takes the place of January's real $3,000 pay. Carry into February is $5,899 instead of $8,899. | P1, P5 | recurring.ts:784-827 (findEarlyBillMatch returns the next due date); QuickAddScreen.tsx:891-905 and AddTransactionScreen.tsx:904-918 overwrite the entry's date | Keep the real date and record which occurrence it pays (`paidFor`). For income, treat it as early pay only within a few days of that payday. | no | none - plain bug fix | INC-6, INC-12 |
| MR-31 | medium | An entry with no name and an amount shared by two items links to neither, so it counts on top of both. Example: Job A and Job B each pay $1,000 twice a month; "1000" logged with no name. Left shows $5,000 instead of $4,000. | P4 | recurring.ts:775-780 (links only when exactly one item has that amount) | Link to the nearest-dated unsettled occurrence among them. | no | none - plain bug fix | INC-9 |
| MR-32 | medium | A credit-card autopay bill whose first date is before the day it was added is counted as taken from the bank but never as owed on the card. Example: gym $20 on credit, day 5, added Dec 10. The app's bank figure is $2,980 against a real $3,000. Typing $3,000 makes the card charge spendable: Left $3,000 instead of $2,980. | P1, P4, P5 | creditCard.ts:104-110 (card charges start at the creation day) vs monthSummary.ts:291-293 (bank counts from the start date) | Start card charges from the bill's start date (not earlier than tracking start). | no | none - plain bug fix | CB3 |
| MR-33 | medium | A refund to the card that comes before the card is paid is lost. Example: buy $100, refund $30, pay $100. The −$30 credit on the card is clamped to 0 and booked as unseen debt. Typing the real $2,900 then books $30 of untracked spending: Left $2,900 instead of $2,930. | P1, P4 | creditCard.ts:279-281 (each payment clamped against the running amount owed) | Measure unseen debt against known charges (beyond = the largest amount by which payments ever exceed set + charges). Let owed go below zero. | no | none - plain bug fix (README §3: C below 0 is a credit; D15) | CB4 |
| MR-34 | medium | "Reset savings" drops an earlier overspend and removes savings from the app's bank figure, and the next typed balance turns them into spending money. Example: carry −$400; after a reset Left goes from $2,600 to $3,000 while the bank is still $2,600. Example: carry +$1,000; reset, then type $1,000; this books +$1,000 of spendable "Balance adjustment". | P1, P2, P5 | PlanScreen.tsx:72-95 and SavingsScreen.tsx:246-264 (setCarryStart); savings.ts:32-37; correction.ts:165-167 | Under D18, Reset savings keeps the earlier overspend (Behind stays in L) and keeps savings reserved: pin the carry at the moment of the reset (carriedAt) instead of dropping it to 0, so B, S and L don't change and the next typed balance books only real differences. | only a correct Savings figure (D18) | D18 | core B11, SB5 (uncertain) |
| MR-35 | medium | Export counts jar moves as income and spending. Example: $3,000 earned, $500 spent, $400 into the jar, $100 out, $200 card purchase. Export shows income $3,100 and expenses $1,100; Spent shows $3,000 and $700. The net is right. | P2, P4, P7 | exportData.ts:206-235 (no branch for jar moves) | Give jar moves their own signed column, as corrections already have: savings moves and card payments are transfers, not income or spending (D12). | yes: one more export column | D12 | surfaces B6, SB8 |
| MR-36 | medium | Currency is stored per phone, not per budget. Example: the owner uses USD; the partner's phone is set to Japanese, so it picks JPY. The partner sees $12.34 as ¥12, and that phone rounds every sum to whole yen. | P7, P10 | CurrencyContext.tsx:37-92; utils/money.ts:19-23 | Store the currency in the budget plan. Use the phone's value only before a budget exists. | yes: currency becomes a budget setting for shared budgets | D11 | surfaces B10 |
| MR-37 | medium | After a currency switch, totals are rounded after adding while rows are rounded one by one, so the rows, the app total and the export disagree. Example: three $0.50 entries show as ¥1 each, the app total is ¥2, and the export total is ¥3. | P7, P10 | monthSummary.ts:84-113 (add, then round) vs exportData.ts:152-155 (round each, then add); CurrencyContext.tsx:95-102 (changes the label only) | Add up whole minor units, rounding each entry first, everywhere. On a switch to fewer decimals, warn or re-round once. | rarely: a total may move by one unit after a switch | none - plain bug fix | surfaces B9, core B15 |
| MR-38 | medium | Shared budget: if two phones each save a balance before seeing the other's save, both corrections are kept and add together. Example: both type $2,400 when the entries say $2,500. The app shows $2,300. | P1, P4 | monthSummary.ts:230-234 (correctionOf adds every correction); useSaveBalance.ts:17-19, :104-123 | Use only the newest balance correction of the month (by createdAt). | no | D11 | COR-8 |
| MR-39 | low (verifier: easy to reach in normal use) | If a jar take-out turns out larger than the savings, this month never pays it back. Example: November's $500 leftover is taken out, then a forgotten $500 November expense is entered. Left shows $2,500 against a bank of $2,000. | P3, P5 | monthSummary.ts:347-348 (behindOf = min(carried, 0) only); useSavingsJar.ts:24-41 (no guard) | behind = min(carried, 0) + min(max(carried, 0) + jarHeldNow, 0). Also refuse take-outs above S + SaveNow in the service (D9). README §3 needs the same rule: today it says S ≥ 0 always, which a back-dated expense breaks. | yes: Today shows the shortfall as Behind | none - plain bug fix | SB11 |
| MR-40 | low | Can I afford it's "most" is short of the money actually there by 0.01 per remaining day (in major units, so 0.3 KWD in dinars). Example: $2,100 left on Dec 1 gives most $2,099.70. With $300 in hand, $300 is "Not right now". | P8, P10 | afford.ts:83-95 (`after.perDay >= 0.01`, checked on an unrounded float), search at :104-112 | most = max(0, min(L, A)), exact in minor units (README §6). A price ≤ most is "Yes, if you go easier"; at exactly most it leaves 0 a day, which is allowed. | yes: answers at the edge change | none - plain bug fix (README §6) | COR-17, BUG-AFFORD-CENTS |
| MR-41 | low | When a paycheck is late and the money is typed as a one-off, Today jumps, because rollover built up from the unreceived pay is released at once. Example (the user's own case): $279 on Dec 15, then $1,833.93 (budget counted from Dec 1) on Dec 16 if $4,800 is typed, but $621.86 if the same $4,800 is ticked as the paycheck. | P3, P6, P7 | monthSummary.ts:880-898 (the plan rolls over expected pay), :908-919 (only a ticked paycheck restarts the period), :1050; also :379 | Fix MR-03 first. Then, under D10, take an income typed near an open payday as that pay (findBillMatch), asking "Is this Pay A?" only when it is unclear, so it restarts the run and isn't counted twice in Left (README §7). | yes: occasionally one "Is this Pay A?" question | D1, D10 | core B13 |
| MR-42 | low | The calendar rewrites a late-pay day once the pay is ticked later, which can turn a won day into a lost one. Example: Today showed $1,000 on Dec 15 and $950 was spent. After the Dec 17 tick, the calendar says $928.57, so the day is recorded as lost by $21.43. | P7 | monthSummary.ts:1226 (readingOn.asThen keeps the tick on the day it was ticked) | When replaying, treat income ticked after its due day as late on its due day (`date: due, awaitsConfirming: true`). | yes: calendar and streak keep what was shown | none - plain bug fix (README §5.5: past days are frozen; re-check after D1) | BUG-HIST-LATE |
| MR-43 | low | Plan's "Still to pay" total leaves out the Credit card row listed under it. Example: rent $1,500 and card $120. The total says $1,500, but the rows add to $1,620. | P2, P7 | useBudgetMonth.ts:103; PlanScreen.tsx:197-202, :304-307 | Show unpaidTotal + max(card owed, 0) when the card row is shown. | yes: one Plan number | none - plain bug fix (README §3: Due and C; do with MR-61) | surfaces B11 |
| MR-44 | low | Moving money into the jar shows as "Spent today" in How Today, but Spent doesn't count it as spending. Example: $50 into the jar shows "Spent today −$50"; Spent is unchanged. The math is right; only the label is wrong. | P2, P7 | monthSummary.ts:242-266 (spentTodayOf counts jar moves), shown as `how.spent_today` | Return jar moves separately and show a "Moved to savings" line. | yes: label | none - plain bug fix (README §2.3: a move is labelled "Moved to savings", never "Spent") | SB10 |
| MR-45 | low | The Undo button on Update balance says "back to $0.00 left" when undoing would leave the month $300 over. | P5 | CatchUpScreen.tsx:391 (`Math.max(plan.calculated, 0)`) | When the figure is below zero, use the over/short wording. | yes: button text | none - plain bug fix | COR-16 |
| MR-46 | low | Year shows "Over by $0.00" for a year that nets exactly $0. Example: January $3,210.45 in and $2,875.19 out; February $2,950.10 in and $3,285.36 out. The sum comes out as −0.0000000000005 because of decimal float error. | P10 | YearScreen.tsx:77, :86 (not rounded) before the sign check at :184 | Add whole minor units (cents) instead of decimals. | yes: caption | none - plain bug fix | surfaces B14 |
| MR-47 | low | Twice-a-month days that both fall past a short month's end merge into one. Example: days [30, 31] give 19 a year instead of 24; [29, 31] and [28, 30] give 23 in common years (February; 24 in leap years for [28, 30]). | P1 | recurring.ts:188-191 (both days clamped to the last day, duplicates removed); AddTransactionScreen.tsx:263-267 | When the two clamped days are the same, put the first one day earlier. | no | none - plain bug fix | INC-11 |
| MR-48 | low | With more than 20 balances typed in one month, the oldest are merged onto an earlier day, so past days in the graph change. Example: Dec 3 reads $167.85, later $250.00. | P6, P7 | monthSummary.ts:218-228 (writeBalanceSteps keeps at most 20) | Raise the cap to 31, or merge only balances from the same day. | no | none - plain bug fix | COR-14 |
| MR-49 | low | An entry edited while its first send is still in progress can be saved twice if the app is closed at that moment. Example: lunch $10 edited to $12 during the send; $22 is recorded for one lunch. | P1, P4 | outboxMerge.ts:12-17 (matches entries by content, including amount); outbox.ts:154-156 | Create each queued entry's database key when it is queued, and write with set(). | no | none - plain bug fix | surfaces B12 (B13 refuted; this fix covers it) |
| MR-50 | low | A pay template created minutes before the server's changeover moment (first launch offline, or phone clock behind) counts this month's earlier paydays as received with no tick. Example: the Dec 4 pay of $2,000 shows as in the bank: $2,000 instead of $0. | P3 | recurring.ts:52-61 (compares the phone's clock with the server's) | Treat templates created in the same month as the changeover as new (awaitsFrom = min(confirmFrom, start of the month the template was added)). | no | none - plain bug fix | INC-10 |
| MR-51 | low | The jar counts moves up to "now" while the month counts to the end of today. A move stamped a few minutes ahead (a partner's fast clock) can leave a permanent +$100 error once a balance is typed. | P1 | monthSummary.ts:156 (jarHeld: date ≤ now); savings.ts:90 | Use "before the start of tomorrow" everywhere. | no | none - plain bug fix | COR-12 |
| MR-52 | low | Live partner sync misses entries filed under another UTC month. Example: a jar move at 5pm on Dec 31 in Los Angeles is filed under 2027-01, so the partner sees it only after a full reload. No money is lost. | P7 | userData.ts:139-145 (files by the UTC month of the exact time); liveBudget.ts:50-52; useSavingsJar.ts:31-40 | File by monthPathOf(date), the same path the watcher listens to. | no | D11 | surfaces B17 |
| MR-53 | low | Fixed 0.005 thresholds ignore 3-decimal currencies. Example: a KWD bill edited from 10.000 to 10.004 isn't saved, and 10.004 counts as an exact match for 10.000. | P10 | recurring.ts:636, :764, :777; AddTransactionScreen.tsx:779-783 | Use half of the active currency's smallest unit, or compare roundMoney values. | no | none - plain bug fix | INC-13 |
| MR-54 | low | The monthly saving is rounded to 2 decimals whatever the currency (KWD 10.125 becomes 10.13). It also isn't rounded to the currency's unit when used: a JPY saving of ¥100.5 makes Left + saving exceed income by ¥0.5. | P10 | savingsPlan.ts:66, :71-74 (fixed 2-decimal cents()); monthSummary.ts:25-26 (keptBack not rounded) | Use roundMoney in cleanAmount and round keptBack to the currency's unit. | no | none - plain bug fix | SB9 |
| MR-55 | low | 3-decimal currencies: export cells show 2 decimals (KWD 1.005 shows as 1.01; JPY cells show ".00"), and AI Quick add rounds to 2 decimals (1.005 KD is saved as 1.00). | P10 | xlsx.ts:113-118 (fixed `#,##0.00` format); functions/index.js:429 (`Math.round(a*100)/100`) | Build the cell format from moneyDigits(); on the server, round to the currency's digits. | yes: export cells | none - plain bug fix | surfaces B15 |

**Fixes that touch the same code.** Do these together, in this order:
- MR-57, MR-02, MR-26 and MR-22 all change SaveNow and the jar's "this month" (monthSummary.ts:112 and :1031-1035, SavingsScreen.tsx:57-58). Fix MR-57 first.
- MR-04 and MR-57 both change Ahead (the running total to H) in cashInHand.
- MR-11, MR-12 and MR-39 all depend on the D3 bridge rule in cashInHand.
- Fix MR-03 before MR-41, MR-42 and MR-66.
- Fix MR-27 and MR-33 before MR-29.
- MR-07, MR-24 and MR-30 all need the same new "which occurrence it pays" field (`paidFor`).
- MR-08 and INC-8 (X-01) share the remainder mechanism.
- MR-43 and MR-61 both change Plan's "Still to pay".
- MR-05, MR-10, MR-58 and MR-60 all show the same short state as Today.

### Added during reconciliation (MR-56 to MR-72)

These were found while the worked examples and the consistency table were checked against the rules. Each was seen in an experiment or confirmed by reading the code.

| ID | Sev | What goes wrong (example) | Principle(s) | Root cause (file:line) | Fix (smallest) | Changes what the user sees? | Decision | Found in |
|---|---|---|---|---|---|---|---|---|
| MR-56 | medium | A gift, refund or take-out dated later becomes "payday". Example: a $200 gift dated Dec 18 makes Today and the widget say "until Dec 18", and the run before it is cut short. | P3, P6 | recurring.ts:72-77 (any income dated after today is "expected"); monthSummary.ts:381-388 (cashInHand takes expected[0] as the next payday) | Only repeating pay may set P. Later-dated one-off income stays expected, with no payday role. | yes: the "until" date and Today in these cases | none - plain bug fix | E6, numbers.md (P) |
| MR-57 | medium | A paycheck (later, or already received) that can't cover its own bills still has its saving share held now, so bills and saving compete. Example (E3): pay $1,500 on Dec 18, rent $1,700 on Dec 20. The app holds $200 for "ahead" plus $200 for saving; the rule holds $200 (bills only) plus $100 already saved. | P9, P6 | monthSummary.ts:1031-1035 (`aheadKept − ahead` added to the saving held now) | Bills come before saving: Ahead is the running total of pay − bills only, with no saving share (README §4.2), and SaveNow holds only the shares of income already received (README §3). Check H for E3: A 740 + DueBeforeP 60 + Ahead 200 + SaveNow 100 = 1,100 = B. | yes: "until payday" can be higher; Today is still limited by the month plan | D9 | E2, E3 |
| MR-58 | medium | Short is shown without the day the money runs out. Example: short $900 "until Dec 15", but the rent bounces on Dec 10. | P5 | monthSummary.ts:1083-1085 (only `short` and `until`); explainToday.ts | Work out the first day on which the bank minus the bills, in date order, goes below 0. Show it in How Today ("runs out Dec 10 (Rent)", or "already overdrawn"). | yes: one line in How Today | none - plain bug fix (README §4.2) | E40, E41, E45, E47 |
| MR-59 | low | Entries move day or month when the phone's time zone changes. Example: a $40 dinner saved at noon Dec 31 in New York reads as Jan 1 on a phone set to Auckland, so December's result and the carry change. | P1, P7 | entries store a moment (`date`) that is re-read in the current zone everywhere | Store the local calendar date (YYYY-MM-DD) with each entry; assign days and months from it. | no | none - plain bug fix (README §2.2; partners in other zones rely on it, D11) | E65 |
| MR-60 | low | On a day that is short before payday, the calendar cell and the Quick add toast show allowance minus spending ("over by 234.55") while Today shows "short 210.00 until Dec 25". | P5, P7 | QuickAddScreen.tsx:745-779; monthDays.ts:70-139 (cell = allowance − spent) | Every per-day surface shows the same short state and amount as Today ("short X until \<P\>"). | yes: the wording on those days | none - plain bug fix (README §4.2) | surfaces.md (NEW-3) |
| MR-61 | low | Plan's "Still to pay" is its own sum of repeating bills, so spending entered ahead for a later day is missing, though How Today calls the other figure "Bills still to pay". | P2, P7 | useBudgetMonth.ts:88-103 (unpaidTotal) vs monthSummary.ts:304 (billsStillDue) | Plan uses billsStillDue, which is Due (README §3), plus max(card owed, 0) when the card row is shown (MR-43). | yes: Plan's total in these cases | none - plain bug fix | surfaces.md (NEW-6) |
| MR-62 | low | Year's bar for this month leaves out an earlier overspend (behind), and In/Out leave out savings moves while Left includes them. | P2, P7 | YearScreen.tsx:49-86 | Year: In = received, Out = spent, Left = each ended month's result; savings moves appear as transfers. This month's bar shows L (README §4.1, which includes Behind), labelled "so far". | yes: Year numbers | D12 | surfaces.md (NEW-2) |
| MR-63 | low | The saving screen's "more than this month has left (X)" ignores an earlier overspend and isn't rounded. | P2, P10 | SavingsGoalScreen.tsx:53-87 | Use L (README §4.1) from monthFigures. | yes: that one figure | none - plain bug fix | surfaces.md (NEW-7) |
| MR-64 | medium | A refund larger than today's spending, or a bill settled or lowered below its planned amount, is spread over the whole month, so today and tomorrow disagree. Example (E24): lunch $30, refund $50, today's amount $680. Today shows $690.32, then tomorrow $780, as if $700 had been left today. | P6, P7 | monthSummary.ts rolling (refund excess added to the run's pool from its start) | The excess ($20 here) is new money shared from today over the days left, never handed to past days (README §5.2 rule 5). | yes: Today on refund days | D16 | E24, E25 |
| MR-65 | medium | How Today's month-basis total shows Left to spend this month while the money until payday is lower, so the screen's total is more than "Can I afford it?" allows. Example (sample, Dec 10): total $2,004.70, afford most $1,672.64. | P7, P8 | explainToday.ts:89-106 (month branch uses L) | Show A as the total, headed "until \<P\>", whenever A < L (D4, README §6). The month total stays L otherwise (README §4.1). | yes: How Today heading and total | D4 | surfaces.md (NEW-4) |
| MR-66 | low | Update balance names a late paycheck's own past date ("Until Dec 15"), while Today, the widget and reminders say "until Dec 18". | P7 | correction.ts:218 (`cash.next.date`) vs `waiting.until` | Every "until \<date\>" comes from one function and is P, the next on-time repeating payday (README §4.2, D1, D2). | yes: the date on Update balance | none - plain bug fix (README §4.2) | surfaces.md (NEW-1) |
| MR-67 | medium | One-off income entered ahead of its date counts as received on that date without a tick. Example (E6): a promised $400 gig dated Dec 23 never pays; on Dec 23 the app's bank is $1,300 against a real $900, Today is $80 too high and afford's most $399.91 too high. | P3, P5 | recurring.ts:72-77 (only repeating pay waits for a tick) | Income entered ahead of its date stays expected until ticked, also after its date. Typing income on or after its date counts as confirming it. | yes: such income waits for a tick | D1 | E6 |
| MR-68 | low | Expected one-off income lowers the saving held now. Example (E6): received $1,600, promised gig $400, saving $100: the app holds $80 instead of $100. | P3 | monthSummary.ts:112 and :923-936 (savingBase and the share divisor include expected one-off income) | Divide only by received income plus expected repeating pay (README §3). | yes: "until payday" slightly lower | D9 | E6 |
| MR-69 | low | A credit on the card is counted as cash for bank bills. Example (E25 variant): a $40 refund to a card with nothing owed raises the money until payday from $1,200 to $1,240 (afford most $1,239.95). | P1, P8 | monthSummary.ts cashInHand subtracts the signed card owed | Subtract max(C, 0); show a card credit on the Card screen only. | yes: in these cases only | none - plain bug fix | E25 |
| MR-70 | low | The saving held before payday counts bills already taken by autopay as still due before payday (dueFirst). The money is also left out of "paid", so the net is the same today, but How Today lists the bill twice. | P2 | monthSummary.ts:405-408 (`owing` includes autopaid occurrences) | Leave autopaid occurrences out of dueFirst and count them as paid. | yes: How Today lines only | none - plain bug fix | E2 |
| MR-71 | low | Bill reminders skip overdue bills, autopay bills and the credit card. A bill already late gets no reminder. | P5, P7 | billReminders.ts (only unpaid, non-autopay bills within 35 days, from today on) | Include overdue bills (once) and the card due date. | yes: more reminders | none - plain bug fix | surfaces.md |
| MR-72 | low | The payday notification's "With it" amount is an estimate assuming the pay arrives, but it reads like a fact. | P3 | budgetReminders.ts (payday text) | Say "when it arrives", or compute it only after the tick. | yes: wording | none - plain bug fix | surfaces.md |

### Added by the 110,000-budget rerun (big-runs and finish-fixes, 2026-12-18; MR-73 to MR-77)

Found by Run A (seed 20261216, the original 110,000 budgets), shrunk, written out by hand in tests/regressionsBigRuns.test.mts and saved under tests/money/found/ (locked in fixed.json). Each failed on the code of the start of its stage and passes now.

| ID | Sev | What goes wrong (example) | Principle(s) | Root cause (file:line) | Fix (smallest) | Changes what the user sees? | Decision | Found in |
|---|---|---|---|---|---|---|---|---|
| MR-73 | high | A bill answered "Yes, already in this balance" and then paid with another amount dated the month before is counted twice. Example (#7771, BHD): balance −40.864 on Apr 1 with Streaming answered Yes; paid 51.566 dated Mar 30. B −92.430 instead of −40.864. | P1, P3 | balanceMoment.ts `notHeldSince` (the payment came on top of the balance's pin while the answer's tick left its correction) | A payment that replaces an answer's tick is left out of notHeldSince. | yes: B, L, A on such budgets | D19 point 5, D22 | big-runs BR-1 (fixed in that stage) |
| MR-74 | low | A second balance in a month saved the first as a step without its anchor, so every later migration run wrote "…:anchor" into a version-2 budget (nothing moved; the stored data changed on each run). | P8 (idempotency) | monthSummary.ts `balanceStepsOf` / `writeBalanceSteps` (anchor dropped) | Keep the third part ("at:change:anchor") when steps are read and written again. | no | D20, §10.6, §11 | big-runs BR-2 (fixed in that stage) |
| MR-75 | high | An Apple Pay purchase bought on a balance's own day before the balance was typed, and reaching the budget after it, was never asked about and was counted on top of the balance even when the person said it was already in it. Example (#70915, OMR): balance 565.093 at 09:36; Hardware 38.311 bought 07:32, arrived 11:12, answered Yes. B 526.782 instead of 565.093. | P1, P3 | balanceMoment.ts `isAfterBalance` (only an import made on a later day was asked about) | A same-day import with `purchasedAt` before the balance is asked about (D7); answered Yes, the balance holds it. Unanswered or No: unchanged (cautious). | yes: the D7 question for such imports; B, L, A after a Yes | D7, D22 | finish-fixes BR-3 |
| MR-76 | high | Deleting or editing a card entry (purchase, refund to the card, payment) of an earlier month after a balance moved B by the card change, though card entries have no bank effect. Example (#2217, USD): balance −4,157.65 on May 1; the Apr 30 card purchase of 299.55 deleted. B −4,457.20 instead of −4,157.65. | P3, P8 | correction.ts / monthSummary.ts `carriedOf` / savings.ts `carryOf`: what earlier months left was pinned at the balance (`carriedAt`) but the card (C) was read live | The balance also keeps what was owed on cards at its month's start (`cardPastAt`, README §11); a change to it since comes off the pinned figure, so B stays and R and C move. Balances saved before keep the old reading. | yes: B, L, A after such an edit | D22 points 1–3 | finish-fixes BR-4 |
| MR-77 | high | Spending entered ahead for a balance's day and answered "No, not yet" was read as made at the next day's start: with a payday the next day it was not held before payday (A too high by the whole purchase), and on a month's last day it fell into the next month. Example (#50768, KRW): Coffee 307,999 entered ahead for Aug 31, answered No; payday Sep 1. A 11,312,179 instead of 11,004,180. | P3, P5, P6 | balanceMoment.ts `sameDayEntryReading` (date moved to the next day's start) | Keep it on its own day, held (Due, DueBeforeP, cash) until the day ends (`heldUntil`, read time only), then out of B and counted in its own month. | yes: A, Today, DueBeforeP on such days | D19 point 2 | finish-fixes BR-6 |
| MR-78 | low | A second balance in a month changed the calendar's figures (and the week strip's) for the days before it: those days were read from the newer balance's steps with the newer balance's pins (what earlier months left, `carriedAt`), not from the earlier balance as it stood, so an entry answered "already in" the earlier balance, or an earlier month's entry added after it, counted twice there. Example (#1, JPY): balances 468,477 on Mar 17 and Mar 19, a 9,379 dinner of Mar 14 answered Yes in between; Mar 17 showed 31,232 to spend, then 30,607 after the Mar 19 balance. | P7 (frozen) | monthDays.ts `dayReader` (a day before a balance read through `readingOn`'s steps of the later balance) | Read each past day without the balances given on later days: the earlier balances are kept, so the day reads exactly what it showed. | yes: calendar and week strip | README §5.5 (past days are frozen), D22 point 4 | six-checks SC-1 |
| MR-79 | high | An autopay answered "No, not yet" at a balance given on a month's last day was never paid: the month's result was read a moment before the payment (at the end of the day) and the next month did not owe it either. Example (#0, EUR): Phone 40.61 answered No on Feb 29; Mar 1 B 2,263.22 instead of 2,222.61, and L too high by 40.61 from then on. | P2 | savings.ts `carryOf` (`isAutoPaid(tx, monthEnd - 1)`) | Read the month's autopays at the month's end itself, as held spending already is (`isHeldDue(tx, monthEnd)`). | yes: B, L, A from the next month | D19 point 2 | six-checks SC-2 |
| MR-80 | high | Deleting or editing a card purchase dated before card tracking began (Dec 1, 2026: paid from the bank) after a balance moved B by the purchase: the balance's inside total left it out as a card entry, while the month counted it from the bank. Reachable for every existing customer with a balance from before December and a purchase marked Credit before it. Example: a Nov 5 purchase of 100.00 deleted on Dec 20 after a Nov 10 balance of 800.00; B 900.00 instead of 800.00. | P10 B | balanceMoment.ts `rowEffectAt`, `bankChangeOf`, `cardResultOf` (every "Credit" entry read as on the card) | Only entries dated from card tracking on are card entries; earlier ones are bank entries (`onTrackedCard`). | yes: B, L, A | README §3 rulings, D22 | six-checks SC-3 |
| MR-81 | high | A bill's payment typed ahead for a balance's day and not answered there (read as paid at the next day's start, D19 point 4) was counted inside that day's balance anyway, so deleting or editing it after the balance moved B by the payment. Example (#75007, KWD): Internet 16.135 typed ahead for Apr 29, balance 994.506 that evening, payment deleted: B 978.371. | P10 B | balanceMoment.ts `insideOf` (moneyDayOf named the occurrence's day, not the read date) | An entry read as dated the next day's start is not inside its own day's balance; inside a later day's. | yes: B, L, A after such a change | D19 point 4, D22 | six-checks SC-4 |
| MR-82 | medium | A refund to the card dated before a card "set" of the month before a balance, entered after the balance, raised B (and L) by the refund: the card counts it inside the set (it does not move), but its result came on top of the balance's pin as bank money. Example (#50103, KWD): refund 5.483 dated Sep 30 before the Sep 30 set, entered after an Oct 1 balance; B +5.483. | P10 delta | balanceMoment.ts `notHeldSince`; creditCard.ts `cardPastShiftOf` (left out entries that came after the balance) | With the card pin, count earlier months' card entries by what the card took up of them (cardPastShiftOf over every entry); notHeldSince leaves them to it. | yes: B, L, A | README §3 rulings (sets), D21, D22 | six-checks SC-5 |
| MR-83 | medium | Migration step M3 worked each legacy balance's anchor out from the data as it was before the step. A run cut off part-way (each entry is its own database write: the app closed, offline) and finished by the next one read the "not in the balance" records and anchors the first part had written, and stored other anchors than one whole run: B or S at the update moved by a missed paycheck. Example (#194, BHD): cut after 5 of 11 writes, the Mar 20 balance anchored at 2,531.916 instead of 2,373.407. | P9 (interrupted) | migrations.ts `M3` (balanceJustAfter read `data` with the earlier writes of a cut-off run) | Read every anchor from the data as before M3 (`beforeM3`: M3's own records read away), so a finished cut-off run stores exactly what one whole run stores. | yes: B, S, R at the update after an interrupted migration | §10.2 M3, §10.5, §10.6 | six-checks SC-6 |

## 2. Refuted or uncertain items

- **X-01 · INC-8 (uncertain):** A payment up to 25% below a bill settles it in full (rent $1,000 paid against $1,200 hides the $200 still owed). That is right for bills that vary, like electric, and wrong for fixed ones, like rent, and the app can't tell them apart. D10 settles it: a short payment leaves the rest due (here $200), unless the bill is marked "amount varies". It reuses MR-08's remainder row.
- **SB5 (MR-34, uncertain):** After a reset every dollar is still counted once. Whether found money goes to savings or to spending was a policy choice; D18 settles it: the reset keeps the earlier overspend and keeps savings reserved.
- **COR-13 (MR-22, refuted):** This verifier called counting corrections in the saving base a policy choice (no money is created). SB6 (MR-22) and core B8(b) (MR-22) confirmed the same code fact against keptBack's own "none without income" rule, and D9 (README §3, SaveM) leaves corrections out. The conflict is settled by D9.
- **X-02 · COR-15 (refuted):** Switching currency does not change stored amounts; switching back restores 279.55. The real rounding mismatch is surfaces B9 (MR-37). README §2.1: changing the currency relabels amounts, never converts them.
- **X-03 · CB7 (refuted):** The "unseen card debt" prompt is needed to tell two cases apart, and answering it changes nothing when the money was already counted. Its variant (a November payment absorbing December purchases) is in CB5 (MR-28), decided by D17.
- **X-04 · surfaces B7 (refuted):** The widget and the graph answer different questions: "as known now" versus "assuming scheduled pay arrives". On the day an entry is shown, the widget matches Today. README §5.5 now defines both: the graph assumes scheduled pay arrives on its day; the widget shows only what is known now.
- **X-05 · surfaces B13 (refuted):** Two identical waiting entries made in the same millisecond can't come from any real flow. The surfaces B12 (MR-49) fix removes the case anyway.
- **X-06 · surfaces B18 (refuted):** Offline, reminders already use the plan saved on the phone. The fallback `catch` is almost never reached.
- **X-07 · core B14 (refuted):** Counting pay as received without a tick applies only before the changeover moment, which every budget sets on its first sync. Direct deposit is something the user switches on. An optional guard for reminders when the plan can't be read is enough.
- **X-08 · IDENTITY (refuted in 5 areas):** This is a check, not a bug. The draft 4-part identity was wrong. The corrected one, check M `B + Exp = L + Due + SaveM + S + C`, is in README §3 and held to the cent in the verifiers' checks. README §3 adds check H, `B = A + DueBeforeP + Ahead + SaveNow + max(C, 0) + max(Moved, 0)`. It breaks only under MR-13, MR-29 and MR-51.

## Audit id index

Every id from the audit and where it went. `core-B` and `surf-B` separate the two audits that both used B1–B18.

| Audit id | Area | In register |
|---|---|---|
| INC-1 | income-recurring | MR-03 |
| INC-2 | income-recurring | MR-07 |
| INC-3 | income-recurring | MR-08 |
| INC-4 | income-recurring | MR-14 |
| INC-5 | income-recurring | MR-04 |
| INC-6 | income-recurring | MR-30 |
| INC-7 | income-recurring | MR-08 |
| INC-8 | income-recurring | X-01 (uncertain; D10, shares MR-08 remainder fix) |
| INC-9 | income-recurring | MR-31 |
| INC-10 | income-recurring | MR-50 |
| INC-11 | income-recurring | MR-47 |
| INC-12 | income-recurring | MR-30 |
| INC-13 | income-recurring | MR-53 |
| COR-1 | correction-balance | MR-01 |
| COR-2 | correction-balance | MR-01 |
| COR-3 | correction-balance | MR-10 |
| COR-4 | correction-balance | MR-05 |
| COR-5 | correction-balance | MR-06 |
| COR-6 | correction-balance | MR-25 |
| COR-7 | correction-balance | MR-13 |
| COR-8 | correction-balance | MR-38 |
| COR-9 | correction-balance | MR-24 |
| COR-10 | correction-balance | MR-29 |
| COR-11 | correction-balance | MR-03 |
| COR-12 | correction-balance | MR-51 |
| COR-13 | correction-balance | MR-22 (refuted here; confirmed via SB6/core B8b) |
| COR-14 | correction-balance | MR-48 |
| COR-15 | correction-balance | X-02 (refuted; related MR-37) |
| COR-16 | correction-balance | MR-45 |
| COR-17 | correction-balance | MR-40 |
| BUG-CLAMP | daily | MR-09 |
| BUG-GRAPH-SHORT | daily | MR-21 |
| BUG-HOW-REFUND | daily | MR-20 |
| BUG-LATE | daily | MR-03 |
| BUG-AFFORD-NULL | daily | MR-23 |
| BUG-AFFORD-CENTS | daily | MR-40 |
| BUG-XMONTH | daily | MR-04 |
| BUG-HIST-LATE | daily | MR-42 |
| BUG-GRAPH-AHEAD | daily | MR-21 |
| SB1 | card-savings | MR-02 |
| SB2 | card-savings | MR-12 |
| CB1 | card-savings | MR-15 |
| SB3 | card-savings | MR-11 |
| CB2 | card-savings | MR-27 |
| CB3 | card-savings | MR-32 |
| CB4 | card-savings | MR-33 |
| CB5 | card-savings | MR-28 |
| CB6 | card-savings | MR-29 |
| SB4 | card-savings | MR-26 |
| SB5 | card-savings | MR-34 (uncertain) |
| SB6 | card-savings | MR-22 |
| SB7 | card-savings | MR-26 |
| SB8 | card-savings | MR-35 |
| SB9 | card-savings | MR-54 |
| SB10 | card-savings | MR-44 |
| CB7 | card-savings | X-03 (refuted; variant in MR-28) |
| SB11 | card-savings | MR-39 |
| surf-B1 | surfaces-money | MR-18 |
| surf-B2 | surfaces-money | MR-16 |
| surf-B3 | surfaces-money | MR-17 |
| surf-B4 | surfaces-money | MR-03 |
| surf-B5 | surfaces-money | MR-19 |
| surf-B6 | surfaces-money | MR-35 |
| surf-B7 | surfaces-money | X-04 (refuted) |
| surf-B8 | surfaces-money | MR-05 |
| surf-B9 | surfaces-money | MR-37 |
| surf-B10 | surfaces-money | MR-36 |
| surf-B11 | surfaces-money | MR-43 |
| surf-B12 | surfaces-money | MR-49 |
| surf-B13 | surfaces-money | X-05 (refuted; covered by MR-49 fix) |
| surf-B14 | surfaces-money | MR-46 |
| surf-B15 | surfaces-money | MR-55 |
| surf-B16 | surfaces-money | MR-21 |
| surf-B17 | surfaces-money | MR-52 |
| surf-B18 | surfaces-money | X-06 (refuted) |
| core-B1 | core-month | MR-12 |
| core-B2 | core-month | MR-03 |
| core-B3 | core-month | MR-04 |
| core-B4 | core-month | MR-13 |
| core-B5 | core-month | MR-09 |
| core-B6 | core-month | MR-24 |
| core-B7 | core-month | MR-14 |
| core-B8 | core-month | MR-02 (part a) + MR-22 (part b) |
| core-B9 | core-month | MR-26 |
| core-B10 | core-month | MR-20 |
| core-B11 | core-month | MR-34 |
| core-B12 | core-month | MR-19 |
| core-B13 | core-month | MR-41 |
| core-B14 | core-month | X-07 (refuted) |
| core-B15 | core-month | MR-37 |
