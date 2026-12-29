# Screens and "Can I afford it?"

> **Round 3 Part B (2026-12-21): P-5.** Plan shows, for a budget with no repeating pay, "Next income expected" (optional date, never an amount) and, when bills after the planning period are not covered, "Bills to <date> need <amount> more. Add income when you know it." How Today adds "No regular payday is set, so Budget Geek plans until <date> …". Today says "Short by <run-out day>" when short inside the period. "Can I afford it?" uses A over the period. See README §8.5 P-5.

[← Money rules](README.md)

> **Final status (report stage, 2026-12-21; final code = freeze `008f20c6da16963ecb1fecf26e2166caca88beb44e98dec547e2a0ffaa501780`, recorded by git commit `e6de588`).** This page was written against the code of 2026-12-16. Read its "Today in code" / ⚠️ markers as the state **before** the fixes. Since then:
> - **Every bug a ⚠️ names is fixed**, with an active regression test that passes in strict mode: MR-01 to MR-72, MR-64 included (both halves), and MR-28 ([bugs.md](bugs.md) §0, [reconciliation.md](reconciliation.md)).
> - **The user's decisions of 2026-12-17 replace three readings on this page:**
>   - D15's "older card balance by default" is replaced by **D21**: a payment above what is owed is a card credit unless the user confirms older debt.
>   - The **bridge (LB)** of D3/MR-11 is **retired by D20**: LB = 0, and legacy savings are never cash.
>   - D6's same-day question is replaced by **D19**: one Yes/No per item, stored on the balance.
>   - Where an older paragraph here disagrees with README §8.4, §8.4 wins.
> - D19–D24 are built. Their status, tests and open points are in README §8.6. The final validation is in [validation-report.md](validation-report.md), [runs-r2.md](runs-r2.md) and [release-readiness.md](release-readiness.md).
> - Principle 7 (one number, one function) was checked on the final code through the screens' functions (`tests/money/toApp.ts`, not the rendered screens):
>   - How Today's lines add up: C7:howTodayAddsUp 0 / 799,716 and howNoResidualLine 0 / 3,233,193;
>   - Today equals the graph's first point: C7:graphToday 0 / 624,758;
>   - D24 graph drags: 0 / 84,470;
>   - most = max(0, min(L, A)): C7:most 0 / 803,957;
>   - "Can I afford it?" verdicts: P8, whose remaining failures follow the open README items of L and A.
> - Rendered screens, notifications, the widget and the Cloud Functions are not tested ([release-readiness.md](release-readiness.md), UNTESTED INTEGRATIONS).

> Experiment files named below (`*.test.mts`) were throwaway scripts run against the real code while writing this guide. They are not in the repo; step 3 turns these examples into permanent tests.

How this was checked: I read the code for every surface. I then ran new experiments, each with explicit dates and `setIncomeConfirmedFrom` set first. All amounts were compared in whole cents.
- `consistency.test.mts` works out every surface's number on the sample budget for Dec 10 and Dec 20.
- `afford.test.mts` covers the principle 8 table, the worked example and the B5 cases.
- `lateuntil.test.mts` and `tightcal.test.mts` cover two mismatches found in this pass (now MR-66 and MR-60).
- `afford-b5.test.mts` re-reads B, C, L and the app's answers for the B5 cases and the worked example, so the README targets below could be worked out by hand.
- `payday-first.test.mts` covers the payday notification and the first-number slide at the end of setup.

All app values below were run again on 2026-12-16 and are unchanged. Every "target" value is worked out by hand from the README (§3, §4.2, §5.3, §6 and decisions D1–D18), in whole cents.

**About audit ids.** The core-month audit and the surfaces audit both number their bugs B1 to B18, so the same id can mean two different bugs. Below they are written **core-B…** and **surf-B…**. All other ids (INC-, COR-, BUG-, SB, CB) are already unique. Refuted items (surf-B7, surf-B13, surf-B18, CB7, COR-13, COR-15, core-B14) are not cited as bugs. Each audit id is followed by its MR number from [bugs.md](bugs.md), as "audit-id (MR-nn)". The mismatches this pass found are now in the register too: MR-60 (calendar and toast short state), MR-61 (Plan still-to-pay sum), MR-62 (Year bar), MR-63 (saving screen "has left"), MR-65 (How Today month total vs A) and MR-66 (Update balance "until" date). The one without a number, "Savings" meaning three things, is settled by D9 and README §2.3.

---

> **Round 3 Part A (2026-12-21).** Two screen changes, no new numbers: a tick's entry screen labels its date "Paid on" / "Received on" (changing it saves the actual day, README §8.5 P-2); skipping an item a balance answered "Yes, already in this balance" asks "Skip it anyway?" (Keep it / Skip it, §8.5 P-13). Every figure on every surface comes from the same functions as before ([fixlog-round3A.md](fixlog-round3A.md)).

## Section 1: Consistency matrix (principle 7: one number, one function, one name)

### The canonical numbers
"Canonical" means the one function that should decide that number for every screen.

| Symbol | Plain meaning | Canonical function |
|---|---|---|
| L | Left to spend this month (the plan, includes pay still to come) | `monthFigures().left`, monthSummary.ts:1135-1173 (formula at 1153-1158) |
| Today | What can be spent today | `monthFigures().today` = `spendableToday`, monthSummary.ts:842-1112 (`left` at 1014/1059, `short` at 1085) |
| A | Safe to spend until payday (may be below zero) | `today.waiting.inHand − today.waiting.short`, monthSummary.ts:1041, 1083-1085, built on `cashInHand.untilPayday` (:461) |
| P | The "until \<date\>" on every screen | `today.waiting.until`. Update balance uses its own date today (MR-66) |
| B | What the bank should show | `planCorrection().appBalance`, correction.ts:146-147 |
| Due | Bills still to pay this month | `billsStillDue`, monthSummary.ts:304-321 |
| C | Owed on the credit card, counted from Dec 1, 2026 (`CARD_TRACKING_START`) or the last "set" | `cardOwed().owed`, creditCard.ts:153 |
| carry | Earlier months' result | `carryInto`, savings.ts:25-55 |

On the sample budget, balance check M (`B + Exp = L + Due + SaveM + S + C`, README §3) came out exact to the cent on all six days tested (Dec 5, 10, 16, 20, 28 and 31). Balance check H (`B = A + DueBeforeP + Ahead + SaveNow + max(C, 0) + max(Moved, 0)`) also balances on all six days, with A from the README §4.2 formula. On Dec 5 and Dec 10, the two days with pay still to come, that A equals the code's A to the cent. From Dec 16 the code has no A; the README gives one under D2 (P = Jan 1), so on those days check H is a hand check only.

