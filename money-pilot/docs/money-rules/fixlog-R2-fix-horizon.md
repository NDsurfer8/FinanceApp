# Fix log R2: stage fix-horizon (2026-12-17)

Scope: D23 (the horizon, class H), MR-64 (its open half: a bill settled lower), D24 (the graph: a dragged day never moves the days before it; the user's own report). Nothing committed or deployed. No npm packages, no package files, no locales, no models touched.

## What changed

### D24: the graph (the user's report)

> "when the next day in the graph is pulled down it pulls down the previous day ... this was fixed before, make sure it stays fixed"

- `monthSummary.daysAhead`: the earlier behaviour is back. A day before the dragged one is read without the tried spend (`use = withSpend && ahead >= tried.ahead ? withSpend : untried`).
- `monthSummary.graphDays`: today moves only when today itself is dragged (`tried.ahead === 0`); dragging today is entering the spend now (E47).
- `monthSummary.withTriedSpend`: the tried purchase is made on its own day (`createdAt` = the start of that day, or now for today), README §5.5.
- It stays fixed:
  - `tests/regressionsDecisions.test.mts`: both D24 tests are now active (E80; the E46/E47 budget with a payday and short days).
  - `tests/graphDays.test.mts` and `tests/regressions.test.mts`: the older expectation is back (tomorrow 200, not 195.45; today 100, not 97.73). Logged in test-changes.md (rule 2, D24).
  - P7 now enforces D24 on every generated budget.
- P7, 300-scenario run: **before** 301 of 330 scenarios failed (822 of 16,009 checks; "before" sub-check 635 of 791, 633 understated). **After** 5 of 330 (7 of 18,665 checks), none of them a day before the dragged one (see "Remaining").

### D23: the horizon

- `monthSummary.windowOf` (new, private): the D23 window in minor units:
  - E_min = P ⊕ 1 month;
  - Cap = max(E_min, (today ⊕ 13 months) − 1 day);
  - d* = the last day at the lowest cash(t) (ties go to the later day);
  - H = max(E_min, d*) + 1 day;
  - Ahead = how far the days from P to H − 1 dip below cash(P − 1).
  - It never runs past the last month it was given (`known`). Without `later`, an empty stretch past the month's end would only look like months with no bills.
  - cash(t) changes only on days with an item, so d* is found from those days. The day-by-day series is built only up to H − 1.
- `cashInHand`: P as before; H, Ahead, cash(t), A and the run-out day now come from `windowOf`. A is always the lowest cash(t). The audited fallback `available = lowest === Infinity ? … : lowest` is gone: the window always holds today. Days, due days and amounts are worked out once per call, and the period bills use running totals.
- `cashWithoutPay` (no repeating pay): the same window with P = the 1st of next month. It has a new last parameter `later` and returns P, H, DueBeforeP, Ahead, Short, cash(t) and the run-out day like `cashInHand`. SaveNow's cap is now max(0, in hand − DueBeforeP − Ahead) (README §3), in minor units.
- `laterMonthsOf`: by default 13 months (`LATER_MONTHS`), enough for the cap and for P ⊕ 1 month with yearly pay.
- `spendableToday`:
  - With pay, the deadline run (§5.1) uses the whole window.
  - With no repeating pay, the money is shared over the days to P − 1 (the month), and every later obligation up to the cap is held through A (today ≤ A). See "Reading chosen" below.
  - The deadline run's final rounding reads the figure to a millionth of a unit first, as `roundMoney` does. Shares are added in floating point, and an exact half unit could round the wrong way. That gave seven ±1-unit P7 failures.
- `tests/money/toApp.ts`: when no repeating pay is waiting, P, H, DueBeforeP, Ahead, cash(t), Short and the run-out day are read from `cashWithoutPay`, with `later` and the card, so P2 compares them too.
- D23 regression tests E75 weekly, E76 biweekly, E77 twice-monthly, E78 monthly and E79 irregular: strict fail before, pass after, **active**. They also pass with TZ set to Honolulu, Auckland, New York and UTC.
- P2, 300 scenarios, sub-check H: **before** 4,281 of 4,312 checks failed (307 scenarios, all "D23 class H"). **After** 2 of 4,485 (1 scenario, #296), caused by D19 (pay answered "No" counted as received). The pay status differs, so P differs, so H differs.

### MR-64: a bill settled lower

- `recurring.withSettledLower` (new): for a bill whose amount varies, paid below its planned amount, the last payment for that occurrence is marked `settledLower` = planned − paid. Planned is the template's value for that slot. Nothing is saved.
- `summarizeMonth`: one wrapper call around `counted`, so every surface gets the mark.
- `arrivalsEachDay`: `settledLower` is new money on the payment's own day (README §5.1, D16). It is the same mechanism as the refund excess, so it is never handed to earlier days. Readings of past days ignore it, because a later tick is moved back to its due day as an occurrence.
- Test: "MR-64: a bill that 'varies' settled lower …" (E23: today 680.63, tomorrow 761.25) failed strictly at 685.16 and now passes. It is **active**. The refund half (regressions8) still passes.
- Not covered: a bill lowered by editing the template. The app stores no moment for an edit (`monthOverrides` has no time), so there is no day to share it from. It is the month's plan from the start of the month. The README §5.1 list names only "a bill settled lower".

### Performance

The window is about 400 days instead of about 45. Work was cut back to roughly the old level:
- each item's days and amounts are cached within a call;
- period bills use running totals;
- d* is found from change days only;
- the cash series is divided exactly, with no `roundMoney` per point;
- the series is built only up to H.

The 300-scenario run now takes 1,189–1,443 ms per scenario per core, against 1,026 before. The first draft took 5,260 ms.

## Reading chosen (README conflict, for the rules stage)

README §5.1 and D23 point 1 ("§5.1 uses the same window") together say that with no repeating pay the daily share s spreads the money to Cap. With no bills, cash(t) is flat, so ties put d* at the Cap. E80, the worked example of D24, shows such a budget at 100.00 a day.

The literal reading would give 2,200 ÷ 396 = 5.56 a day. It would change 41 older tests and every no-pay budget's daily amount, and PROPOSED P-5 is still open.

The reading built here:
- the no-pay share runs to P − 1, the month, as E80 and the old tests have it;
- every obligation up to the Cap is still held, because today is never more than A, and A is the strict D23 figure;
- spending what is shown therefore never makes any cash(t) up to the Cap negative (§5.4).

**The rules stage should confirm this reading or change E80.**

## Older tests changed (rule 2, all in test-changes.md)

| File | Test | Reason |
|---|---|---|
| graphDays.test.mts | the tried spend on a coming day | D24 |
| regressions.test.mts | the spend tried on a coming day (195.45 → 200) | D24 |
| afford.test.mts | 5 verdict tests: the 3,100 becomes a ticked monthly paycheck. A new assertion: the one-off version gives "no", most 0 | D23, E79 |
| regressions5.test.mts | MR-40: the same input change; most stays 2,100.00 | D23 |
| regressions.test.mts | bank-balance breakdown: Ahead −122 → −1,506, total 298 → −1,086 (a yearly deficit to the Cap, hand-worked) | D23 |
| rollover.test.mts | the balance preview when the month is over: the deeper shortfall, 29,800 until Dec 16, is shown | D23 + §4.2 |
| savingsPlan.test.mts | December figures compared without `today`. January's paychecks keep back their own month's saving inside the window | D23, §4.2 |

## Regression tests

| Test | Strict before | Now |
|---|---|---|
| D23 E75, E76, E77, E78, E79 | fail | pass, active |
| D24 E80; D24 with a payday and short days | fail | pass, active |
| MR-64 bill settled lower | fail (685.16) | pass, active |
| P3 todayLeft (#681, #335) | fail | still fails, todo: no-pay "short" display (NEEDS 1) |
| time zones (D19, D22, D23, D24) | fail | still fails on its D19 part (another stage). Its D23 and D24 parts pass in all four zones |

## 300-scenario property runs (seed 20261216, 300 New York + 30 Auckland)

Other stages were changing the app during the run, so the "after" column includes their work.

| Property | Before (scenarios failed / evaluated; checks failed / checks) | After |
|---|---|---|
| P1 | 0 / 330; 0 / 40,365 | 0 / 330; 0 / 40,365 |
| P2 | 329 / 330; 15,546 / 97,632 | 126 / 330; 3,713 / 98,670 |
| P3 | 264 / 330; 688 / 39,363 | 71 / 330; 246 / 39,588 |
| P4 | 2 / 219; 2 / 13,885 | 0 / 219; 0 / 13,935 |
| P5 | 41 / 330; 331 / 3,768 | 23 / 330; 105 / 3,768 |
| P6 | 0 / 329; 0 / 10,080 | 0 / 329; 0 / 10,080 |
| P7 | 301 / 330; 822 / 16,009 | 5 / 330; 7 / 18,665 |
| P8 | 67 / 330; 170 / 1,812 | 30 / 330; 38 / 1,733 |
| P9 | 66 / 66; 66 / 140 | 2 / 66; 4 / 611 |
| P10 | 119 / 234; 595 / 11,400 | 75 / 234; 278 / 11,400 |
| P11 | 31 / 114; 34 / 342 | 13 / 114; 14 / 342 |

## Remaining, by root cause (this stage's area)

| Root cause | Frequency (300-scenario run) | Over / under | Money (minor units) | Severity | Smallest example |
|---|---|---|---|---|---|
| R1. No repeating pay and A < 0: Today shows 0, not "short X until P" | P3 todayLeft 93 checks in 19 scenarios; P5 noShortfall about 73 of the 91 checks. Never a positive amount (P5 todayPositive for no-pay: 0) | the shortfall is hidden (overstated by −A) | P5 noShortfall: max 32,308,317, median 2,292,592, p95 9,289,924 | medium: nothing is offered to spend, but the shortfall is not said | regressionsDecisions "P3 todayLeft" #681: KWD, no pay, balance −281.364; Today shows 0 instead of short 281.364 |
| R2. P7 dayD/after on a day "into your savings": the drag tips the month to "over by", which leaves out the saving (shortfallOf) | 2 scenarios (#151, #266), 4 checks | app shows less negative than P7's ud − x | max 132,035 | low: the app follows README §4.1 and shortfallOf; P7's expectation is too strict | #266 2029-01-20, drag 44,063 on +8 |
| R3. P7 dayD when the saving cap absorbs the drag: A stays 0, and the day shows "short 0" / nothing left | 3 scenarios (#185, #196, #202), 3 checks | P7 expects below 0 | max 64,198; median 5 | low: README §3 SaveNow cap; the display wording needs a rule | #196: drag 5 on a day showing 0 |
| R4. Rcv of the model and the app differ (pay before the first day of use, two different ticks of one pay, a pay-the-rest entered for a later day), so this month's saving shares, and cash(t), differ. The window itself agrees | 17 of 4,175 check moments where B, C, S, U, SaveHeld, DueBeforeP and P agree (scenarios #41, #51, #94, #171, #180, #222) | both | 1 (#94) to 40,991 (#41) per day of cash(t); A up to 15,616 (#171) | other stages (Rcv: D19, D11, history; D10 pay-the-rest) | #94 2028-05-13: two ticks 108,636 and 108,626 of one pay |

Four-zone scan of H, P, cash(t), Ahead, A and the run-out day at every check moment where the inputs (B, C, S, U, SaveHeld, DueBeforeP, P) agree with the model:

| Zone | Scenarios | Moments | Mismatches | Cause |
|---|---|---|---|---|
| New York | #0–#299 | 4,175 | 17 | all R4 |
| Honolulu | #0–#99 | 1,209 | 10 | all R4 |
| Auckland | #0–#99 | 1,209 | 10 | all R4 |
| UTC | #0–#99 | 1,209 | 10 | all R4 |

None of them is the window.

## NEEDS FROM OTHER STAGES

1. **Today / UI stage, and the user (PROPOSED P-5):** with no repeating pay and A < 0, Today must say "short X until \<P\>" (README §4.2).
   - The engine has no `waiting` without pay, and TodayScreen's pay line (`home.pay_arrives_in`) would print "$0.00 arrives in … days".
   - Building it needs a `waiting` for no-pay budgets plus a guard in TodayScreen, or P-5's label "(a)".
   - Until then, Today shows 0, never a positive amount (R1).
2. **Spent headline, `src/services/spentLeft.ts` `headlineOf`:** it calls `cashWithoutPay(…)` without `card` or `later`, so a no-pay budget's Spent "Left" uses one month while Today and "Can I afford it?" use the D23 window. That overstates. One-line fix: `cashWithoutPay(figures.month.income, figures.month.expenses, now, figures.carry, figures.saving, left, figures.card, figures.later).available`, or simply `figures.available`.
3. **Update balance, `src/services/correction.ts` `leftToSpend`:** with no repeating pay the preview shows L, not A. It should show the D23 figure, as Today does (`cashWithoutPay` with `fig.card` and `fig.later`).
4. **D10 / payRest stage:** `tests/money/found/P8_verdict@most_payRest.json` (locked "fixed") fails again. A partner's "pay the rest" of a bill is saved as a plain expense, not linked (Due 54,408 against the model's 48,378). Before D23 the one-month A hid it. This is MR-08 / D10, not the window. This stage reopened the file in found/fixed.json under D23 (logged in test-changes.md), so it is a todo until the linking is fixed. Nothing was removed from `fixed`.
5. **Harness (P7):**
   - R2: on a day "into your savings", the dragged day should be checked against shortfallOf, not ud − x.
   - R3: decide whether a day whose saving cap absorbs the drag ("short 0") is a pass.
   - Lock the now-passing P7 found files (`MONEY_FOUND_LOCK=update`), so the D24 fix stays locked as the user asked.
6. **Rules stage:** confirm the no-pay reading above, or change E80; and decide R3's wording.

## Risks

- D23 is strict as the README says. A budget whose bills exceed its pay over the year now holds up to 13 months of that deficit (for example −1,506 in the bank-balance test, −29,800 in the preview test). A no-pay budget with any monthly bill is short until P-5 is decided (E79). Users will see this at once.
- A later month's goal now changes today's share when the window reaches its paychecks (savingsPlan test).
- The calendar recomputes past days with the new horizon (readingOn uses the same engine).

## Translations

None: no new strings.
