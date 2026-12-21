# Reconciliation: every money bug and every framework finding, with its proof

[← Money rules](README.md) · [Validation report](validation-report.md) · [Release readiness](release-readiness.md) · [Bug register](bugs.md) · [Big runs](runs-r2.md)

**Report stage, 2026-12-21.** Every status below is on the final code. That is freeze `008f20c6da16963ecb1fecf26e2166caca88beb44e98dec547e2a0ffaa501780` (manifest `/private/tmp/claude-501/s/765621734997/scratchpad/final/it2/FREEZE-manifest.txt`): git HEAD `035155f4…` at the freeze plus the diff with sha256 `66efc300…`, recorded exactly by git commit `e6de588257d1eda8af6ee3b93cef4b2e8ce17195`. Nothing was committed or deployed by this work.

**Proof commands** (results of the final run's suite 1, `final/it2/s1/`):
- `REGRESSION_STRICT=1 node --no-warnings --import ./tests/ts-loader.mjs --test tests/regressions*.test.mts` (23 files): **281 tests, 268 pass, 13 fail**. The 13 are exactly the 13 todo tests of §7, each a point awaiting the user.
  - 0 failures in: regressions 55/55; regressions1–6 and 8, 9/9 each; regressions7 10/10; Balance 10/10; BigRuns 7/7; CustomerFix 2/2; CustomerFix2 4/4; Decisions 38/38; Found 26/26; Residue 8/8; Triage1 6/6; Triage2 5/5; Triage3 6/6.
  - With todos: Card 5/4/1; Customers 12/11/1; FinalFix 15/6/9; SixChecks 9/7/2.
- `MONEY_STRICT=1 node --no-warnings --import ./tests/ts-loader.mjs --test tests/moneyFound.test.mts`: **355 tests** (353 found files + 2 meta). 306 pass and 49 fail. **0 of the 303 locked files fail.** The 49 are the open files of §6, each naming its README item.
- `npm test`: 1,129 tests, 1,058 pass, **0 fail**, 71 todo.
- `finalChecks.ts inventory` (C-6): 435 records, **0 without a permanent test**.

## 1. The 72 audited bugs (MR-01 to MR-72)

**All 72 are fixed, and each has an active test that passes in strict mode.**
- MR-64 is finished: its open half, a bill settled lower, was built in round 2.
- MR-28's test is active, with its premise stated (README §8.5).

The bug text is shortened from [bugs.md](bugs.md). The fix stages are round 1's (fix logs E1–E4, C, RM, K, G, S, W, TZ and I).

| MR | Severity | Bug | Final status | Proving test | Active | Fixed by (round 1 stage) |
|---|---|---|---|---|---|---|
| MR-01 | critical | On Update balance, the app doesn't ask about pay or bills due today, so they get counted twice | fixed | tests/regressions1.test.mts | yes | C |
| MR-02 | critical | Before payday, the jar shows the whole month's saving as already saved, and it can be taken out as cash | fixed | tests/regressions1.test.mts | yes | E2 |
| MR-03 | high | A late paycheck is treated as arriving "tomorrow", every day. All cash is offered as today's money, and later bills are treated as paid by the miss… | fixed | tests/regressions1.test.mts | yes | E1 |
| MR-04 | high | Payday protection stops at month end | fixed | tests/regressions1.test.mts | yes | E1 |
| MR-05 | high | Reminders and check-ins say "$0.00 to last until payday" when the user is actually short | fixed | tests/regressions1.test.mts | yes | S |
| MR-06 | high | Items due today are assumed done without asking: autopay bills and direct-deposit pay count from midnight, and Setup ticks today's pay. A balance t… | fixed | tests/regressions1.test.mts | yes | C |
| MR-07 | high | Last month's bill, paid late and typed in the new month, settles the new month's bill instead. The old one stays owed forever | fixed | tests/regressions1.test.mts | yes | G,RM |
| MR-08 | high | A payment whose name matches but whose amount is more than 25% off isn't linked, so the item is counted twice | fixed | tests/regressions1.test.mts | yes | RM |
| MR-09 | high | A refund that arrives while the period's money is below zero becomes spendable | fixed | tests/regressions1.test.mts | yes | E3 |
| MR-10 | high | Once the whole month is over budget, the cash gap before payday is no longer shown, so a worse balance shows a smaller problem | fixed | tests/regressions2.test.mts | yes | C,E3,G |
| MR-11 | high | Savings from earlier months are counted as cash until payday while the jar still shows them untouched. It works as a loan from savings that the use… | fixed | tests/regressions2.test.mts | yes | E2 |
| MR-12 | high | Taking last month's leftover out of the jar counts that money twice in the money until payday | fixed | tests/regressions2.test.mts | yes | E2 |
| MR-13 | high | At month end a balance check stops anchoring the history, so an older entry added after it is subtracted twice from the next month on | fixed | tests/regressions2.test.mts | yes | E2 |
| MR-14 | high | A past month with nothing typed is dropped from savings, even though the app counted its direct-deposit pay and autopay bills during that month | fixed | tests/regressions2.test.mts | yes | E2 |
| MR-15 | high | A card purchase back-dated to the day of a card payment, but entered after it, is applied after the payment | fixed | tests/regressions2.test.mts | yes | K |
| MR-16 | high | Export, Year and search invent income for months before the budget existed | fixed | tests/regressions2.test.mts | yes | S, I |
| MR-17 | high | Year and Today's past-month panel count pay that never came | fixed | tests/regressions2.test.mts | yes | S, I |
| MR-18 | high | Shared budget: when both partners tick the same paycheck or bill, it counts twice | fixed | tests/regressions2.test.mts | yes | G,RM,W |
| MR-19 | medium | "Left this month" names two different numbers | fixed | tests/regressions3.test.mts | yes | S |
| MR-20 | medium | How Today (until-payday view) leaves out refunds and jar take-outs, so its lines don't add up to the money Today shares out | fixed | tests/regressions3.test.mts | yes | E3 |
| MR-21 | medium | The draggable graph's coming days don't show what Today will show on those days | fixed | tests/regressions3.test.mts | yes | E4 |
| MR-22 | medium | A balance correction counts as income for the monthly saving | fixed | tests/regressions3.test.mts | yes | E1 |
| MR-23 | medium | Can I afford it gives no answer at all when the month has nothing left | fixed | tests/regressions3.test.mts | yes | E3 |
| MR-24 | medium | A bill left unticked in a month that has ended is assumed paid, never asked about again, and not kept as owed | fixed | tests/regressions3.test.mts | yes | E2 |
| MR-25 | medium | A balance correction is stored as a fixed difference, so a purchase dated before it but entered after it comes off twice | fixed; class E resolved by D22 (round 2, fix-balance) | tests/regressions3.test.mts | yes | C,G |
| MR-26 | medium | The jar's "this month" line is wrong when an earlier month is behind, or when this month is overspent | fixed | tests/regressions3.test.mts | yes | E2 |
| MR-27 | medium | Paying a November card bill in December is saved as ordinary spending when there's no December card activity yet, so November's purchases count twice | fixed | tests/regressions3.test.mts | yes | K |
| MR-28 | medium | Card debt from before Dec 1, 2026 is invisible, so a typed balance turns the money set aside for it into spending money | fixed; test active (premise: legacy November, README §8.5); D3 premise asserted by regressionsFound "found (MR-28 under D3)" | tests/regressions4.test.mts | yes | K |
| MR-29 | medium | A card payment toward debt the app never saw (or raising the card's owed amount by hand) changes nothing until the balance is typed again | fixed | tests/regressions4.test.mts | yes | G,K |
| MR-30 | medium | A matching bill or paycheck logged in the last 7 days of a month is moved to next month's due date | fixed | tests/regressions4.test.mts | yes | G,RM |
| MR-31 | medium | An entry with no name and an amount shared by two items links to neither, so it counts on top of both | fixed | tests/regressions4.test.mts | yes | RM |
| MR-32 | medium | A credit-card autopay bill whose first date is before the day it was added is counted as taken from the bank but never as owed on the card | fixed | tests/regressions4.test.mts | yes | K |
| MR-33 | medium | A refund to the card that comes before the card is paid is lost | fixed; D21 (round 2) agrees with MR-33 (credit by default) | tests/regressions4.test.mts | yes | K |
| MR-34 | medium | "Reset savings" drops an earlier overspend and removes savings from the app's bank figure, and the next typed balance turns them into spending money | fixed | tests/regressions4.test.mts | yes | E2 |
| MR-35 | medium | Export counts jar moves as income and spending | fixed | tests/regressions4.test.mts | yes | S |
| MR-36 | medium | Currency is stored per phone, not per budget | fixed | tests/regressions4.test.mts | yes | S, I |
| MR-37 | medium | After a currency switch, totals are rounded after adding while rows are rounded one by one, so the rows, the app total and the export disagree | fixed | tests/regressions5.test.mts | yes | S, I |
| MR-38 | medium | Shared budget: if two phones each save a balance before seeing the other's save, both corrections are kept and add together | fixed | tests/regressions5.test.mts | yes | C,G |
| MR-39 | low | If a jar take-out turns out larger than the savings, this month never pays it back | fixed | tests/regressions5.test.mts | yes | E2 |
| MR-40 | low | Can I afford it's "most" is short of the money actually there by 0.01 per remaining day (in major units, so 0.3 KWD in dinars) | fixed | tests/regressions5.test.mts | yes | E3 |
| MR-41 | low | When a paycheck is late and the money is typed as a one-off, Today jumps, because rollover built up from the unreceived pay is released at once | fixed | tests/regressions5.test.mts | yes | E3 |
| MR-42 | low | The calendar rewrites a late-pay day once the pay is ticked later, which can turn a won day into a lost one | fixed | tests/regressions5.test.mts | yes | E3 |
| MR-43 | low | Plan's "Still to pay" total leaves out the Credit card row listed under it | fixed | tests/regressions5.test.mts | yes | S |
| MR-44 | low | Moving money into the jar shows as "Spent today" in How Today, but Spent doesn't count it as spending | fixed | tests/regressions5.test.mts | yes | E4 |
| MR-45 | low | The Undo button on Update balance says "back to $0.00 left" when undoing would leave the month $300 over. | fixed | tests/regressions5.test.mts | yes | C |
| MR-46 | low | Year shows "Over by $0.00" for a year that nets exactly $0 | fixed | tests/regressions6.test.mts | yes | S |
| MR-47 | low | Twice-a-month days that both fall past a short month's end merge into one | fixed | tests/regressions6.test.mts | yes | RM |
| MR-48 | low | With more than 20 balances typed in one month, the oldest are merged onto an earlier day, so past days in the graph change | fixed | tests/regressions6.test.mts | yes | E3 |
| MR-49 | low | An entry edited while its first send is still in progress can be saved twice if the app is closed at that moment | fixed | tests/regressions6.test.mts | yes | S |
| MR-50 | low | A pay template created minutes before the server's changeover moment (first launch offline, or phone clock behind) counts this month's earlier payd… | fixed | tests/regressions6.test.mts | yes | RM |
| MR-51 | low | The jar counts moves up to "now" while the month counts to the end of today. A move stamped a few minutes ahead (a partner's fast clock) can leave … | fixed | tests/regressions6.test.mts | yes | E2 |
| MR-52 | low | Live partner sync misses entries filed under another UTC month | fixed | tests/regressions6.test.mts | yes | S |
| MR-53 | low | Fixed 0.005 thresholds ignore 3-decimal currencies | fixed | tests/regressions6.test.mts | yes | RM,W |
| MR-54 | low | The monthly saving is rounded to 2 decimals whatever the currency (KWD 10.125 becomes 10.13). It also isn't rounded to the currency's unit when use… | fixed | tests/regressions6.test.mts | yes | E1,G |
| MR-55 | low | 3-decimal currencies: export cells show 2 decimals (KWD 1.005 shows as 1.01; JPY cells show ".00"), and AI Quick add rounds to 2 decimals (1.005 KD… | fixed | tests/regressions7.test.mts (2 tests) | yes | G,RM,S |
| MR-56 | medium | A gift, refund or take-out dated later becomes "payday" | fixed | tests/regressions7.test.mts | yes | E1 |
| MR-57 | medium | A paycheck (later, or already received) that can't cover its own bills still has its saving share held now, so bills and saving compete | fixed | tests/regressions7.test.mts | yes | E1 |
| MR-58 | medium | Short is shown without the day the money runs out | fixed | tests/regressions7.test.mts | yes | E3 |
| MR-59 | low | Entries move day or month when the phone's time zone changes | fixed | tests/regressions7.test.mts | yes | TZ |
| MR-60 | low | On a day that is short before payday, the calendar cell and the Quick add toast show allowance minus spending ("over by 234.55") while Today shows … | fixed | tests/regressions7.test.mts | yes | E4, I |
| MR-61 | low | Plan's "Still to pay" is its own sum of repeating bills, so spending entered ahead for a later day is missing, though How Today calls the other fig… | fixed | tests/regressions7.test.mts | yes | S, I |
| MR-62 | low | Year's bar for this month leaves out an earlier overspend (behind), and In/Out leave out savings moves while Left includes them. | fixed | tests/regressions7.test.mts | yes | S |
| MR-63 | low | The saving screen's "more than this month has left (X)" ignores an earlier overspend and isn't rounded. | fixed | tests/regressions7.test.mts | yes | S, I |
| MR-64 | medium | A refund larger than today's spending, or a bill settled or lowered below its planned amount, is spread over the whole month, so today and tomorrow… | fixed (both halves; the "bill settled lower" half finished in round 2, stage fix-horizon) | tests/regressions8.test.mts; tests/regressionsDecisions.test.mts "MR-64: a bill that 'varies' settled lower…" | yes | E3 |
| MR-65 | medium | How Today's month-basis total shows Left to spend this month while the money until payday is lower, so the screen's total is more than "Can I affor… | fixed | tests/regressions8.test.mts | yes | E3 |
| MR-66 | low | Update balance names a late paycheck's own past date ("Until Dec 15"), while Today, the widget and reminders say "until Dec 18". | fixed | tests/regressions8.test.mts | yes | C |
| MR-67 | medium | One-off income entered ahead of its date counts as received on that date without a tick | fixed | tests/regressions8.test.mts | yes | E1,RM,W |
| MR-68 | low | Expected one-off income lowers the saving held now | fixed | tests/regressions8.test.mts | yes | E1 |
| MR-69 | low | A credit on the card is counted as cash for bank bills | fixed | tests/regressions8.test.mts | yes | E3 |
| MR-70 | low | The saving held before payday counts bills already taken by autopay as still due before payday (dueFirst). The money is also left out of "paid", so… | fixed | tests/regressions8.test.mts | yes | E1 |
| MR-71 | low | Bill reminders skip overdue bills, autopay bills and the credit card. A bill already late gets no reminder. | fixed | tests/regressions8.test.mts | yes | S |
| MR-72 | low | The payday notification's "With it" amount is an estimate assuming the pay arrives, but it reads like a fact. | fixed | tests/regressions8.test.mts | yes | S |

## 2. Bugs found and fixed in round 2 that have MR numbers (MR-73 to MR-83)

| MR | Finding | Severity | What went wrong | Proving test (active) | Found file (locked) |
|---|---|---|---|---|---|
| MR-73 | BR-1 (big runs, #7771) | high | A bill answered Yes, then paid with another amount dated the month before, was counted twice | regressionsBigRuns "BR-1" | yes |
| MR-74 | BR-2 (#72404) | low | A second balance in a month dropped the first one's anchor, so every migration rerun wrote again (P9 rerun) | regressionsBigRuns "BR-2" | yes |
| MR-75 | BR-3 (#70915) and BR-3b (#12303) | high | An Apple Pay purchase (or a direct deposit) bought on a balance's day before it, arriving after it and answered Yes, was counted on top | regressionsBigRuns "BR-3", "BR-3b" | yes |
| MR-76 | BR-4 (#2217) | high | Deleting or editing an earlier month's card entry after a balance moved B | regressionsBigRuns "BR-4" | yes |
| MR-77 | BR-6 (#50768) | high | Spending entered ahead for a balance's day and answered No was read as made the next day, so it was not held before a payday | regressionsBigRuns "BR-6" | yes |
| MR-78 | SC-1 (#1) | low | A second balance in a month changed the calendar's earlier days | regressionsSixChecks "SC-1" | `P7_frozen_sc1-pastDaysLaterBalance.json` |
| MR-79 | SC-2 (#0) | high | An autopay answered No at a balance on a month's last day was never paid | regressionsSixChecks "SC-2" | `P2_B_d19-autopayNoMonthEnd.json` |
| MR-80 | SC-3 (#4) | high | Deleting a card purchase dated before card tracking, after a balance, moved B | regressionsSixChecks "SC-3" | `P10_B_d22-pretrackingCardDeleted.json` |
| MR-81 | SC-4 (#75007) | high | A bill payment typed ahead for a balance's day and unanswered was counted inside that day's balance | regressionsSixChecks "SC-4" | `P10_B_d22-aheadBillPaymentDeleted.json` |
| MR-82 | SC-5 (#50103) | medium | A refund to the card dated before a set, entered after the next month's balance, raised B | regressionsSixChecks "SC-5" | `P10_delta_d22-cardRefundBeforeSetAdded.json` |
| MR-83 | SC-6 (#194) | medium | An interrupted migration (M3 cut off part-way) stored other anchors than one whole run | regressionsSixChecks "SC-6" | `P9_interrupted_d20-m3AnchorsChain.json` |

BR-5 (#6351, a D21 answer after an added-and-deleted card payment) was a **harness** bug in `tests/money/toApp.ts`. It is fixed and proved by regressionsBigRuns "BR-5" (active).

## 3. Bugs found by the framework in round 1 (F1–F20)

**All 20 are fixed.** Each has an active test in `tests/regressionsFound.test.mts` (26 tests, 26 pass in strict mode) or a locked found file replayed by `tests/moneyFound.test.mts`.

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

## 4. Findings of round 2, stage by stage

Every finding below is fixed, with an active test, unless its status says otherwise. "Seen failing" means the test failed on the code before its fix (strict mode), as rule 2 requires.

### 4.1 fix-balance (D19, D22), extra findings (tests in `tests/regressionsBalance.test.mts`, 10 / 10 strict)

| # (seed 20261216) | What was wrong | Status |
|---|---|---|
| #8 | An entry's bank effect was read on the balance's day, not its own | fixed, active |
| #79 | A tick dated next month for a day before a month-end balance was not looked at | fixed, active |
| #268 | A payment linked (D10) to a late occurrence moved money on its typed day, not the occurrence's day | fixed, active |
| #223 | A deleted balance left its "already paid" tick counting | fixed, active |
| #29 (P3 balanceB) | Spending ahead answered No: B was not the typed figure at the balance | fixed, active |
| #100 (P3 addThenDelete) | The adapter remembered a Yes from a deleted balance | harness, fixed |

### 4.2 fix-residue (tests in `tests/regressionsResidue.test.mts` 8 / 8 and `regressionsDecisions.test.mts` 38 / 38)

App fixes residue-F1 to residue-F11 are listed in [fixlog-R2-fix-residue.md](fixlog-R2-fix-residue.md):
- no repeating pay with A < 0 shows a shortfall;
- How Today has no filler line;
- the rest of a partner's part payment;
- legacy months and the first day of use;
- late pay of last month in Quick add;
- income entered ahead and confirmed later;
- an unanswered autopay after month end;
- linked payments and spending typed ahead for a balance's day;
- a card payment typed ahead;
- a partial payment of last month's unpaid bill.

All are fixed and active. The harness fixes H1–H4 are in the adapter. **The 11 equivalent-entry (P6) failures** of the previous 110,000-budget run:
- 7 are fixed by D21 (fix-card);
- the other 4 are D-older, a todo awaiting the user;
- in the final Run A, P6 fails in 1 scenario (#24514, D-older).

### 4.3 triage-1, triage-2, triage-3 (tests in `tests/regressionsTriage1..3.test.mts`, 6 / 5 / 6 strict)

| Id | Stage | What was wrong | Status | Proving test |
|---|---|---|---|---|
| A1 | triage-1 | A card payment typed ahead and read "not yet" was taken off again after the next day's balance | fixed | regressionsTriage1 "card payment typed ahead for a balance's day, then a balance…" |
| A2 | triage-1 | Plan's tick of the rest of a partner's part payment dropped the part already paid | fixed | regressionsTriage1 "the rest of a bill a partner part-paid…" |
| A4 | triage-1 | A late payment of an earlier bill shrank the wrong paycheck's saving share | fixed | regressionsTriage1 "a late payment of last month's bill…" |
| A7 | triage-1 | The last paycheck before the D23 cap saw no bills after the months read | fixed | regressionsTriage1 "the last paycheck before the D23 cap…" |
| A8 | triage-1 | A payment of a bill's rest typed for next month was in no Due | fixed | regressionsTriage1 "a payment of a bill's rest typed for next month…" |
| R7 | triage-1 | A deleted balance's "already in it" tick still settled the bill after month end | fixed | regressionsTriage1 "a balance deleted takes its 'already in it' answer with it…" |
| R2 | triage-2 | A late tick held by a balance counted in the month it was ticked, not its due month | fixed (the part the balance holds; the rest is P-2) | regressionsTriage2 "R2" |
| R4 | triage-2 | D10 offered at most three occurrences, so a payment of the fourth was never linked | fixed | regressionsTriage2 "R4" ×2 |
| R5 | triage-2 | A late paycheck's saving share missed last month's bills of its pay period | fixed | regressionsTriage2 "R5" |
| R8 | triage-2 | An Apple Pay purchase made after a balance on its own day was asked about as if it had no time | fixed | regressionsTriage2 "R8" |
| R1 | triage-3 | Spending entered ahead for a balance's day and unanswered was not held (D19 point 4) | fixed | regressionsTriage3 "R1" ×2 |
| R3 (a) | triage-3 | D10 never offered a part-paid occurrence for the full payment | fixed | regressionsTriage3 "R3 (a)" |
| R3 (question) | triage-3 | The D11 question for two people's ticks with different amounts was not built | fixed: new question, new string `home.tick_conflict_question` | regressionsTriage3 "the D11 question" |
| R9 | triage-3 | A pay tick with another amount after a Yes | harness (the app already had the path) | regressionsTriage3 "R9" |
| R10 | triage-3 | A bill answered Yes, then paid with another amount, stayed partly due | fixed | regressionsTriage3 "R10" |
| R6 | triage-1/2 | A legacy bill left unpaid before a version-1 balance | **reclassified as a README gap** (G-legacyUnpaid, PROPOSED P-12 family) | open found `P2_S_legacyUnpaidBeforeV1Balance-t2.json` |
| G-* gaps | triage-1/2/3 | G-aheadTick, G-payTickAhead, G-restAhead, G-D19NoThenD7, G-heldLater, G-d11Settled, G-d11Shown, G-d11Rest, same-day share order, G7, A.4.10 | **README gaps awaiting the user** | open found files (§6) |

### 4.4 Customer audit and its two fix stages (tests in `tests/regressionsCustomers.test.mts` 12 / 11 + 1 todo, `regressionsCustomerFix.test.mts` 2 / 2, `regressionsCustomerFix2.test.mts` 4 / 4)

| Id | What | Status | Proving test |
|---|---|---|---|
| CUST-1 (B1) | Older card debt confirmed at setup counted as spent on day one | fixed | regressionsCustomers "CUST-1"; CF1-2 (mid-run) |
| CUST-2 (B2) | How Today contradicted Today with no repeating pay | fixed | regressionsCustomers "CUST-2"; CF1-1 |
| CUST-3 (B3) | An unanswered setup-day autopay stayed due for ever | adapter fixed (customer-fix-1); asked again on each opening (CF2-1) | regressionsCustomers "CUST-3"; CF2-1 |
| CUST-4 | Q3, the month of a late tick | **rule question**; test pins the current reading | regressionsCustomers "CUST-4" (active, pinned) |
| CUST-5, CUST-6 | Q4, amount-varies amounts | **rule question**; pinned | regressionsCustomers "CUST-5", "CUST-6" |
| CUST-7, CUST-8 | Q1, held against kept saving | **rule question**; rule outcome | regressionsCustomers "CUST-7", "CUST-8" |
| CUST-9 (M1) | model 2 counted weekly occurrences before the rhythm's start | model 2 fixed (cf1-1, README A.4.1) | regressionsCustomers "CUST-9" |
| CUST-10 (B4) | A later balance moved a late paycheck into another month and wiped its saving | fixed | regressionsCustomers "CUST-10" |
| CUST-11 | How Today's total with A positive and no repeating pay | fixed | regressionsCustomers "CUST-11" |
| CUST-12 (B5) | The deeper shortfall when the month is over | **rule question RQ-6**; todo | regressionsCustomers "CUST-12" (**todo**) |
| CF1-1, CF1-2 | Branches of CUST-2 and CUST-1 | fixed | regressionsCustomerFix "CF1-1", "CF1-2" |
| CF2-1, CF2-2, CF2-3 | An unanswered D19 item (setup autopay, a pay on an Update balance's day, spending ahead) is asked again; the later answer reads as if given at the balance | fixed | regressionsCustomerFix2 "CF2-1", "CF2-2", "CF2-3" |
| CF2-4 | A Yes without its tick owed again next month | fixed | regressionsCustomerFix2 "CF2-4" |
| `CUST_lateTickSharePeriod` | Q4 (as CUST-6), found by C-6 without a test | **rule question**; rule-outcome test | regressionsSixChecks "CUST_lateTickSharePeriod" |

### 4.5 Big runs, finish-fixes and six-checks

BR-1 to BR-6 and SC-1 to SC-6 are in §2. The six-checks suite also saved two README gaps as todo tests (§7):
- #75024 (G-payTickAhead);
- #50469 (P-3 with D11).

It also proposed P-11, which is not a code change.

### 4.6 fix-1 (final validation, iteration 1), tests in `tests/regressionsFinalFix.test.mts` (15 tests: 6 pass, 9 todo)

| Id | What | Status | Test |
|---|---|---|---|
| G1–G3 / FF-1, FF-1b | Generator faults: a tick naming an occurrence its template does not have yet (#46, #86403, #64801) | generator fixed | FF-1, FF-1b (active) |
| FF-2 | The generator answered D21 "older debt" for a payment that was not above what was owed (#82243) | generator fixed | FF-2 (active) |
| FF-3 | A card payment that becomes extra after a delete stays a credit (#82243, P-14) | app, model 1 and model 2 agree | FF-3 (active) |
| FF-4 | D19 Yes, then skip, then tick (#10750) | **PROPOSED P-13**; todo | FF-4 (**todo**); found `P11_B_d19-billYesSkipThenTick.json` (open) |
| FF-5 | R-6 written out by hand | the models disagree; **PROPOSED P-12** | FF-5 (active: it asserts the disagreement as found) |
| FF-6 | One test per saved model disagreement: 6 R-6, 1 R-4, 1 same-day share order | **todo** until the user rules | FF-6 ×8 (**todo**) |

### 4.7 The two reference models (oracle stages and the oracle review)

The model errors found and fixed (m2-*, o1-*, t1-*, cf1-1, and the unlogged rv-1 to rv-4) are in [model-changes.md](model-changes.md), each with its README rule and a hand calculation. The oracle review judged every one justified ([validation-report.md](validation-report.md) §13). The three disagreements left (R-6, R-4, same-day share order) are saved under `tests/money/found/oracles/`.


## 5. Saved failures: totals

| Kind | Files | Status |
|---|---|---|
| `tests/money/found/*.json` | 353 | **303 locked** in `found/fixed.json` (304 entries; 1 marked reopened). All 303 pass in strict mode. **50 open** (§6) |
| `tests/money/found/oracles/*.json` | 8 | 6 R-6 (FF-5 active over all six; FF-6 todo each), 1 R-4 (todo), 1 same-day share order (todo) |
| `tests/money/customers-found/*.json` | 13 | 12 with active tests; 1 todo (`CUST_howTodayDeeperShortfall.json`, CUST-12, RQ-6) |
| Named findings in this round's logs (BR, SC, CUST, CF, MR, triage R) | 61 | 60 active; 1 todo (CUST-12) |
| **All (C-6)** | **435** | **0 without a permanent test** |

**A gap in item 6 found by the report stage:** root cause **G7** (README gap; Run A 1,617 and Run B 1,528 failing scenario-subchecks of P7 `dayD` / `after`) has **no open found file and no todo test**. The locked files `P7_dayD_graphDraggedDay.json` and `P7_after_graphDraggedDay.json` are earlier examples that were fixed (seed 20261216 #27), not G7. C-6 does not see the gap, because it counts saved files and named finding ids, and G7 is neither. The smallest G7 examples are Run A #38624 (New York, 0 events, KWD) and Run B #8991 (New York, 0 events, USD) ([runs-r2-examples.md](runs-r2-examples.md)). Saving one as an open found file needs an edit under `tests/`, which this docs-only stage may not make. It is listed as a next step. The other root causes without a file of their own are harness items (preMigration; the adapter's goal-change delete) or are covered by their class's file: G-enteredAhead (cardPayment) by the class D / P-1 file `P10_delta_d22Add.json`.

## 6. Open found files (README gaps and readings awaiting the user)

Each is replayed by `tests/moneyFound.test.mts` as a todo naming its README item, and `MONEY_STRICT=1` fails it. The reason is the one stored in the file. Those named "MR-xx" or "unfiled" are older files whose remaining difference was traced to the README gaps in triage-1/2/3 and finish-fixes ([runs-r2.md](runs-r2.md) §5.1).

| File | README item (from the file) | Replayed by |
|---|---|---|
| `P10_B_d22-ddReexpectedAfterEarlyTickDeleted.json` | D22 point 3 with a direct deposit (README question) | moneyFound.test.mts (todo) |
| `P10_delta_d22Add.json` | D22 (MR-25) | moneyFound.test.mts (todo) |
| `P10_modelB_d11-shownDuplicateCountsAfterDelete.json` | D11 G-d11Shown with D22 (README gap) | moneyFound.test.mts (todo) |
| `P10_modelB_d22-ddReexpectedAfterEarlyTickDeleted.json` | D22 point 3 with a direct deposit (README question) | moneyFound.test.mts (todo) |
| `P11_B_d11-typedForSettledNextOccurrence.json` | P-3 with D11 (README gap) | moneyFound.test.mts (todo) |
| `P11_B_d19-billYesSkipThenTick.json` | D19 Yes then skip (README gap, triage-2 #4495; PROPOSED P-13) | moneyFound.test.mts (todo); regressionsFinalFix.test.mts "FF-4: a bill answered 'Yes, already in this balance' at Setu…" |
| `P11_B_d19-partnerPayTickAheadNo.json` | G-payTickAhead (README gap, triage-1) | moneyFound.test.mts (todo); regressionsSixChecks.test.mts "G-payTickAhead with D19 No: a partner's pay tick made the da…" |
| `P2_B_aheadTickLinked-t2.json` | D19 point 1, README gap (G-aheadTick) | moneyFound.test.mts (todo) |
| `P2_DueBeforeP_v1AheadEntry-t2.json` | §10.2 M3 (b) | moneyFound.test.mts (todo) |
| `P2_Due_d11RestOrSame-t3.json` | §3 rulings vs D11, README gap (G-d11Rest) | moneyFound.test.mts (todo) |
| `P2_Exp_payTickAhead-t2.json` | D1 vs a tick, README gap (G-payTickAhead) | moneyFound.test.mts (todo) |
| `P2_L_heldThenLaterBalance-t3.json` | D19 point 4 vs D7/D22, README gap (G-heldLater) | moneyFound.test.mts (todo) |
| `P2_P_d11TypedForSettled-t3.json` | §8.5 P-3 with D11, README gap | moneyFound.test.mts (todo) |
| `P2_R_aheadTickLinked-t2.json` | D19 point 1, README gap (G-aheadTick) | moneyFound.test.mts (todo) |
| `P2_R_d11TickAfterShownTicked-t3.json` | D11, README gap (G-d11Shown) | moneyFound.test.mts (todo) |
| `P2_S_legacyUnpaidBeforeV1Balance-t2.json` | §10.3 'for B as well' vs §10.5, README gap | moneyFound.test.mts (todo) |
| `P2_SaveHeld_sameDayShareOrder-t2.json` | §3 rulings (cumulative rounding order), README gap | moneyFound.test.mts (todo) |
| `P2_cash_restPaidAhead-t2.json` | §3 rulings (payment of the rest), README gap | moneyFound.test.mts (todo) |
| `P2_most_d19NoThenLaterBalance-t2.json` | D19 point 2 vs D7, README gap | moneyFound.test.mts (todo) |
| `P3_cardPayL_cardCreditD21.json` | D21 (MR-29, MR-33) | moneyFound.test.mts (todo) |
| `P4_committed_q5-legacyLeftoverThenShortMonth.json` | Q5 (customer-outcomes.md, open decision) | moneyFound.test.mts (todo) |
| `P5_noShortfall_applePayReimport.json` | unfiled | moneyFound.test.mts (todo) |
| `P5_noShortfall_cardCreditD21.json` | D21 (MR-29, MR-33) | moneyFound.test.mts (todo) |
| `P5_noShortfall_cardRefundD21.json` | D21 | moneyFound.test.mts (todo) |
| `P5_noShortfall_d19WrongAnswer.json` | D19 | moneyFound.test.mts (todo) |
| `P5_noShortfall_partnerDuplicateTick.json` | MR-18 | moneyFound.test.mts (todo) |
| `P5_noShortfall_setSavings.json` | MR-34 | moneyFound.test.mts (todo) |
| `P5_noShortfall_v1PhoneBalance.json` | D20 (P-8) | moneyFound.test.mts (todo) |
| `P5_todayPositive_cardCreditD21.json` | D21 (MR-29, MR-33) | moneyFound.test.mts (todo) |
| `P5_todayPositive_migratedMidMonth.json` | D20 | moneyFound.test.mts (todo) |
| `P5_todayPositive_v1PhoneBalance.json` | D20 (P-8) | moneyFound.test.mts (todo) |
| `P8_verdict@most+1_balanceDayAutoItem.json` | MR-01 | moneyFound.test.mts (todo) |
| `P8_verdict@most+1_cardCreditD21.json` | D21 (MR-29, MR-33) | moneyFound.test.mts (todo) |
| `P8_verdict@most+1_d19Unanswered.json` | D19 | moneyFound.test.mts (todo) |
| `P8_verdict@most+1_samePersonPayTwice-t2.json` | §8.5 class G (P-3) | moneyFound.test.mts (todo) |
| `P8_verdict@most+1_v1PhoneBalance.json` | D20 (P-8) | moneyFound.test.mts (todo) |
| `P8_verdict@most_applePayReimport.json` | unfiled | moneyFound.test.mts (todo) |
| `P8_verdict@most_cardCreditD21.json` | D21 (MR-29, MR-33) | moneyFound.test.mts (todo) |
| `P8_verdict@most_d19No.json` | D19 | moneyFound.test.mts (todo) |
| `P8_verdict@most_d19YesThenSkip-t2.json` | D19, README gap | moneyFound.test.mts (todo) |
| `P8_verdict@most_delete.json` | unfiled | moneyFound.test.mts (todo) |
| `P8_verdict@most_earlyTickNextMonth.json` | MR-30 | moneyFound.test.mts (todo) |
| `P8_verdict@most_payRest.json` | MR-08 (**reopened** in fixed.json; it passes in strict mode on the final code) | moneyFound.test.mts |
| `P8_verdict@most_takeout.json` | MR-12 | moneyFound.test.mts (todo) |
| `P8_verdict@todayLeft+1_cardCreditD21.json` | D21 (MR-29, MR-33) | moneyFound.test.mts (todo) |
| `P8_verdict@todayLeft+1_d19Unanswered.json` | D19 | moneyFound.test.mts (todo) |
| `P8_verdict@todayLeft+1_d19Yes.json` | D19 | moneyFound.test.mts (todo) |
| `P8_verdict@todayLeft+1_earlyTickNextMonth.json` | MR-30 | moneyFound.test.mts (todo) |
| `P8_verdict@todayLeft+1_migratedMidMonth.json` | D20 | moneyFound.test.mts (todo) |
| `P8_verdict@todayLeft_migratedMidMonth.json` | D20 | moneyFound.test.mts (todo) |

## 7. The 13 todo regression tests (each fails with `REGRESSION_STRICT=1` until the user rules)

| File | Test | Waiting for |
|---|---|---|
| regressionsCard | "D-older: a purchase made before a payment answered 'older debt' and entered after it gives the same numbers whoever entered it" | D-older (order within a day; README §8.5 class D) |
| regressionsCustomers | "CUST-12: when the month is also over, Today and How Today show the deeper shortfall" | RQ-6 (B5) |
| regressionsSixChecks | "G-payTickAhead with D19 No …" (seed 762764649 #75024, UTC) | G-payTickAhead |
| regressionsSixChecks | "P-3 with D11 at a balance …" (seed 762764649 #50469, Honolulu) | P-3 with D11 (G-d11Settled) |
| regressionsFinalFix | "FF-4: a bill answered 'Yes, already in this balance' at Setup, then skipped, then ticked keeps B at the balance" (#10750) | PROPOSED P-13 |
| regressionsFinalFix | "FF-6 ORA_R6_legacyPartTickV1Day-…" ×6 | PROPOSED P-12 (R-6) |
| regressionsFinalFix | "FF-6 ORA_R4_payTickThenSkip-20261216-4378" | R-4 |
| regressionsFinalFix | "FF-6 ORA_shareOrder_samePayDay-762764649-6328" | same-day share order |

## 8. HISTORY

This page replaces the round-1 reconciliation of 2026-12-16. At that time:
- 71 of 72 bugs were fixed, MR-64 was partial and MR-28 was todo;
- 20 framework bugs (F1–F20) were fixed;
- strict mode gave 72 of 73 tests passing.

Those statuses are superseded by §1–§7.