The parts, the same on every day:
- carry = 1,383.00. Moved = moves in − take-outs since the last Reset savings = 160.00 (120.00 in Nov, 40.00 in Dec).
- S = max(carry, 0) + Moved = 1,383.00 + 160.00 = 1,543.00.
- Bridge = max(carry, 0) + min(Moved, 0) = 1,383.00 + 0.00 = 1,383.00, and max(Moved, 0) = 160.00 (= S − Bridge).
- Goal 300.00, so SaveM = min(300.00, 4,200.00) = 300.00.
- SaveNow before Dec 16: the Dec 1 pay's share = 300.00 × 2,100.00 ÷ (2,100.00 received + 2,100.00 repeating pay still expected) = 150.00. Its cap, what is left of that pay after its own period's bills (Dec 1–15: rent 1,200.00 + streaming 16.00 + phone 65.00 = 1,281.00), is 819.00, so it does not bite. The other caps: SaveM + min(L, 0) = 300.00; B − DueBeforeP − Ahead − max(C, 0) − max(Moved, 0) = 2,311.10 − 65.00 − 0.00 − 71.20 − 160.00 = 2,014.90 on Dec 5 (1,822.70 on Dec 10). So SaveNow = 150.00.
- SaveNow from Dec 16: no repeating pay is still expected this month, so the shares sum to SaveM: 150.00 + 150.00 = 300.00. The Dec 16 pay's cap is 2,100.00 − 235.00 = 1,865.00, and the third cap is at least 2,841.25 (Dec 31: 3,286.05 − 0.00 − 0.00 − 284.80 − 160.00). So SaveNow = 300.00.

| Day | P (H) | Check M: B + Exp = L + Due + SaveM + S + C | Check H: B = A + DueBeforeP + Ahead + SaveNow + max(C,0) + max(Moved,0) |
|---|---|---|---|
| Dec 5 | Dec 16 (Jan 1) | 2,311.10 + 2,100.00 = 4,411.10 = 2,196.90 + 300.00 + 300.00 + 1,543.00 + 71.20 | 2,311.10 = 1,864.90 + 65.00 + 0.00 + 150.00 + 71.20 + 160.00 |
| Dec 10 | Dec 16 (Jan 1) | 2,118.90 + 2,100.00 = 4,218.90 = 2,004.70 + 300.00 + 300.00 + 1,543.00 + 71.20 | 2,118.90 = 1,672.70 + 65.00 + 0.00 + 150.00 + 71.20 + 160.00 |
| Dec 16 | Jan 1 (Jan 16) | 3,942.95 + 0.00 = 3,942.95 = 1,722.55 + 235.00 + 300.00 + 1,543.00 + 142.40 | 3,942.95 = 3,105.55 + 235.00 + 0.00 + 300.00 + 142.40 + 160.00 |
| Dec 20 | Jan 1 (Jan 16) | 3,830.20 + 0.00 = 3,830.20 = 1,598.60 + 175.00 + 300.00 + 1,543.00 + 213.60 | 3,830.20 = 2,981.60 + 175.00 + 0.00 + 300.00 + 213.60 + 160.00 |
| Dec 28 | Jan 1 (Jan 16) | 3,434.75 + 0.00 = 3,434.75 = 1,306.95 + 0.00 + 300.00 + 1,543.00 + 284.80 | 3,434.75 = 2,689.95 + 0.00 + 0.00 + 300.00 + 284.80 + 160.00 |
| Dec 31 | Jan 1 (Jan 16) | 3,286.05 + 0.00 = 3,286.05 = 1,158.25 + 0.00 + 300.00 + 1,543.00 + 284.80 | 3,286.05 = 2,541.25 + 0.00 + 0.00 + 300.00 + 284.80 + 160.00 |

- DueBeforeP: Dec 5 and 10, the autopay phone bill (65.00, Dec 12). From Dec 16, all of December's unpaid bills, because P is Jan 1 (D2): internet 60.00 + insurance 140.00 + gym 35.00 = 235.00 on Dec 16, 175.00 on Dec 20, then 0.00. January has no bill before Jan 1. Rent on Jan 1 falls on a payday, so it belongs to the Jan 1 pay period, not to DueBeforeP.
- Ahead is 0.00 on every day. It is the running total over the pay periods from P to the day before H, with no saving share taken off:
  - Dec 5 and 10 (P = Dec 16, H = Jan 1): Dec 16–31 adds pay 2,100.00 − bills 235.00 = 1,865.00. The total never goes below 0.
  - From Dec 16 (P = Jan 1, H = Jan 16): Jan 1–15 adds pay 2,100.00 − bills 1,281.00 (rent 1,200.00 + streaming 16.00 + phone 65.00) = 819.00. The total never goes below 0.
- L checked by hand with README §4.1 on all six days. Dec 10: 4,200.00 − (cash and debit spending 268.10 + bills paid 1,216.00 + Due 300.00 + card purchases 71.20 + moves in 40.00) − 300.00 + 0.00 = 2,004.70.

### What one budget shows on every surface (sample budget, Dec 10, 15:00)
On this day: L = 2,004.70, A = 1,672.70 until Dec 16, and Today = 389.73.

- **Same as the canonical numbers:**
  - Today number: 389.73.
  - Calendar today cell: allowance 394.48, leftover 389.73 (same as Today's per-day amount and today's left).
  - Widget: 389.73, with detail "1,672.70 · Until Dec 16" (that is A).
  - Reminder: "You have $1,672.70 to last until Dec 16. Today you can spend $389.73."
  - Update balance: placeholder 2,118.90 (= B), preview 1,672.70 (= A).
  - Graph: a tried spend of 100 gives today 289.73 and tomorrow 366.64, the same as entering the purchase.
  - Payday notification for Dec 16 (written on Dec 10, with the daily check-in on): "Paycheck (2,100.00) is due today and now counts in your budget … With it, you can spend up to 851.15 today." That is spendableToday at 09:00 on Dec 16 with the entries as they stand on Dec 10, the same as Today would show that morning if nothing more were entered.
- **Different:**
  - How Today total shows "Left to spend 2,004.70" (that is L, which includes the 2,100 paycheck still to come). Afford's limit is 1,672.64.
  - The first-number slide, had setup ended on this day, would show the same 2,004.70 as its "Left this month" total, and 394.48 as its big figure (the day's share, not today's left of 389.73).
  - Spent tab "Left this month" shows 504.70.
  - Savings shows 1,843.00 (S + all of SaveM). The README total (D9) is S + SaveNow = 1,543.00 + 150.00 = **1,693.00**. On Dec 20, with both paychecks in, the two agree (1,543.00 + 300.00 = 1,843.00).
  - Export Net for December is 504.70, the same as Spent's figure.
