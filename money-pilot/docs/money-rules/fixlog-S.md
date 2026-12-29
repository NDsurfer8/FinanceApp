# Fix log: stage S (screens, Year, export, reminders, outbox, live sync, currency)

Files changed (all owned by this stage, or new):
- Services: `budgetStatus.ts`, `checkIn.ts`, `notifyText.ts`, `budgetReminders.ts`, `billReminders.ts`, `exportData.ts`, `xlsx.ts`, `outbox.ts`, `outboxMerge.ts`, `liveMerge.ts`.
- Hooks: `useExportData.ts`, `useTodayWidget.ts` (only the detail line; the spendableToday call is untouched).
- Screens: `YearScreen.tsx`, `ExpensesScreen.tsx` (Spent), `PlanScreen.tsx`, `SavingsGoalScreen.tsx`.
- Utils: `currency.ts` (fallback decimals only).
- New pure files:
  - `src/services/monthResult.ts`: `monthIsTracked`, `pastMonthResult`, `monthMoney`, `firstDayOfUse`, `unitsOf` / `fromUnits`.
  - `src/services/yearFigures.ts`: `yearFigures`, `yearMonth`, `yearSummary`, `plannedLeft`.
  - `src/services/yearSummary.ts`: re-exports `yearSummary`, the name MR-46's test expects.
  - `src/services/spentLeft.ts`: `leftToSpendHeadline`, `headlineOf` (D4/D5).
  - `src/services/planFigures.ts`: `stillToPay`, `planStillToPay`, `leftBeforeSaving`.
  - `src/services/billReminderPlan.ts`: `billsToRemind`.
  - `src/utils/budgetCurrency.ts`: `budgetCurrency`, `cleanCurrency`, `isCurrencyCode`.
- Tests: the todo wrappers of 12 regression tests (listed below), and `tests/export.test.mts` (2 tests, logged in test-changes.md).

Every regression test below was run with `REGRESSION_STRICT=1` before any change, and all 17 MRs' tests failed. MR-55's AI half already passed (functions/index.js, another track). Every figure comes from the engine's functions: monthFigures, cashInHand / spendableToday (`today.waiting`), cashWithoutPay, billsStillDue, carryOf, summarizeMonth and cardOwed. No screen has a formula of its own.

## Per MR

