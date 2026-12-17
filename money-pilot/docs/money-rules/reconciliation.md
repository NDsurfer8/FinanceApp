# Reconciliation: the 72 money bugs and the bugs the framework found

[← Money rules](README.md) · [Validation report](validation-report.md) · [Bug register](bugs.md)

**Date:** 2026-12-16. **Branch:** `calculation-running-fixes` (working tree, nothing committed).

**Proof:**
- Every regression test is in `tests/regressions1..8.test.mts`.
- `REGRESSION_STRICT=1 node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressions[1-8].test.mts` gives **72 of 73 tests passing**. MR-55 has two tests, an export one and an AI one.
- The only failure is MR-28, which is still marked todo (reason below).
- `grep -n "todo" tests/regressions[1-8].test.mts` shows the helper definitions and one todo wrapper: MR-28, `tests/regressions4.test.mts:104`.

**Stages:**
- From the fix logs: E1, E2, E3, E4, C, RM, K, G, S, W, TZ.
- **I** is the integrator, in [fixlog-I.md](fixlog-I.md).

## 1. The 72 bugs

| MR | Severity | Bug | Status | Proof test | Active | Stage | Notes |
|---|---|---|---|---|---|---|---|
| MR-01 | critical | On Update balance, the app doesn't ask about pay or bills due today, so they get counted twice | fixed | tests/regressions1.test.mts | yes | C |  |
| MR-02 | critical | Before payday, the jar shows the whole month's saving as already saved, and it can be taken out as cash | fixed | tests/regressions1.test.mts | yes | E2 |  |
| MR-03 | high | A late paycheck is treated as arriving "tomorrow", every day. All cash is offered as today's money, and later bills are treated as paid by the miss… | fixed | tests/regressions1.test.mts | yes | E1 |  |
| MR-04 | high | Payday protection stops at month end | fixed | tests/regressions1.test.mts | yes | E1 |  |
| MR-05 | high | Reminders and check-ins say "$0.00 to last until payday" when the user is actually short | fixed | tests/regressions1.test.mts | yes | S |  |
| MR-06 | high | Items due today are assumed done without asking: autopay bills and direct-deposit pay count from midnight, and Setup ticks today's pay. A balance t… | fixed | tests/regressions1.test.mts | yes | C |  |
| MR-07 | high | Last month's bill, paid late and typed in the new month, settles the new month's bill instead. The old one stays owed forever | fixed | tests/regressions1.test.mts | yes | G,RM | Every tick is now dated the day it is confirmed and names its occurrence (integrator). |
| MR-08 | high | A payment whose name matches but whose amount is more than 25% off isn't linked, so the item is counted twice | fixed | tests/regressions1.test.mts | yes | RM | Apple Pay imports are linked too (ImportLinker, asked on opening) — integrator, F17. |
| MR-09 | high | A refund that arrives while the period's money is below zero becomes spendable | fixed | tests/regressions1.test.mts | yes | E3 |  |
| MR-10 | high | Once the whole month is over budget, the cash gap before payday is no longer shown, so a worse balance shows a smaller problem | fixed | tests/regressions2.test.mts | yes | C,E3,G | Reminder wording done with MR-05 (S). |
| MR-11 | high | Savings from earlier months are counted as cash until payday while the jar still shows them untouched. It works as a loan from savings that the use… | fixed | tests/regressions2.test.mts | yes | E2 |  |
| MR-12 | high | Taking last month's leftover out of the jar counts that money twice in the money until payday | fixed | tests/regressions2.test.mts | yes | E2 |  |
| MR-13 | high | At month end a balance check stops anchoring the history, so an older entry added after it is subtracted twice from the next month on | fixed | tests/regressions2.test.mts | yes | E2 |  |
| MR-14 | high | A past month with nothing typed is dropped from savings, even though the app counted its direct-deposit pay and autopay bills during that month | fixed | tests/regressions2.test.mts | yes | E2 | D14 built (E2). Legacy months follow §10 (model aligned, see validation-report). |
| MR-15 | high | A card purchase back-dated to the day of a card payment, but entered after it, is applied after the payment | fixed | tests/regressions2.test.mts | yes | K | Arrival time (savedAt) used for same-day ordering against balances (integrator, F18). |
| MR-16 | high | Export, Year and search invent income for months before the budget existed | fixed | tests/regressions2.test.mts | yes | S, I | Activated by the integrator (savings.ts re-export). |
| MR-17 | high | Year and Today's past-month panel count pay that never came | fixed | tests/regressions2.test.mts | yes | S, I | Activated by the integrator; Today's past-month panel also uses pastMonthResult. |
| MR-18 | high | Shared budget: when both partners tick the same paycheck or bill, it counts twice | fixed | tests/regressions2.test.mts | yes | G,RM,W | Write side done by the integrator: ticks saved under tickIdOf; linked payments of partners count once (F8). |
| MR-19 | medium | "Left this month" names two different numbers | fixed | tests/regressions3.test.mts | yes | S |  |
| MR-20 | medium | How Today (until-payday view) leaves out refunds and jar take-outs, so its lines don't add up to the money Today shares out | fixed | tests/regressions3.test.mts | yes | E3 |  |
| MR-21 | medium | The draggable graph's coming days don't show what Today will show on those days | fixed | tests/regressions3.test.mts | yes | E4 | Today's graph now uses graphDays with the card per day (integrator, E4 NEEDS 2). |
| MR-22 | medium | A balance correction counts as income for the monthly saving | fixed | tests/regressions3.test.mts | yes | E1 |  |
| MR-23 | medium | Can I afford it gives no answer at all when the month has nothing left | fixed | tests/regressions3.test.mts | yes | E3 |  |
| MR-24 | medium | A bill left unticked in a month that has ended is assumed paid, never asked about again, and not kept as owed | fixed | tests/regressions3.test.mts | yes | E2 |  |
| MR-25 | medium | A balance correction is stored as a fixed difference, so a purchase dated before it but entered after it comes off twice | fixed | tests/regressions3.test.mts | yes | C,G | Partner and outbox entries use arrival time (savedAt) for D7 (integrator, F6, F7, F19). |
| MR-26 | medium | The jar's "this month" line is wrong when an earlier month is behind, or when this month is overspent | fixed | tests/regressions3.test.mts | yes | E2 |  |
| MR-27 | medium | Paying a November card bill in December is saved as ordinary spending when there's no December card activity yet, so November's purchases count twice | fixed | tests/regressions3.test.mts | yes | K |  |
| MR-28 | medium | Card debt from before Dec 1, 2026 is invisible, so a typed balance turns the money set aside for it into spending money | fixed in code; regression test **todo** (contradicts D3) | tests/regressions4.test.mts | no (todo) | K | TODO: last line expects the pre-D3 (legacy) value 3,000; README D3 gives 3,800 for a new budget (proved in regressionsFound "found (MR-28 under D3)"; legacy path gives 3,000). Owner decision. |
| MR-29 | medium | A card payment toward debt the app never saw (or raising the card's owed amount by hand) changes nothing until the balance is typed again | fixed | tests/regressions4.test.mts | yes | G,K |  |
| MR-30 | medium | A matching bill or paycheck logged in the last 7 days of a month is moved to next month's due date | fixed | tests/regressions4.test.mts | yes | G,RM |  |
| MR-31 | medium | An entry with no name and an amount shared by two items links to neither, so it counts on top of both | fixed | tests/regressions4.test.mts | yes | RM |  |
| MR-32 | medium | A credit-card autopay bill whose first date is before the day it was added is counted as taken from the bank but never as owed on the card | fixed | tests/regressions4.test.mts | yes | K |  |
| MR-33 | medium | A refund to the card that comes before the card is paid is lost | fixed | tests/regressions4.test.mts | yes | K | Model reads D15 with a refund on the card differently (owed = max(C,0)); see validation-report "needs your decision". |
| MR-34 | medium | "Reset savings" drops an earlier overspend and removes savings from the app's bank figure, and the next typed balance turns them into spending money | fixed | tests/regressions4.test.mts | yes | E2 | D18: the difference now shows in R too (integrator, F10). |
| MR-35 | medium | Export counts jar moves as income and spending | fixed | tests/regressions4.test.mts | yes | S |  |
| MR-36 | medium | Currency is stored per phone, not per budget | fixed | tests/regressions4.test.mts | yes | S, I | Activated by the integrator; full wiring (BudgetCurrencyLink, CurrencyContext, store.setCurrency). Needs DB rules deploy. |
| MR-37 | medium | After a currency switch, totals are rounded after adding while rows are rounded one by one, so the rows, the app total and the export disagree | fixed | tests/regressions5.test.mts | yes | S, I | Activated by the integrator (row-wise minor-unit sums). |
| MR-38 | medium | Shared budget: if two phones each save a balance before seeing the other's save, both corrections are kept and add together | fixed | tests/regressions5.test.mts | yes | C,G |  |
| MR-39 | low | If a jar take-out turns out larger than the savings, this month never pays it back | fixed | tests/regressions5.test.mts | yes | E2 |  |
| MR-40 | low | Can I afford it's "most" is short of the money actually there by 0.01 per remaining day (in major units, so 0.3 KWD in dinars) | fixed | tests/regressions5.test.mts | yes | E3 |  |
| MR-41 | low | When a paycheck is late and the money is typed as a one-off, Today jumps, because rollover built up from the unreceived pay is released at once | fixed | tests/regressions5.test.mts | yes | E3 |  |
| MR-42 | low | The calendar rewrites a late-pay day once the pay is ticked later, which can turn a won day into a lost one | fixed | tests/regressions5.test.mts | yes | E3 |  |
| MR-43 | low | Plan's "Still to pay" total leaves out the Credit card row listed under it | fixed | tests/regressions5.test.mts | yes | S |  |
| MR-44 | low | Moving money into the jar shows as "Spent today" in How Today, but Spent doesn't count it as spending | fixed | tests/regressions5.test.mts | yes | E4 | How Today "Moved to savings" row added by the integrator. |
| MR-45 | low | The Undo button on Update balance says "back to $0.00 left" when undoing would leave the month $300 over. | fixed | tests/regressions5.test.mts | yes | C |  |
| MR-46 | low | Year shows "Over by $0.00" for a year that nets exactly $0 | fixed | tests/regressions6.test.mts | yes | S |  |
| MR-47 | low | Twice-a-month days that both fall past a short month's end merge into one | fixed | tests/regressions6.test.mts | yes | RM |  |
| MR-48 | low | With more than 20 balances typed in one month, the oldest are merged onto an earlier day, so past days in the graph change | fixed | tests/regressions6.test.mts | yes | E3 |  |
| MR-49 | low | An entry edited while its first send is still in progress can be saved twice if the app is closed at that moment | fixed | tests/regressions6.test.mts | yes | S | Write side wired by the integrator (saveTransaction writes at the queued key). |
| MR-50 | low | A pay template created minutes before the server's changeover moment (first launch offline, or phone clock behind) counts this month's earlier payd… | fixed | tests/regressions6.test.mts | yes | RM |  |
| MR-51 | low | The jar counts moves up to "now" while the month counts to the end of today. A move stamped a few minutes ahead (a partner's fast clock) can leave … | fixed | tests/regressions6.test.mts | yes | E2 |  |
| MR-52 | low | Live partner sync misses entries filed under another UTC month | fixed | tests/regressions6.test.mts | yes | S | Write side wired by the integrator (saveTransaction files by filedMonthOf). |
| MR-53 | low | Fixed 0.005 thresholds ignore 3-decimal currencies | fixed | tests/regressions6.test.mts | yes | RM,W |  |
| MR-54 | low | The monthly saving is rounded to 2 decimals whatever the currency (KWD 10.125 becomes 10.13). It also isn't rounded to the currency's unit when use… | fixed | tests/regressions6.test.mts | yes | E1,G |  |
| MR-55 | low | 3-decimal currencies: export cells show 2 decimals (KWD 1.005 shows as 1.01; JPY cells show ".00"), and AI Quick add rounds to 2 decimals (1.005 KD… | fixed | tests/regressions7.test.mts (2 tests) | yes | G,RM,S | Two tests (export, AI); both active. AI half needs the functions deploy. |
| MR-56 | medium | A gift, refund or take-out dated later becomes "payday" | fixed | tests/regressions7.test.mts | yes | E1 |  |
| MR-57 | medium | A paycheck (later, or already received) that can't cover its own bills still has its saving share held now, so bills and saving compete | fixed | tests/regressions7.test.mts | yes | E1 |  |
| MR-58 | medium | Short is shown without the day the money runs out | fixed | tests/regressions7.test.mts | yes | E3 |  |
| MR-59 | low | Entries move day or month when the phone's time zone changes | fixed | tests/regressions7.test.mts | yes | TZ | Entries fixed; repeating items still store a start moment (risk). |
| MR-60 | low | On a day that is short before payday, the calendar cell and the Quick add toast show allowance minus spending ("over by 234.55") while Today shows … | fixed | tests/regressions7.test.mts | yes | E4, I | Activated by the integrator (DayFigures.short/until). |
| MR-61 | low | Plan's "Still to pay" is its own sum of repeating bills, so spending entered ahead for a later day is missing, though How Today calls the other fig… | fixed | tests/regressions7.test.mts | yes | S, I | Activated by the integrator (monthSummary.ts re-export). |
| MR-62 | low | Year's bar for this month leaves out an earlier overspend (behind), and In/Out leave out savings moves while Left includes them. | fixed | tests/regressions7.test.mts | yes | S |  |
| MR-63 | low | The saving screen's "more than this month has left (X)" ignores an earlier overspend and isn't rounded. | fixed | tests/regressions7.test.mts | yes | S, I | Activated by the integrator (monthSummary.ts re-export). |
| MR-64 | medium | A refund larger than today's spending, or a bill settled or lowered below its planned amount, is spread over the whole month, so today and tomorrow… | partial | tests/regressions8.test.mts | yes | E3 | Partial: a bill settled lower is not yet shared as new money from its day (E3 NEEDS 6). |
| MR-65 | medium | How Today's month-basis total shows Left to spend this month while the money until payday is lower, so the screen's total is more than "Can I affor… | fixed | tests/regressions8.test.mts | yes | E3 |  |
| MR-66 | low | Update balance names a late paycheck's own past date ("Until Dec 15"), while Today, the widget and reminders say "until Dec 18". | fixed | tests/regressions8.test.mts | yes | C |  |
| MR-67 | medium | One-off income entered ahead of its date counts as received on that date without a tick | fixed | tests/regressions8.test.mts | yes | E1,RM,W | Confirm on Plan (S); add screens need no flag (W). |
| MR-68 | low | Expected one-off income lowers the saving held now | fixed | tests/regressions8.test.mts | yes | E1 |  |
| MR-69 | low | A credit on the card is counted as cash for bank bills | fixed | tests/regressions8.test.mts | yes | E3 | Today, widget, First number and Update balance now pass the card (integrator). |
| MR-70 | low | The saving held before payday counts bills already taken by autopay as still due before payday (dueFirst). The money is also left out of "paid", so… | fixed | tests/regressions8.test.mts | yes | E1 |  |
| MR-71 | low | Bill reminders skip overdue bills, autopay bills and the credit card. A bill already late gets no reminder. | fixed | tests/regressions8.test.mts | yes | S |  |
| MR-72 | low | The payday notification's "With it" amount is an estimate assuming the pay arrives, but it reads like a fact. | fixed | tests/regressions8.test.mts | yes | S |  |
**Summary:**
- 71 fixed. Their regression tests are active and pass with `REGRESSION_STRICT=1`.
- **MR-64 is partial.** Its regression test is active and passes, but the second half of the bug is not built: a bill settled below its planned amount is not yet shared as new money from its day.
- **MR-28 is fixed in code, but its test stays todo.**
  - Its last line expects the value under the rule before D3.
  - Run against the legacy (§10) setting, the same test passes.
  - The D3 value is proved by a permanent test in `tests/regressionsFound.test.mts`.
  - Needs your decision: keep the test as todo, or change its last line to 3,800.

## 2. Bugs found by the validation framework

Each one was found by a property failing on a generated scenario. It was shrunk, fixed in the app, and now has a permanent test in **`tests/regressionsFound.test.mts`** (26 tests, all passing):
- one test per shrunk scenario, named `seed 20261216 #<index> <property> <field>: <what>`;
- plus 5 unit checks of the same fixes.

All failures saved in `tests/money/found/` are replayed by `tests/moneyFound.test.mts`.

| # | Found as (shrunk scenario) | Bug | Fix | Test (active) |
|---|---|---|---|---|
| F1 | #2 P2 Rcv; #150 P2 SaveNow; #60 P2 B | Pay and bills dated before the first day of use were counted. Setup ticked them as received or paid, and direct deposits before setup funded the saving. This breaks the ruling that they are history. | Setup's ticks are marked `history` (`historyTicksFor`). Pre-use occurrences of items set up later are left out of the month. A balance being given counts as a use. | `…#2 P2 Rcv: pay-before-setup-is-history`, `…#150 P2 SaveNow: …`, `…#60 P2 B: …` |
| F2 | found/P3_addThenDelete_balanceDeleted | Deleting a balance also lost the earlier balance it had replaced. | Earlier balances are kept; only the newest counts. | `…#1 P3 addThenDelete: deleting-a-balance-brings-back-the-one-before`, unit "deleting the newest balance…" |
| F3 | #90 P2 Due | Spending entered for a day in a later month was not in Due (README §3). | `aheadDue` rows in the month being lived. | `…#90 P2 Due: spending-entered-for-next-month-is-due` |
| F4 | #151 P2 Exp | A refund or take-out dated later counted at once (§2.3). | It waits for its day. | `…#151 P2 Exp: refund-dated-later-counts-from-its-day` |
| F5 | #117 P2 A | An unpaid bill of a month with nothing entered was not carried (D8). | Carried from the first day of use on. | `…#117 P2 A: unpaid-bill-of-a-quiet-month-stays-owed` |
| F6 | #12 P2 B | A partner's entry made before a balance but arriving after it was not asked about (D7). | `savedAt` (server time); D7 by arrival. | `…#12 P2 B: partner-refund-arriving-after-a-balance`, unit "an entry made before a balance on another phone…" |
| F7 | #10 P2 R | An entry for an earlier month arriving after a pinned balance was absorbed by the pin. | `notHeldSince` and `Carry.afterPin`. | `…#10 P2 R: partner-tick-for-last-month-arriving-after-a-balance` |
| F8 | #270 P2 Rcv; #195 P2 Due | Partners' typed (linked) payments of one occurrence counted twice (D11). | Linked payments are grouped like ticks; a payment of the rest still adds up. | `…#270 …`, `…#195 …` |
| F9 | #60 P2 DueBeforeP | A tick of another month's occurrence was dated on its due day (MR-30 family). | Every tick is dated today, with `paidFor`. | `…#60 P2 DueBeforeP: pay-of-next-month-ticked-early-is-dated-today` |
| F10 | #90 P2 R | Set savings (D18) moved its difference out of L but not into R. | R includes this month's set moves. | `…#90 P2 R: set-savings-difference-moves-to-rollover` |
| F11 | #50 P2 LB | Legacy savings were not counted as cash when read before the update month (§10). | Bridge before the update month. | `…#50 P2 LB: …` |
| F12 | #111 P2 SaveNow | SaveNow (the saving from pay, before take-outs) was not available. | `monthFigures().savingNow`. | `…#111 P2 SaveNow: …` |
| F13 | #105 P2 A | A card payment dated a later day booked its "older balance" at once. | It waits for its day. | `…#105 P2 A: …`, unit "a card payment for a later day changes nothing until its day" |
| F14 | #50 P2 runOut | "Already overdrawn" was shown when only cash after holdings was below 0 (§4.2 says B < 0). | Overdrawn when B < 0. | `…#50 P2 runOut: overdrawn-only-when-the-bank-is-below-zero` |
| F15 | #37 P2 A | (Introduced by F1, caught at once) a direct deposit on the setup day dropped from a later balance. | The use marker includes the balances replaced. | `…#37 P2 A: direct-deposit-on-a-balance-month-counted-once` |
| F16 | #101 P2 C | An Apple Pay purchase that arrived after a same-day card payment was put after it (D7: imports carry their own time). | `purchasedAt` (functions) and `creditCard.baseKey`. | `…#101 P2 C: apple-pay-purchase-counts-at-its-purchase-time` |
| F17 | #1 P2 Due | Apple Pay imports were never linked to the bills they paid (D10). | `importsToLink` / `ImportLinker`; asked when opened. | `…#1 P2 Due: apple-pay-rent-linked`, unit "an Apple Pay purchase that exactly one open bill fits…" |
| F18 | found/P6_partner_partnerOrder | A partner's purchase arriving after a balance changed today's amount differently from the same purchase typed then. | Day figures use arrival time. | `moneyFound.test.mts` replay (now passes) |
| F19 | found/P2_L_d7 | An entry typed on a later day for the balance's own day was not asked about (D7). | `isAfterBalance`. | `moneyFound.test.mts` replay (now passes) |
| F20 | #634 P2 Exp | A paycheck typed two weeks early was linked automatically to the next occurrence (MR-30: early only within a few days). | Pay window of `EARLY_DAYS`. | `…#634 P2 Exp: pay-two-weeks-early-is-not-the-next-paycheck` |

**Framework (harness) defects fixed in this run:** the P3 card-payment probe (D15), the P3 short-day check (§4.2), and P7 (§5.5).

**Model errors fixed:**
- model2 card set D7, and an automatic item on a balance's own day (FW's NEEDS).
- Both models now follow §10 for legacy months: a bill left unpaid counts as spent, and a month nothing was entered in adds nothing.

These are listed in [validation-report.md](validation-report.md), with their README basis and hand checks.