- **Status on Dec 10:**
  - ⚠️ How Today total: shows L where A < L. Fixed by D4 (MR-65): show A, 1,672.70, "until Dec 16".
  - ⚠️ Afford: 1,672.64 vs 1,672.70. Plain bug fix MR-40.
  - ⚠️ Spent's "Left this month" (504.70) is a different number under the same name as L. Fixed by D5 (MR-19).
  - ⚠️ Savings: 1,843.00 vs 1,693.00. Fixed by D9 (MR-02).
  - ✅ Today, calendar, widget, reminder, Update balance, graph and the payday notification.

### Matrix
| Surface | Number shown | Function that computes it (file:line) | Same function as the canonical number? | Same name for the same meaning? | Issue (audit id) |
|---|---|---|---|---|---|
| **Today number** | "Left to spend today" = today.left. When nothing is in hand: "−X · Short until \<date\>" (waiting.short). When the month is over: "Over by" / "Into your savings by" (shortfallOf on L). | useBudgetMonth.ts:108-131 → spendableToday. Shown at TodayScreen.tsx:388; over panel at :94 and :468 | **Yes** (spendableToday). L is a copy of monthFigures' formula (useBudgetMonth.ts:108-112). It gives the same result today: 389.73 on both. | Yes. Same words as the widget. | Today can be more than min(L, A): core-B5 (MR-09), BUG-CLAMP (MR-09), plain bug fix, README §5.4. Late pay: INC-1 (MR-03), BUG-LATE (MR-03), surf-B4 (MR-03), core-B2 (MR-03), COR-11 (MR-03); D1. Month end: BUG-XMONTH (MR-04), core-B3 (MR-04), INC-5 (MR-04); D2. Bridge and moves: core-B1 (MR-12), SB2 (MR-12), SB3 (MR-11); D3. Jump on payday: core-B13 (MR-41); D1. A gift, refund or take-out dated later sets the "until" date (MR-56, plain bug fix; README §4.2: only repeating pay sets P). A refund above today's spending is spread over the whole month (MR-64, D16). A later paycheck that can't cover its bills still has its saving share held now (MR-57, D9). |
| **How Today screen** (total + hidden breakdown) | Heading "Left until payday · \<date\>" (hand basis) or "Left this month" (month basis). Total "Left to spend". Then "Left to spend today". | explainToday.ts:21-151, called from HowTodayScreen.tsx:31-39 and shown at :62-87. | **Partly.** The today block is spendableToday. The total is rebuilt from its lines: on month basis it equals L (2,004.70, checked). On hand basis with no balance given it leaves out refunds and take-outs. On hand basis with a balance given it adds a made-up "Spent" line to make the sum match. | **No.** "Left this month" means L here but cash on Spent. "Left to spend" means A on hand basis and L on month basis. The "Savings" line is moves only (−40.00 on Dec 10). | core-B10 (MR-20), BUG-HOW-REFUND (MR-20), plain bug fix. core-B12 (MR-19), surf-B5 (MR-19): names, D5. The month-basis total shows L as "Left to spend" while A < L (2,004.70 vs 1,672.70): MR-65, fixed by D4. No run-out date when short (MR-58, plain bug fix; README §4.2). "Savings" means three different numbers: D9 fixes the total (S + SaveNow) and README §2.3 names moves "Moved to savings". |
| **First-number slide** (the last slide of setup) | Big figure: the day's share (perDay), or "Short until \<date\>" (waiting.short), or "Over by" / "Into your savings by". Lines and total as on How Today. One slice per day, each showing perDay. "From \<date\>: about X a day". | FirstNumber.tsx:48-120 → useBudgetMonth (spendableToday) and explainToday; the "from \<date\>" line comes from daysAhead (:80-94) | **Yes** for the daily figure, the short and the over states (the same as Today). The total is explainToday's, so it has How Today's issues. The "from \<date\>" figure is the graph's forecast. | **Mostly.** The big figure is the day's share, while Today shows today's left. On a new budget's first day, with nothing entered that day, the two are the same. | The total inherits MR-65 (D4) and MR-20. Each slice shows the same rounded share; under README §5.3 the days of a run can differ by one minor unit, and the last day gets the rest (code reading, display only, no id). The "from \<date\>" line inherits MR-21. |
| **Can I afford it** | "Yes" with "You'd still have X left today" (README: "Yes, today"), "Yes, if you go easier", or "Not right now · The most that fits right now is X" | afford.ts:46-113, called from AffordScreen.tsx:38-52 | **Yes.** It calls monthFigures up to 3 times per price tried. | n/a (no other surface shows "most") | BUG-AFFORD-CENTS (MR-40) and COR-17 (MR-40): about 1 cent short per day left. BUG-AFFORD-NULL (MR-23): no answer when L ≤ 0. core-B5 (MR-09) and BUG-CLAMP (MR-09): most above min(L, A). INC-1 (MR-03): late pay, D1. All but D1 are plain bug fixes. Details in Section 2. |
| **Spent tab** | "Spent" (to today); "Received"; "Left this month" (this month) or "Left" (other months) | Own sums at ExpensesScreen.tsx:61-103. Left = balanceByEntries at :107 | Spent and Received: **own formulas**, not monthFigures' earned/spent (they leave out unpaid bills and future-dated entries). Left: balanceByEntries, the same as Update balance's bankParts.month and the export's Net. | **No.** "Left this month" here is this month's cash change (504.70). Reminders and How Today use the same words for L (2,004.70). | surf-B5 (MR-19), core-B12 (MR-19): D5. SB10 (MR-44): a move into savings shows as spent today on Today but not here; README §2.3 says a move is "Moved to savings", never "Spent". surf-B2 (MR-16): income invented for past months, D12. |
| **Plan**: Left to spend | Not shown on Plan since the 2026-12-12 redesign. L appears instead on How Today, Today's month-over panel, reminders, the widget detail, the Update balance preview and the Year bar for this month (README §4.1). | n/a | n/a | n/a | None. L's one name everywhere is D5. |
| **Plan**: Still to pay (band), "X to come" | Σ unpaid repeating bills (overdue ones included); pay still expected | useBudgetMonth.ts:88-103 (unpaidTotal) and :145-182 (pendingIncome); PlanScreen.tsx:304-317 | **No.** Its own sum, not billsStillDue. It leaves out one-off expenses entered for a later day. Equal on the sample: 300.00 = 300.00. | **No.** "Still to pay" here and "Bills still to pay" on How Today (billsStillDue) differ when a one-off expense is entered ahead. | MR-61 (plain bug fix): one-off expenses entered ahead are missing (code reading); README §3 defines Due to include them. surf-B11 (MR-43): the card row is listed but not in the total. COR-9 (MR-24), core-B6 (MR-24): an ended month's unpaid bill is listed as owed but counted as spent, D8. INC-2 (MR-07), INC-3 (MR-08), INC-7 (MR-08), INC-8 (X-01): late or partial payments, D10. |
| **Plan**: Credit card row | \|owed\|, "Due \<date\>" or "Credit on card" | PlanScreen.tsx:230-252 → cardOwed | **Yes** | Yes | CB1 (MR-15), CB2 (MR-27), CB3 (MR-32), CB4 (MR-33), CB5 (MR-28), CB6 (MR-29), COR-10 (MR-29). CB4 (MR-33): a card credit is lost; README §3 lets C go below 0. A payment above what is owed counts as older card spending unless the user says it is a credit (D15). Card debt from before tracking: ask once (D17, MR-28). |
| **Plan**: Save a little | Invite row (no amount). It opens the saving screen, which says "That leaves about X a day" or "That is more than this month has left (X)". | PlanScreen.tsx:336-345; SavingsGoalScreen.tsx:53-87 and 188-199 | Per-day preview: **yes** (monthFigures.today.perDay). The "has left" figure: **own formula** (income − expenses, no behind, not rounded). | Mostly | MR-63 (plain bug fix): the "has left" figure ignores an earlier overspend (behind) and is not rounded (code reading); README §4.1 L includes Behind. SB9 (MR-54): saving rounded to 2 decimals; README §2.1 wants the currency's minor unit. |
| **Calendar / history days** | Each day: allowance, leftover (+/−), rolled over | monthDays.ts:70-139 → readingOn (monthSummary.ts:1182-1293) → spendableToday. Screen: CalendarScreen.tsx:45-56, 150-203 | **Yes.** It works each day out with the same function at the end of that day. L is copied at monthDays.ts:83-88. Dec 10: 394.48 / 389.73, same as Today. | **No** on short days. On a day short before payday, the cell shows allowance − spent (−234.55) where Today says "−210.00 Short until Dec 25". | MR-60 (tested, plain bug fix): README §4.2 says the calendar cell shows "short X until \<P\>", like Today. BUG-HIST-LATE (MR-42): past days must stay frozen. Cells use formatMoneyShort (42.50 shows as $43). It inherits core-B5 (MR-09), BUG-CLAMP (MR-09) and BUG-LATE (MR-03). |
| **Draggable spending graph** (DayPath, daysAhead, withTriedSpend) | Bubble per day (what is left if nothing more is spent). Today's row = today.left − the tried amount. | TodayScreen.tsx:102-136; daysAhead monthSummary.ts:1339-1398; withTriedSpend :1301-1337 | **Yes** (spendableToday). On ordinary days a tried spend matches entering it (tested Dec 10 and Dec 20). | The forecast assumes scheduled pay arrives on its day. The widget and check-ins use only money known now. This is by design and README §5.5 now says so (surf-B7 was refuted). | BUG-GRAPH-SHORT (MR-21), BUG-GRAPH-AHEAD (MR-21), surf-B16 (MR-21): plain bug fix, README §5.5. Short days show −spend or 0 instead of the shortfall; a month that goes over shows days as $0. BUG-CLAMP (MR-09): first bubble after payday too high. |
| **Home-screen widget** (useTodayWidget) | "Left to spend today" X; "Short until \<date\>"; "Over by" / "Into your savings by"; detail "X · Until \<date\>" (A) or "X · This month" (max(L, 0)); lock-screen ring in whole units | useTodayWidget.ts:70-166; month inputs from TodayScreen.tsx:185-202 | **Yes** (spendableToday for each day). L is copied at TodayScreen.tsx:188-196. Dec 10: 389.73 / 1,672.70. | **No** for the detail: "This month" = L, while Spent's "Left this month" is cash. | surf-B5 (MR-19): D5. surf-B4 (MR-03), INC-1 (MR-03): late pay, D1. The ring rounds 0.50 up to 1. The widget only refreshes when the app opens (on a partner's phone too). |
| **Budget reminders & check-ins** | "You have X left this month" (L); "You have X to last until \<date\>" (A, never below 0); "Today you can spend X"; "You're X over this month" / "used X of this month's saving". Check-ins: "You can spend up to X", "Nothing left to spend today". | budgetStatus.ts:29-62, 69-127; budgetReminders.ts:381-438; checkIn.ts:100-131, 138-233 | **Yes** (monthFigures via budgetStatusOf) | **No.** "left this month" = L (Spent uses it for cash). "to last until" shows $0.00 when actually short. | surf-B8 (MR-05), COR-4 (MR-05), plain bug fix: a shortfall before payday is hidden; README §4.2 says never "$0". COR-3 (MR-10), plain bug fix: a month that is over hides the bigger cash gap before payday. surf-B5 (MR-19): D5. The check-in "nothing today" test uses a fixed 0.01; README §2.1 wants one minor unit (same flaw as BUG-AFFORD-CENTS (MR-40) and INC-13 (MR-53)). |
| **Payday notification** | "<Pay> (X) is due today and now counts in your budget" (pay that counts by itself) or "… should arrive today. Once it's in, mark it as received" (pay that waits for a tick). With the daily check-in on and the day not tight: "With it, you can spend up to Y today". | checkIn.ts:69-98 (payOn), 194-218; amount Y = budgetStatusOf(…, that morning).todayAmount = max(today.left, 0) | **Yes** (spendableToday at that morning, 09:00 in the test). Sample: 851.15 for Dec 16, written on Dec 10; the same as monthFigures at that morning. Pay that waits for a tick is not counted in Y and Y is not shown, which matches D1. | Yes. "With it" is said only for pay that counts by itself. | Mornings after the first are worked out ahead from today's entries, like the other check-ins. The plain check-in says so ("estimate"); the payday line with "With it" does not, so the amount can turn out lower if spending is entered in between (Dec 16 at 15:00, with the real spending: 569.00). Code reading, no id. On a tight day it falls back to the check-in body, so it inherits MR-05. |
| **Bill reminders** | "<name> is due tomorrow / in N days / today · Amount: X" | billReminders.ts:38-136 (occurrencesForMonth; one-off expenses dated later) | Per-bill amount comes from the same source as Plan's rows. No totals. | Yes | Overdue bills, autopay bills and the card bill get no reminder (code reading, no id; relevant to D8). INC-2 (MR-07), INC-3 (MR-08), INC-8 (X-01), INC-9 (MR-31), D10: payment matching decides whether a bill counts as paid, so a reminder can vanish. |
| **Update balance** (CatchUp placeholder & preview) | Placeholder = B. Preview: "Until \<date\>" A, "Short until \<date\>", the month's L, or "Over by" / "Into savings". Undo line: max(calculated, 0). | planCorrection correction.ts:99-300 (appBalance :146-147, until :218, result :274-277); CatchUpScreen.tsx:74-112, 203-204, 351-366, 391 | **Yes.** It uses summarizeMonth, cashInHand, balanceByEntries and spendableToday. L is copied at correction.ts:83-88. Dec 10: B 2,118.90, preview 1,672.70 = A. | **No** for the date. "Until \<date\>" names a late paycheck's own past date (Dec 15). Today, the widget and reminders name Dec 18. | MR-66 (tested, plain bug fix): every "until \<date\>" is P, from one function (README §4.2). Under D1 and D2 that is Jan 1 in that test, since the Dec 15 pay is late and December has no later payday. COR-1 (MR-01), COR-2 (MR-01), COR-5 (MR-06): items due today are not asked about, D6. COR-3 (MR-10). COR-6 (MR-25), COR-7 (MR-13): D7. COR-9 (MR-24), core-B6 (MR-24): D8. COR-10 (MR-29), CB6 (MR-29). COR-16 (MR-45). CB5 (MR-28): D17. SB5 (MR-34), core-B11 (MR-34): D18. core-B7 (MR-14): D14. |
| **Savings screen** | Total "Savings"; lines: moved in / taken out, each past month left over / overspent, "This month's saving so far" | SavingsScreen.tsx:49-59 → savingsJar savings.ts:81-119 | This month: **yes** (monthFigures). Past months: its **own loop** repeating carryInto's rules (gives the same Nov figure, 1,383.00). | **No.** Total = carry + moves + all of this month's saving = 1,843.00. How Today's "Savings" line is moves only. README S = 1,543.00, and the README total (D9) is S + SaveNow = 1,693.00 on Dec 10. | SB1 (MR-02), core-B8 (MR-02): saving not yet funded is shown and can be taken out, D9. SB4 (MR-26), core-B9 (MR-26), SB7 (MR-26), plain bug fix: an overspend counted twice; README §3 shows Behind only inside L. SB2 (MR-12), core-B1 (MR-12): D3, with a "Lent until \<payday\>" line. SB11 (MR-39). SB5 (MR-34), core-B11 (MR-34): Reset savings, D18. |
| **Card screen** | "Owed on credit card: X" / "Credit on card: X" | CardScreen.tsx:55-57, 291-294 → cardOwed | **Yes** (the same as Plan, How Today and Update balance) | Yes | CB1 (MR-15), CB2 (MR-27), CB3 (MR-32), CB4 (MR-33), CB5 (MR-28), CB6 (MR-29), COR-10 (MR-29). Overpayment rule: D15. Pre-tracking balance: D17. A card credit is not cash. |
| **Year screen** | Each month: In (earned), Out (spent), left. The year: "Left over" / "Over by". | YearScreen.tsx:49-86, 175-195 | **No.** Its own formula: income − expenses − saving (this month and later), with no behind and no rounding. It counts pay that never came and months that were not tracked. | **No.** Same words as Today's panel, different number. | surf-B2 (MR-16), surf-B3 (MR-17), surf-B14 (MR-46): D12. MR-62 (D12): this month's bar leaves out "behind" (code reading), and In/Out leave out savings moves while Left includes them. INC-4 (MR-14), core-B7 (MR-14): D14. |
| **Export (CSV/XLSX)** | Each month: Income, Expenses, Balance corrections, Net; by category and source | exportData.ts:94-144 (entries), 153-236, 396-412 (sums in minor units) | **No.** Its own formulas. Net per month = balanceByEntries (Dec 504.70, Nov 1,383.00 = carry). | Net is Spent's "Left this month" under another name. | surf-B2 (MR-16), surf-B6 (MR-35), SB8 (MR-35): D12, savings moves as income and spending. surf-B9 (MR-37), surf-B15 (MR-55): rounding, decimals. INC-4 (MR-14), core-B7 (MR-14): D14, exports a month that carry skips. |
| **Shared budget partner view** | Everything above, on the partner's phone | The same code. Data from users/<owner> (userData.ts:197-235, liveBudget.ts:49-66). Currency from the partner's own phone (CurrencyContext.tsx:37-92). | **Yes**, same functions, but the inputs can differ | The words are the same, but currency and rounding can differ | surf-B1 (MR-18): both partners tick the same item, counted twice, D11. surf-B10 (MR-36): currency set per phone, D11. surf-B17 (MR-52): live sync misses another month. COR-8 (MR-38): two corrections add up. surf-B12 (MR-49). Partners in different time zones see entries on different days (MR-59, D11). Widget and notifications are only rebuilt when the app opens on that phone. |
| *(extra)* Quick add toast | "Saved · X left today" / "over by X" | QuickAddScreen.tsx:745-779 | spendableToday, with L copied at :754-760 | On a day short before payday it says "over by (today.left − amount)" while Today says "short" | MR-60 (code reading, plain bug fix). README §4.2: a short day shows "short X until \<P\>" on the toast too, not "over by". |