| MR | Status | What changed (file:function) | Proof |
|---|---|---|---|
| MR-05 | fixed | budgetStatus.ts: `untilPayday.short` (from `today.waiting.short`), `shortUntilText`. `budgetMessage` says "You're $X short until <P>." first. While pay is still to come, that is also the deeper case when the month is over. checkIn.ts: `checkInBody` says the same (optional `words.shortUntil`, else notify.short_until); `isTight` counts it. Thresholds are one minor unit (`> 0` on rounded figures), not 0.01. | regressions1 "MR-05", **activated** |
| MR-16 | fixed in Year, export and search; **test not activated** | monthResult.ts:`monthIsTracked` (a month counts when it has an entry the person made, or is automatic-only with a later balance, D14) and `firstDayOfUse` (repeating rows dated before it are history). exportData.ts:`entriesToExport` skips ended months that are not tracked, plus history rows. Search uses it. yearFigures shows such months empty. | regressions2 "MR-16": the export half passes. It stops at `savings.monthIsTracked`, which the test wants from savings.ts (not this stage's file). With the one-line re-export in NEEDS 1 it passes (scratch copy). **Left todo.** |
| MR-17 | fixed in Year and Spent; **test not activated** | monthResult.ts:`pastMonthResult` / `monthMoney`: result(m) = received − spent − older card balance. Pay that never came and unpaid bills are left out (README §3, D8, D12). Year and Spent's past months use it. | regressions2 "MR-17": passes with the re-export from savings.ts (NEEDS 1, scratch). **Left todo.** Today's past-month panel (useBudgetMonth) is NEEDS 4. |
| MR-19 | fixed (D5) | spentLeft.ts:`leftToSpendHeadline` / `headlineOf` = min(A, L). A and P come from `today.waiting`, or with no repeating pay from cashWithoutPay with P = the 1st of next month. `until` = P when A < L. Spent shows it under How Today's own words: "Left until payday · <P>" (`how.have_until`) or "Left this month" (`how.have_month`). It replaces the cash figure (`balanceByEntries`). The widget's detail line uses the same min(A, L). | regressions3 "MR-19", **activated** |
| MR-35 | fixed | exportData.ts: a **Transfers** column (signed; only when there are any) holds moves into savings (−), take-outs (+) and card payments (−, now in the ledger). They are no longer in Income or Expenses. The older card lines derived from a payment or set stay out of the ledger (the payment is the record) and out of Expenses. | regressions4 "MR-35", **activated** |
| MR-36 | partly fixed (pure rule only) | utils/budgetCurrency.ts:`budgetCurrency(plan, phone)` (the budget's currency, the phone's only before the budget has one) and `cleanCurrency`. Storing it in the plan, reading it in CurrencyContext and the database rule belong to other files (NEEDS 2). | regressions4 "MR-36": passes in a scratch copy with the savingsPlan.ts lines in NEEDS 2. **Left todo.** |
| MR-37 | fixed in this stage's sums; **not in summarizeMonth** | Year (monthResult/yearFigures), Spent and the export add whole minor units, each row rounded first. | regressions5 "MR-37" needs summarizeMonth to do the same (NEEDS 3). It passes in a scratch copy with that change. That change moves one older test (rollover "currency rounding", raw 1.005 spends): see NEEDS 3. **Left todo.** |
| MR-43 | fixed | planFigures.ts:`stillToPay(expenses, now, card)` = billsStillDue + (card shown ? max(owed, 0) : 0). PlanScreen's band shows it (it was useBudgetMonth's `unpaidTotal`). | regressions5 "MR-43", **activated** |
| MR-46 | fixed | yearFigures.ts:`yearSummary` adds whole minor units (`unitsOf`), never -0. YearScreen uses it. | regressions6 "MR-46", **activated** |
| MR-49 | fixed (outbox side) | outboxMerge.ts:`newEntryKey` (push-style key), `mergePending` (an entry queued with `key`: the same content at that key = arrived; other content = its edit still waits and replaces that copy; listed once). outbox.ts:`queuePending` keys the entry when it is queued; `replacePending` keeps the key. Matching uses one minor unit (roundMoney), not 0.005. | regressions6 "MR-49", **activated**. Production needs saveTransaction to write at `tx.key` with set() (NEEDS 5). Until then, behaviour is as before: the key is an extra string field the rules allow (`$other`), and matching falls back to content. |
| MR-52 | fixed (path side) | liveMerge.ts:`monthPathOf` is now the local calendar month (README §2.2). `filedMonthOf` = monthPathOf. | regressions6 "MR-52", **activated**. saveTransaction must file by `filedMonthOf(date)` (NEEDS 5; see Risks). |
| MR-55 (export) | fixed | xlsx.ts:`moneyFormat` builds `#,##0`, `#,##0.00` or `#,##0.000` from `moneyDigits()`. exportData already rounded each cell to the currency's unit. | regressions7 "MR-55: export money cells…", **activated** (the AI half was already active) |
| MR-61 | fixed in the app; **test not activated** | planFigures.ts:`planStillToPay(expenses, now, owed)` = Due (billsStillDue: unpaid bills, overdue and D8 included, plus spending entered for a later day) + max(owed, 0). Plan's band uses it through `stillToPay`. | regressions7 "MR-61" wants the export from monthSummary.ts. It passes with the re-export (NEEDS 1, scratch). **Left todo.** |
| MR-62 | fixed | yearFigures.ts:`yearFigures`. Ended months: In = received, Out = spent, Left = result (moves are transfers). This month: In and Out so far, Left = L from monthFigures with `carryOf(…, plan, carryStart)` (Behind included), labelled "Planned". Months ahead: their plan. The year's Left adds this month's own part (L − R), so earlier results are not counted twice. | regressions7 "MR-62", **activated** |
| MR-63 | fixed in the app; **test not activated** | planFigures.ts:`leftBeforeSaving` = monthFigures(…).left + saving, so L before the saving, Behind included, to the unit. SavingsGoalScreen uses it for this month (`carriedNow` = the Carry); a month ahead uses its plan, rounded. | regressions7 "MR-63" wants the export from monthSummary.ts. It passes with the re-export (NEEDS 1, scratch). **Left todo.** |
| MR-71 | fixed | billReminderPlan.ts:`billsToRemind`: one-off spending entered ahead (not card purchases or moves); unpaid repeating bills this month and next; an **overdue** bill once (later occurrences of the same bill wait until it is paid), D8 rows included; the **card** (owed > 0 while in use) on `cardDueDate`. billReminders.ts schedules it. An overdue bill's single reminder fires at 9:00, and its time is kept in AsyncStorage (`bill-overdue-reminders`), so later rewrites never say it again. | regressions8 "MR-71", **activated** |
| MR-72 | fixed | checkin.payday_today now reads "When it arrives, you can spend up to {{amount}} today." (all 10 locales). | regressions8 "MR-72", **activated** |

## Also built (from the brief and other tracks' NEEDS)

- **D12 export:**
  - The by-month table is Month · Income · Expenses · [Transfers] · [Balance corrections] · Left.
  - Left is each ended month's result (Income − Expenses − older card balance; a `B−C` formula when there is no older card balance).
  - This month's Left is L, with a "Planned" note cell beside it. The total row's Left is then a worked value: the ended results plus this month's own part, with no SUM formula.
  - Untracked months and pay that never came are left out.
  - D8 `carriedDue` rows and older card lines are not ledger rows.
  - useExportData passes the budget's saving plan and carryStart.
- **Plan (RM's need, MR-67):** a one-off income entered ahead (`enteredAhead`) gets the "Received" circle on Plan's Coming up list. Ticking it saves `paidByCheck: true`. If its date is later than today, it is dated today (it arrived early). Unticking sets it back. Before, an entry saved with `awaitsConfirming` showed a circle that did nothing, because useBillPayment needs a template.
- **Plan (E2 NEEDS 3):** the "Overspent in earlier months" row opens the Savings sheet (D18, Set savings to an amount). It no longer resets the carry start, which would erase Behind.
- **Spent (stage G NEEDS, E2 NEEDS 10):** older card balance lines and D8 `carriedDue` rows are not listed or counted as spending. Repeating rows from before the first day of use are left out. Received and Spent come from `monthMoney`, the same as Year and the export. Search leaves out card entries and matches amounts at the currency's decimals.
- **Reminders (E2 NEEDS 5):** budgetReminders passes `carryOf(…, plan, carryStart, …)`, the split, instead of carryInto's bare total.

## UI changes, and why

- **Spent:** the second figure is now the one "Left to spend", with How Today's words (D5). For a past month it is "Left" = the month's result, and for a month ahead its plan (D12).
- **Year:**
  - The figures follow D12. This month's tile says "Planned" (new key `spent.planned`).
  - Untracked months show "—".
  - The year's Left no longer counts rollover twice.
- **Plan:**
  - The band total includes the card row and spending entered ahead (MR-43, MR-61).
  - A "Received" circle on one-off income entered ahead.
  - The Behind row opens Savings.
- **Export:**
  - New "Transfers" column (when any).
  - The "Net" column is now "Left" (D12).
  - Card payments are listed as transfers.
  - Cells use the currency's own decimals.
- **Notifications:**
  - "You're $X short until <date>." (reminders and check-ins).
  - One "Bill overdue" reminder per late bill.
  - Card payment reminders.
  - The payday wording now depends on the pay arriving.
- **Widget:** the detail line shows min(A, L) (D5).

## Translations

New keys in all 10 locales:
- `notify.short_until`
- `notify.bill_overdue_title`
- `notify.bill_overdue`
- `spent.planned`
- `export.transfers`

Changed: `checkin.payday_today` (MR-72).

Reused:
- `how.have_until` and `how.have_month` (Spent's label);
- `spent.left` (the export's Left heading);
- `home.card_title` (the card reminder's name);
- `home.card_pay_title` (a card payment in the ledger);
- `home.received` (the circle).

`node scripts/verify-i18n-consistency.js`: in sync. Stage W's new keys, written at the same time, are also present. **The es, fr, de, pt, ru, zh, ja, hi and ar strings are unreviewed.**

Now unused, kept in place: `export.net`, `spent.left_this_month`, `home.savings_reset`, `home.savings_reset_message`.

## Old-test changes (logged in test-changes.md)

- tests/export.test.mts "one year…": the last by-month column is Left (the result), not net with corrections: −880.5 → −730.5; total 1999.5 → 2149.5 (D12).
- tests/export.test.mts "totals reconcile…": the check `net = income − expenses + corrections` becomes "each ended month's left = income − expenses, this month marked planned, total = the column's sum", and the years still add up (D12).

## Verification

- `./node_modules/.bin/tsc --noEmit`: clean. `npx tsc` printed "npm notice run vectorfi@1.0.9 npx" on this machine, so the local compiler was used directly.
- Strict: the 12 activated tests pass.
- With NEEDS 1–3 applied in a scratch copy, MR-16, 17, 36, 37, 61 and 63 pass.
- `npm test` at about 20:28: 686 tests, 578 pass, 0 fail, 108 todo.
- Framework (`MONEY_SCENARIOS=300`): P1 and P6 pass. P2–P8 fail on 320, 327, 15, 35, 193 and 246 scenarios. That is the same as stage W reported, except P4 (15 here, 14 there). The framework imports none of this stage's files.
- Export tests: 7/7. Outbox, live-merge and check-in tests pass.
- At 20:34 another track began editing `src/services/monthSummary.ts` and `afford.ts`. While that edit was in progress, `npm test` showed 14–17 failures in rollover, afford, savingsAlwaysOn and regressions.test. None of those tests reaches a file changed here.
- **Final run (20:45, after src and tests had no changes for 4 minutes):**
  - `npm test`: 686 tests, 590 pass, **0 fail**, 96 todo.
  - tsc clean; i18n in sync.
  - Strict: the 12 activated tests pass. MR-16, 17, 36, 37, 61 and 63 still fail, only on the files in NEEDS 1–3.

## NEEDS FROM OTHER TRACKS

1. **savings.ts and monthSummary.ts (re-exports only).** These activate MR-16, MR-17, MR-61 and MR-63; each was verified in a scratch copy.
   - savings.ts: `export { monthIsTracked, pastMonthResult } from "./monthResult";`
   - monthSummary.ts: `export { planStillToPay, leftBeforeSaving } from "./planFigures";`
   - Both are cycles used only inside functions, as savings ↔ monthSummary already is.
   - Then remove those four tests' todo wrappers.
2. **Currency with the budget (MR-36, D11).**
   - savingsPlan.ts: `BudgetPlan.currency?: string`, and `cleanPlan` keeps `cleanCurrency(value.currency)` when set. Also `export { budgetCurrency } from "../utils/budgetCurrency";`. This passes MR-36 in a scratch copy.
   - savingsPlanSync.ts encodes and decodes the field.
   - firebase-database-rules.json budgetPlan: `"currency": { ".validate": "newData.isString() && newData.val().matches(/^[A-Z]{3}$/)" }`, plus an emulator test.
   - CurrencyContext.tsx:
     - shows and rounds in `budgetCurrency(budgetPlan, phoneCurrency)`;
     - on a change, writes `currency` to the plan (owner or partner), which only relabels (D11);
     - stops auto-switching currency on a language change once the budget has one.
3. **monthSummary.ts:summarizeMonth (MR-37).**
   - Add each row in whole minor units, each rounded first: `const unit = 10 ** moneyDigits(); const sum = (items) => items.reduce((t, tx) => t + Math.round(roundMoney(Number(tx.amount) || 0) * unit), 0) / unit;`. This passes MR-37 (scratch).
   - It changes tests/rollover.test.mts "currency rounding: awkward amounts never create or lose a cent". That test adds raw 1.005 spends to its own running `spent`, while the app now rounds each to 1.01 when added (README §2.1: a typed amount is rounded once, when entered). The test should add `toCents(amount)`. Log it in test-changes.md when applied.
4. **useBudgetMonth.ts (MR-17, Today's past-month panel).** For a month gone by, use `pastMonthResult` / `monthMoney` (monthResult.ts) instead of totalIncome − totalExpenses. Optionally drop `unpaidTotal`: Plan no longer reads it.
5. **userData.ts:saveTransaction (MR-49, MR-52).** Land these together with this stage.
   - File by `filedMonthOf(transaction.date)` (liveMerge.ts) instead of `toISOString().slice(0, 7)`.
   - When `transaction.key` is set, write with `set(ref(db, …/${month}/${key}))` at that key instead of `push()`, and return the key. Leave `key` out of the stored fields, or keep it (the rules allow it).
6. **explainToday.ts / HowTodayScreen / FirstNumber (D4, D5).**
   - Show `headlineOf(monthFigures(…), now)` (spentLeft.ts) as the total, labelled `how.have_until` (with P) when `until` is set, otherwise `how.have_month`.
   - Today How Today picks "hand" when the per-day limit is below the plan's. That is not always A < L, so in edge cases the two labels can differ.
7. **useCheckInSchedule.ts.**
   - Optionally pass `shortUntil: (amount, date) => t("notify.short_until", { amount, date })`. Without it the same words come through notifyText.
   - `carriedFor` may now return the Carry (`useCarry`), as budgetReminders does.
8. **Framework (tests/money/toApp.ts).** Year and export figures can be checked against the model: In = Rcv in the month, Out = spending, Left = result(m).

## Risks

- **MR-52 without NEEDS 5.** The watcher now listens to the local month. In zones at UTC+12 to +14 (New Zealand in summer), entries dated on the 1st are still filed by saveTransaction under the previous UTC month. A partner sees them only after a full reload until saveTransaction files by `filedMonthOf`. West of UTC+12 nothing changes.
- **Year totals.** The year's Left is ended results + this month's own part (L − R) + the months ahead's plans. This month's bar shows L with R (D12, MR-62). So in a year with rollover or Behind, the sum of the bars differs from the year's Left by R, on purpose (principle 4). The export does the same for its total row.
- **Legacy months (§10).**
  - Year and the export use README's result(m) for every ended month: a bill nobody ticked is not spent there.
  - The legacy savings rule counted it as spent. So a legacy month's Year figure can be higher than what savings counted for it, by the unpaid bills, and its moves are now transfers.
- **Overdue reminders.** One per late bill, stored per occurrence key; a later occurrence of the same bill gets reminders only once the late one is paid. If notifications are cancelled by iOS before firing, the overdue reminder is not rescheduled after its 9:00 has passed.
- **Older card lines in the export.**
  - They lower Left but are not ledger rows: the card payment is the row, in Transfers, for its full amount.
  - So for such a month, Left ≠ Income − Expenses. The cell then has no formula.
- Another track was editing the engine (monthSummary.ts, afford.ts) at the same time. The final run above was taken after it went quiet.