**Summary.**
- The daily number has one function, `spendableToday`, and all of these call it: Today, Afford, widget, reminders, check-ins, the payday notification, calendar, graph, Update balance, the first-number slide, the Savings screen (this month) and the saving preview.
- The L formula, however, is **copied in five places** that agree today: useBudgetMonth.ts:108-112 (also used by the first-number slide), TodayScreen.tsx:188-196, monthDays.ts:83-88, correction.ts:83-88 and QuickAddScreen.tsx:754-760.
- **Two other places use a different L:** YearScreen.tsx:77 (MR-62) and SavingsGoalScreen.tsx:60 (MR-63).
- **Name clashes:**
  - "Left this month" means cash (Spent) and also L (How Today, the first-number slide, reminders).
  - "Left to spend" means A or L (How Today, the first-number slide).
  - "Savings" means three things.
  - "Still to pay" is not the same as "Bills still to pay" (MR-61).
  - "Left over" (Year) is not the same as carry (MR-62).
- **Two "until" dates:** Update balance's differs from everyone else's (MR-66).
- **Status:** ⚠️ The name clashes are D5 (one name per number) and D4 (How Today's total shows A when it is lower, MR-65). "Savings" is settled by D9 for the total and README §2.3 for the moves line ("Moved to savings"). The two different L formulas are D12 (Year, MR-62) and MR-63 (no decision needed: README §4.1 is the one L). The five copies agree today, so they are ✅ for numbers, but principle 7 asks for one function.

---

## Section 2: Can I afford it vs Left to spend (principle 8)

> **Read this first (2026-12-27).** This section was written before D5 and D23, so "Left to spend" here means the month plan L, and some terms (Bridge, the D2 horizon) are retired. Since D5, the Left to spend that Spent and How Today show is min(A, L), and `most = max(0, min(L, A))` equals it exactly whenever it is $0 or more (README §6, test J-4). Below zero, Spent says "short" or "over by" and most is 0. The gap described below, L − A, is between most and the month plan L.

### The rule (target, README §6)
`most = max(0, min(L, A))` exactly, in minor units. The answers, in the app's words:
- **"Yes, today"** if price ≤ today's left (and ≤ most). On screen this reads "Yes" with "You'd still have X left today".
- **"Yes, if you go easier"** if price ≤ most.
- **"Not right now"** otherwise, showing most (and how far over or short, when L < 0 or A < 0).
- At exactly most the answer is "Yes, if you go easier", even though it leaves 0 a day until payday or month end. README §6 allows that; there is no per-day floor.

Taking check H from check M gives, to the cent (README §6):

`L − A = Exp − (Due − DueBeforeP − Ahead) − (SaveM − SaveNow) − Bridge + max(−C, 0)`

In words: the plan L counts pay that has not arrived. That pay, minus the bills after payday not already reserved and minus the saving it will fund, is the gap. Earlier savings used as a bridge shrink the gap. A credit on the card widens it, because card credit is not cash for bank bills (README §4.2).

Where it comes from: S − max(Moved, 0) = max(carry, 0) + min(Moved, 0) = Bridge, and C − max(C, 0) = −max(−C, 0). The last term is 0 unless the card is in credit (C < 0, D15). In every example in this section C ≥ 0.

Check on the sample budget, Dec 5: 2,100.00 − (300.00 − 65.00 − 0.00) − (300.00 − 150.00) − 1,383.00 + 0.00 = 2,100.00 − 235.00 − 150.00 − 1,383.00 = 332.00, and L − A = 2,196.90 − 1,864.90 = 332.00.

**When most must equal L.**
- **No pay still to come** (Exp = 0). Under D2, P is next month's first payday, so DueBeforeP is all of Due plus next month's bills dated before P. Call that extra part NextBefore. Bills dated on P itself belong to P's pay period, not to DueBeforeP. Then L − A = NextBefore + Ahead + max(−C, 0) − Bridge − (SaveM − SaveNow), and most = L exactly (when L ≥ 0) when NextBefore + Ahead + max(−C, 0) ≤ Bridge, as README §6 says.
  - With no repeating pay still expected, the saving shares add up to SaveM. SaveNow can still be lower when a cap bites (L < 0, or too little cash). That only makes L − A smaller, so the condition still gives L ≤ A.
  - The sample budget on Dec 16–31: NextBefore 0.00, Ahead 0.00, no card credit, SaveNow = SaveM, Bridge 1,383.00, so L − A = −1,383.00 and most = L.
  - Ahead matters on its own: CLAMP R1 below has no pay to come and no bill before P, yet A = −40.00 against L = 10.00, because January's pay is 50.00 short of January's bill.
- **Pay still to come, but the bridge covers the gap** (Exp − unreserved later bills − later saving + card credit ≤ Bridge). Then too min(L, A) = L.

**When most may legitimately be below L (A < L).** Only when the money in hand must first cover something the plan expects later money to cover:
- a paycheck is still to come (or late or due today and unticked, under D1), and the bills before it and the saving already funded come first;
- next month's bills dated before P (D2);
- a later stretch up to H where pay can't keep up with bills: Ahead, the deepest dip of the running total of pay − bills over the pay periods from P to the day before H (README §4.2, bills before saving);
- a credit on the card (D15).

It may never be lower because of rounding, a hidden per-day floor or the currency. It may never be higher than min(L, A).

**Worked example** (tested). Pay $1,000 arrived Dec 1, the next $1,000 is due Dec 20 (pay on the 1st and the 20th), rent of $600 is due Dec 10. There is no saving, no earlier savings, no card and nothing spent yet. The budget was used in November, so the count starts on Dec 1.
- **Dec 5:**
  - L = 1,000.00 + 1,000.00 − 600.00 = **1,400.00**.
  - P = Dec 20. H = the later of Jan 1 (next month's first payday) and Jan 1 (the first payday after P) = Jan 1. DueBeforeP = rent 600.00. Ahead: the one period, Dec 20–31, adds pay 1,000.00 − bills 0.00, so the running total never goes below 0 and Ahead = 0.00.
  - A = B − DueBeforeP − Ahead − SaveNow − max(C, 0) − max(Moved, 0) = 1,000.00 − 600.00 − 0.00 − 0.00 − 0.00 − 0.00 = **400.00**, because rent comes before the next pay.
  - Check M: 1,000.00 + 1,000.00 = 2,000.00 = 1,400.00 + 600.00 + 0.00 + 0.00 + 0.00. Check H: 1,000.00 = 400.00 + 600.00 + 0.00 + 0.00 + 0.00 + 0.00.
  - L − A = 1,000.00 = 1,000.00 − (600.00 − 600.00 − 0.00) − 0.00 − 0.00 + 0.00.
  - Target most = **400.00**.
  - Today's left: hand basis, run Dec 1–19 (19 days); the month share (1,400.00 over 31 days) is higher. Under README §5.3 the run's exact share is s = 400.00 ÷ 19. Nothing has been spent, so today's amount = round(400.00 − s × 14 days after today) = round(400.00 × 5 ÷ 19) = round(105.263…) = **105.26**. The app gives **105.26**.
  - The app says most = **399.85**. A price of $400.00 gets "Not right now". A price of $399.85 gets "Yes, if you go easier, $0.01 a day from tomorrow".
  - Status: ⚠️ most 0.15 low (14 days Dec 6–19 at 0.01, plus 1 cent of float). Plain bug fix MR-40. ✅ Today's left.
- **Dec 21** (pay 2 received, rent paid):
  - L = 1,400.00. P = Jan 1 (D2), H = the later of Jan 1 and Jan 20 = Jan 20. DueBeforeP = 0.00 (no bill before Jan 1). Ahead: the one period, Jan 1–19, adds pay 1,000.00 − rent 600.00 = 400.00, so 0.00. A = 1,400.00 − 0.00 = 1,400.00.
  - Check M: 1,400.00 + 0.00 = 1,400.00 = 1,400.00 + 0.00 + 0.00 + 0.00 + 0.00. Check H: 1,400.00 = 1,400.00 + 0.00 + 0.00 + 0.00 + 0.00 + 0.00.
  - There is no pay to come, no bill before P, Ahead = 0 and no card credit, so most must equal L = **1,400.00**. The app says **1,399.89**.
  - Status: ⚠️ 0.11 low (10 days Dec 22–31, plus 1 cent of float). Plain bug fix MR-40.

### The current algorithm (afford.ts)
1. `amount = toCents(price)`. If it is 0 or less, the result is null (:55-56).
2. `before = monthFigures(now)`. If `before.today` is null (L < 0, or L + spent today ≤ 0), the result is **null**, so no answer is shown (:57-58, BUG-AFFORD-NULL (MR-23)).
3. `verdict(cost)` (:60-96):
   - a. **today**: `toCents(today.left − cost) ≥ 0`.
   - b. If tomorrow falls in next month: **no**. On the last day of the month nothing can be spread.
   - c. The purchase is added as an expense dated today at 12:00, created now. `nowAfter = monthFigures(withIt, now).today`. If that is null or `waiting.short > 0`: **no**. Adding the purchase does not change this morning's money in hand, so `short > 0` exactly when cost > A.
   - d. `after = monthFigures(withIt, tomorrow 09:00).today`, and `plain` is the same without the purchase. **spread** if both exist, `after.perDay >= 0.01` and `after.waiting.short` is not above 0 (:83-88). Otherwise **no**.
4. If the price itself fits, that answer is returned.
5. Otherwise a **binary search in minor units** (:104-112) finds the most:
   - It starts with low = 0 and high = round(price × 10^digits).
   - It halves the range, testing the middle price each time, until the two ends are one unit apart.
   - It returns `{no, most: low/unit}`.
   - It assumes that a higher price never fits better. "Today" answers count as fitting, so **the reported most is never below today's left**. It tests about log₂(price in units) prices, each with up to 3 monthFigures calls.

**What this gives in practice:** most ≈ max(today.left, min(L − 0.01·Dm, A − 0.01·Dp)), less 0 or 1 cent of floating-point error.
- Dm = days from tomorrow to the end of the month.
- Dp = days from tomorrow to the day before payday.

The 0.01 is in major units whatever the currency: it is 10 fils a day in KWD, and about 1 yen in total in JPY.

### How far it is from the target
1. **Ordinary days: 1 cent too low per day left, plus 0 to 1 cent of float error.** Sample gaps were 0 to 15 cents (table below). At price = min(L, A) the answer is "Not right now". The README §6 answer is "Yes, if you go easier", leaving 0 a day until payday or month end; README §6 allows that, so there is no floor to document. Status: ⚠️ plain bug fix MR-40.
2. **Too high (money that does not exist):**
   - core-B5 (MR-09): most 28.71 vs target 10.00. Status: ⚠️ plain bug fix MR-09.
   - BUG-CLAMP (MR-09) R1: 60.00 vs target **0.00**. Under D2 the protection reaches January, and January's pay is 50.00 short of its bill, so A = −40.00 (worked out below). Status: ⚠️ MR-09 plus D2.
   - BUG-CLAMP (MR-09) R2: 100.00 vs 0.00 while $400 short before payday. Status: ⚠️ plain bug fix MR-09.
   - Late pay: with pay due Dec 15 not ticked and a $300 bill on Dec 22, read on Dec 17, Afford says "Yes" to $800 (all cash in hand). Under D1 and D2 the target is 500.00 (worked out below). Status: ⚠️ D1 (MR-03).
   - A take-out counted twice in hand: core-B1 (MR-12), SB2 (MR-12). Status: ⚠️ D3 (MR-12).
3. **No answer at all** when L ≤ 0: BUG-AFFORD-NULL (MR-23). The target is "Not right now", most 0, plus the over/short amount. Status: ⚠️ plain bug fix MR-23.

### Sample budget (src/dev/sampleData.ts, goal $300, carry from Nov = 1,383.00)
Each row rebuilds the sample as of that day at 15:00, because the sample is placed relative to "now". Amounts are checked to the cent. The parts of each row, and checks M and H for it, are in Section 1.

| Day | Pay still to come? | L | A | Today's left | Current most | Target most | Gap |
|---|---|---|---|---|---|---|---|
| Dec 5 | yes, 2,100 on Dec 16 | 2,196.90 | 1,864.90 | 197.42 | 1,864.79 | 1,864.90 | 0.11 (10 days + float) |
| Dec 10 | yes | 2,004.70 | 1,672.70 | 389.73 | 1,672.64 | 1,672.70 | 0.06 (5 days + float) |
| Dec 16 | no (pay ticked today) | 1,722.55 | 3,105.55* | 569.00 | 1,722.40 | 1,722.55 | 0.15 (15 days) |
| Dec 20 | no | 1,598.60 | 2,981.60* | 752.67 | 1,598.48 | 1,598.60 | 0.12 (11 days + float) |
| Dec 28 | no | 1,306.95 | 2,689.95* | 1,076.24 | 1,306.91 | 1,306.95 | 0.04 (3 days + float) |
| Dec 31 | no | 1,158.25 | 2,541.25* | 1,158.25 | 1,158.25 | 1,158.25 | 0.00 (last day: "Yes, today") |

\* The code has no A when no pay is still to come. These are README §4.2 values under D2: P = Jan 1, H = Jan 16, DueBeforeP = December's unpaid bills (rent on Jan 1 is in the Jan 1 pay period), Ahead = 0.00, SaveNow = 300.00, max(C, 0) as in Section 1, max(Moved, 0) = 160.00 and Bridge = 1,383.00. They come to A = L + 1,383.00. Dec 16: 3,942.95 − 235.00 − 0.00 − 300.00 − 142.40 − 160.00 = 3,105.55.

**Status:** ⚠️ Dec 5 to Dec 28: plain bug fix MR-40 (the gap is 0.01 a day in major units plus float). ✅ Dec 31. Showing A from Dec 16 ("until Jan 1") needs D2; it does not change most here, because L is lower.

**Checks on these numbers:**
- Dec 5 by hand: L − A = 2,196.90 − 1,864.90 = 332.00, which equals 2,100.00 − 235.00 − 150.00 − 1,383.00 + 0.00 (Exp − later bills − later saving − bridge + card credit). Dec 10: 2,004.70 − 1,672.70 = 332.00, the same parts.
- Dec 16 by hand: L − A = 1,722.55 − 3,105.55 = −1,383.00 = 0.00 − (235.00 − 235.00 − 0.00) − (300.00 − 300.00) − 1,383.00 + 0.00.
- On Dec 5 and Dec 10, A is below L, so A sets the limit. From the 16th, L does.
- If D3 went the other way (earlier savings fully protected), A would be 1,864.90 − 1,383.00 = 481.90 on Dec 5 and 1,672.70 − 1,383.00 = 289.70 on Dec 10. Dec 10's Today number (389.73) would then be above A and would have to come down.

### B5: can a "Yes, today" answer be above most?
- **Above the reported most: never.** The search counts "today" answers as fitting, so the reported most is always at least today's left.
- **Above the target min(L, A): yes, whenever today's left is.** Tested; the targets below are worked out by hand under the README (C = 0, no saving and no savings moves in all four, so SaveNow = 0 and max(Moved, 0) = 0):
  - **core-B5 (MR-09):** pay 1,000 monthly on the 20th, bill 1,020 monthly on the 22nd, refund 30 on Dec 1, read Dec 2. The carry is given (500.00, then 0.00) and taken as November's settled result.
    - L = 0.00 + 1,000.00 + 30.00 − 1,020.00 − 0.00 + 0.00 = 10.00. P = Dec 20, H = Jan 20. DueBeforeP = 0.00. Ahead: the one period, Dec 20–Jan 19, adds pay 1,000.00 − the Dec 22 bill 1,020.00 = −20.00, so Ahead = 20.00.
    - Carry 500: B = 530.00, Bridge = 500.00, A = 530.00 − 0.00 − 20.00 − 0.00 − 0.00 − 0.00 = 510.00. Check M: 530.00 + 1,000.00 = 1,530.00 = 10.00 + 1,020.00 + 0.00 + 500.00 + 0.00. Check H: 530.00 = 510.00 + 0.00 + 20.00 + 0.00 + 0.00 + 0.00.
    - Carry 0: B = 30.00, A = 30.00 − 20.00 = 10.00. Check M: 30.00 + 1,000.00 = 1,030.00 = 10.00 + 1,020.00. Check H: 30.00 = 10.00 + 20.00.
    - Target most = min(10.00, 510.00) = 10.00 (and 10.00 with carry 0). App: today's left 28.71, so "Yes" to $20 leaves the month −10. Status: ⚠️ plain bug fix MR-09.
  - **BUG-CLAMP (MR-09) R1:** pay 600 monthly on the 5th (counted as received on its day, as direct deposit), bill 650 monthly on the 20th, refund 60 on Dec 16, read Dec 17.
    - L = 600.00 + 60.00 − 650.00 = 10.00. B = 660.00. No pay is still to come, so P = Jan 5 (D2) and H = the later of Jan 5 and Feb 5 = Feb 5. DueBeforeP = 650.00 (Dec 20). Ahead: the one period, Jan 5–Feb 4, adds pay 600.00 − the Jan 20 bill 650.00 = −50.00, so Ahead = 50.00.
    - A = 660.00 − 650.00 − 50.00 = **−40.00**, so Short = 40.00. Money first runs out on Jan 20. Taking B, the bills and the Jan 5 pay in date order: 660.00 − 650.00 = 10.00, + 600.00 = 610.00, − 650.00 = −40.00. (Bills alone, without the pay, also first go below 0 on Jan 20: 10.00 − 650.00 = −640.00.)
    - Check M: 660.00 + 0.00 = 660.00 = 10.00 + 650.00 + 0.00 + 0.00 + 0.00. Check H: 660.00 = −40.00 + 650.00 + 50.00 + 0.00 + 0.00 + 0.00. L − A = 50.00 = 0.00 − (650.00 − 650.00 − 50.00) − 0.00 − 0.00 + 0.00.
    - Target most = max(0, min(10.00, −40.00)) = 0.00; Today shows −40.00 short. App: today's left 60.00, so "Yes" to $50. Status: ⚠️ plain bug fix MR-09 for the refund; the 0.00 target needs D2.
  - **BUG-CLAMP (MR-09) R2:** pay 2,000 on Dec 1 (ticked), 1,500 on Dec 20 (pay on the 1st and the 20th), rent 2,500 on Dec 10, refund 100 on Dec 5, read Dec 8.
    - L = 2,000.00 + 1,500.00 + 100.00 − 2,500.00 = 1,100.00. B = 2,100.00. P = Dec 20, H = Jan 1. DueBeforeP = 2,500.00. Ahead: the one period, Dec 20–31, adds pay 1,500.00 − bills 0.00, so 0.00.
    - A = 2,100.00 − 2,500.00 = −400.00 (short before payday). Check M: 2,100.00 + 1,500.00 = 3,600.00 = 1,100.00 + 2,500.00. Check H: 2,100.00 = −400.00 + 2,500.00 + 0.00.
    - Target most = 0.00. App: today's left 100.00, so "Yes" to $50. Status: ⚠️ plain bug fix MR-09.
  - **Late pay, INC-1 (MR-03):** pay 2,000 on the 1st and the 15th: Dec 1 ticked, Dec 15 not ticked (late). Rent 1,200 on the 1st (Dec 1 paid), a 300 bill on Dec 22, read Dec 17.
    - L = 2,000.00 + 2,000.00 − 1,200.00 − 300.00 = 2,500.00 (late pay stays in L until month end). B = 800.00. Exp = 2,000.00.
    - Under D1 the late pay never sets P, and December has no later payday, so P = Jan 1 (D2) and H = the later of Jan 1 and Jan 15 = Jan 15. DueBeforeP = 300.00 (Dec 22). Rent on Jan 1 falls on a payday, so it belongs to the Jan 1 period. Ahead: the one period, Jan 1–14, adds pay 2,000.00 − rent 1,200.00 = 800.00, so 0.00.
    - A = 800.00 − 300.00 = 500.00. Check M: 800.00 + 2,000.00 = 2,800.00 = 2,500.00 + 300.00. Check H: 800.00 = 500.00 + 300.00. L − A = 2,000.00 = 2,000.00 − (300.00 − 300.00 − 0.00) − 0.00 − 0.00 + 0.00.
    - Target most = 500.00. App: "Yes" to $800. Today, the widget and reminders name Dec 18 as "until" (MR-03) and Update balance names Dec 15 (MR-66); the target for all of them is Jan 1. Status: ⚠️ D1 (MR-03), plus the MR-66 plain bug fix.
- The root causes are in spendableToday:
  - The rollover amount has no upper cap (monthSummary.ts:662).
  - The run's money is floored at 0 (:1003, :1043).
  - Late pay is moved to "tomorrow" (:379).
- The fix belongs in spendableToday: enforce today's left ≤ min(L, A) (README §5.4). Once that holds, the "today" branch is safe automatically. Until then, the today branch should also check price ≤ min(L, A), as README §6 already states ("Today's left is never above most").
- On the sample budget itself, today's left never went above the target on any of the six days.
