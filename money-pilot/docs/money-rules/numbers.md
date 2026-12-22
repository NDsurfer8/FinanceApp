# Number dictionary

> **Round 3 Part B (2026-12-21): P-5.** With no repeating pay, A is the lowest cash(t) over the planning period (today ⊕ 1 month, or the optional expected income day if later), not over 13 months; P is the period's end; the bills of the two months after it are the projected gap G (Plan only, never in A). Today's amount keeps sharing money no bill needs over the month, with each bill of the period after the month a deadline of the even spread. See README §8.5 P-5.

[← Money rules](README.md)

> **Round 3 Part A (2026-12-21).** Rule changes that move numbers (README §8.5 round 3 block): **Due** also holds the unpaid rest of a part-paid bill on a version-1 balance's day (P-12), and **R** holds that rest while the bank has it (L unchanged, B the typed balance); the **month** a tick counts in follows P-2 (actual day, else due day when a balance holds it, else when confirmed or typed); **C** within a day follows P-1. See [fixlog-round3A.md](fixlog-round3A.md).

> **Final status (report stage, 2026-12-21; final code = freeze `008f20c6da16963ecb1fecf26e2166caca88beb44e98dec547e2a0ffaa501780`, recorded by git commit `e6de588`).** This page was written against the code of 2026-12-16. Read its "Today in code" / ⚠️ markers as the state **before** the fixes. Since then:
> - **Every bug a ⚠️ names is fixed**, with an active regression test that passes in strict mode: MR-01 to MR-72, MR-64 included (both halves), and MR-28 ([bugs.md](bugs.md) §0, [reconciliation.md](reconciliation.md)).
> - **The user's decisions of 2026-12-17 replace three readings on this page:**
>   - D15's "older card balance by default" is replaced by **D21**: a payment above what is owed is a card credit unless the user confirms older debt.
>   - The **bridge (LB)** of D3/MR-11 is **retired by D20**: LB = 0, and legacy savings are never cash.
>   - D6's same-day question is replaced by **D19**: one Yes/No per item, stored on the balance.
>   - Where an older paragraph here disagrees with README §8.4, §8.4 wins.
> - D19–D24 are built. Their status, tests and open points are in README §8.6. The final validation is in [validation-report.md](validation-report.md), [runs-r2.md](runs-r2.md) and [release-readiness.md](release-readiness.md).
> - For every number here, the app's figure was compared field by field with reference model 1 over 110,000 + 100,000 budgets (P2), and with the customer audit's own ledger (C1–C9). B and C never differ from real money: customers C3:B and C3:C 0 / 803,957. Every remaining difference is an open README item awaiting the user ([runs-r2.md](runs-r2.md) §5).

> Experiment files named below (`*.test.mts`) were throwaway scripts run against the real code while writing this guide. They are not in the repo; step 3 turns these examples into permanent tests.

**How to read this section.** Every amount is a whole number of the currency's smallest unit (cents for USD/EUR, whole yen for JPY, fils for KWD). The examples are written in dollars to keep them readable, but every sum was done in whole cents. The symbols (B, Rcv, Exp, Due, C, Goal, SaveM, SaveNow, carry, Behind, Moved, S, Bridge, L, A, Short, P, H, DueBeforeP, Ahead) are defined in README section 3 and README §4.2. Each entry uses the README's name on screen, one name per number (D5).

Each entry has: what it means, the exact formula under the README rules, the source of truth in the code, what moves it up and down, what must never affect it, its period, edge cases, what happens when money is short, where it is shown, and **Today in code**. In that last field, ✅ means the code already matches the README and ⚠️ means it differs; **Fix** names the decision (D1–D18, README §8.2) or the plain bug fix (MR number, [bugs.md](bugs.md)) that closes the gap.

Bugs are written as **audit-id (MR-nn)**: the audit's id (INC-, COR-, BUG-, SB, CB, core-B, surf-B), then its number in [bugs.md](bugs.md). Two audit areas both numbered their bugs B1, B2 and so on, so **core-Bn** means core-month Bn and **surf-Bn** means surfaces-money Bn. Refuted or uncertain items carry their X number. MR-56 to MR-66 were found during reconciliation and have no audit id. [bugs.md](bugs.md#audit-id-index) maps every audit id to its MR number.

**One example used throughout.** I worked every figure by hand under the README rules, then ran the same entries through the app's own functions: `example.test.mts` (rerun 2026-12-16, same results).

Setup:
- **November:** $3,000 in, $2,500 out, so carry = 500.
- **December, today Dec 16 at 3pm:**
  - Pay A $1,500 on the 5th (ticked Dec 5). Pay B $1,500 on the 20th. Both repeat monthly.
  - Rent $1,000 on the 1st (ticked Dec 1). Phone $60 on the 18th. Internet $50 on autopay, the 25th. All repeat monthly.
  - Debit spending $300 (Dec 8). Moved $100 into savings (Dec 9).
  - Card purchase $120 (Dec 10). Card payment $20 (Dec 12).
  - Monthly saving goal $300.

| Number | How (by hand) | By hand (target rules) | App today (ran) | Status |
|---|---|---|---|---|
| B (In your bank) | 3,000 − 2,500 + 1,500 − 1,000 − 300 − 20 | 680 | 680 | ✅ |
| Rcv (Received) | Pay A | 1,500 | 1,500 | ✅ |
| Exp (Still to come) | Pay B | 1,500 | 1,500 | ✅ |
| Due (Still to pay) | Phone 60 + Internet 50 | 110 | 110 | ✅ |
| C (Card owed) | 120 − 20 | 100 | 100 | ✅ |
| SaveM (Saving this month) | min(300, 1,500 + 1,500) | 300 | 300 | ✅ |
| SaveNow (Saved so far) | min(Pay A's share 300 × 1,500 ÷ (1,500 + 1,500) = 150, 300 + min(1,070, 0) = 300, max(0, 680 − 60 − 0 − 100 − 100) = 420) | 150 | 150 | ✅ |
| carry | 3,000 − 2,500 | 500 | 500 | ✅ |
| Moved (Moved to savings) | 100 moved in − 0 taken out | 100 | 100 | ✅ |
| S (Savings) | max(500, 0) + 100 | 600 | 600 | ✅ |
| Bridge | max(500, 0) + min(100, 0) | 500 | 500 (not shown) | ⚠️ not disclosed: D3 (MR-11) |
| Reserved savings | SaveNow + max(Moved, 0) = 150 + 100 | 250 | 150 + 100 (no single figure) | ✅ |
| L (Left to spend this month) | 1,500 + 1,500 − (300 + 1,000 + 110 + 120 + 100) − 300 + 0 | 1,070 | 1,070 | ✅ |
| P (next payday) | first repeating pay after today, not late | Dec 20 | Dec 20 | ✅ |
| H (horizon) | later of Jan 5 (January's first payday) and Jan 5 (first payday after Dec 20) | Jan 5 | month end (by reading the code) | ⚠️ D2 (MR-04); Ahead is the same here |
| DueBeforeP | Phone 60 (Dec 18); no bill on Dec 20 | 60 | 60 | ✅ |
| Ahead | running total from 0: Dec 20–Jan 4, + Pay B 1,500 − Internet 50 − January rent 1,000 = +450; never below 0 | 0 | 0 | ✅ |
| A (Left to spend until payday) | 680 − 60 − 0 − 150 − max(100, 0) − max(100, 0) | 270 | 270 | ✅ |
| Short | A ≥ 0 | 0 | 0 | ✅ |
| Safe to spend today | 30 a day since Dec 11; Dec 11–15 unspent = 150 rollover, + 30 | 180, then 30 + 30 + 30 (Dec 17–19); 180 + 90 = 270 = A | same | ✅ (under D13 the horizon share is 36, above 30, so it changes nothing) |
| "Can I afford it?" most | max(0, min(1,070, 270)) | 270 | 269.96 | ⚠️ MR-40 |
| Spent tab: Spent / Received / "Left this month" | 300 + 120 + 1,000; 1,500; 1,500 − 300 − 120 − 100 − 1,000 | 1,420 / 1,500 / −20 | 1,420 / 1,500 / −20 | ✅ values; ⚠️ label: D5 (MR-19) |
| Savings screen total | S + SaveNow = 600 + 150 | 750 | 900 (= 500 + 100 + 300) | ⚠️ D9: SB1 (MR-02) |
| Year, December: In / Out / Left | Received; Spent; this month's bar is L (README §4.1), labelled "so far" (D12) | 1,500 / 1,420 / 1,070 | 3,000 / 1,530 / 1,070 | ⚠️ In and Out: D12 (MR-17, MR-62) |
| Export, December: income / expenses / net | 1,500; 300 + 120 + 1,000; 1,500 − 1,420 + 0 | 1,500 / 1,420 / 80 | 1,500 / 1,520 / −20 | ⚠️ D12: SB8 (MR-35) |
| Carry into January, if December goes to plan | 500 + (3,000 − 1,630) | 1,870 | 1,870 | ✅ |

The 1,630 in the last row is everything December spends, pays or moves if it goes to plan: debit 300 + rent 1,000 + phone 60 + internet 50 + card purchase 120 + moved into savings 100.

How Today's 180 was reached: the hand run is Dec 5–19 (15 days). On Dec 5, A was 790 (1,000 − 60 − 150), so the run's exact share was 790 ÷ 15 = 52.666… a day. The 300 spent on Dec 8, the 100 moved on Dec 9 and the 120 card purchase on Dec 10 each went past the running allowance, so what was left was shared again; from Dec 11 the run has 270 over 9 days, an exact share of 30. Nothing was spent Dec 11–15, so on Dec 16 the money left in the run is still 270, and today's amount = 270 − 30 × 3 days after today = 180 (README §5.3): 150 rolled over plus today's 30.

Checks (every term in whole cents; written here in dollars):
- **Check M:** B + Exp = 680 + 1,500 = **2,180**. L + Due + SaveM + S + C = 1,070 + 110 + 300 + 600 + 100 = **2,180**. ✅
- **Check H:** A + DueBeforeP + Ahead + SaveNow + max(C, 0) + max(Moved, 0) = 270 + 60 + 0 + 150 + 100 + 100 = **680** = B. ✅
- **Why Afford differs from L (README section 6):** L − A = 1,070 − 270 = **800**. Exp − (Due − DueBeforeP − Ahead) − (SaveM − SaveNow) − Bridge + max(−C, 0) = 1,500 − (110 − 60 − 0) − (300 − 150) − 500 + 0 = 1,500 − 50 − 150 − 500 + 0 = **800**. ✅

---

#### In your bank (B) / Update balance placeholder
- **Means:** What the bank account should show right now, going by the app's own records.
- **Formula:** `B = Σcorrections + Σreceived income + Σrefunds to the bank − Σcash/debit spending − Σbills paid − Σcard payments`, over all tracked time.
  - Computed as `balanceByEntries(M) + carry(pinned) + held in savings(pinned) + C`.
  - Moves into savings and card purchases cancel out to 0. Take-outs don't change it either.
  - Card purchases from before card tracking began (Dec 1, 2026) are treated as paid, so they are already inside B.
- **Source of truth:** `planCorrection().appBalance`, src/services/correction.ts:140-148. It adds four parts:
  - balanceByEntries, monthSummary.ts:276-297
  - carriedOf, :328-339
  - jarHeldNow, :192-196
  - cardOwed, creditCard.ts:153-293

  The data is saved entries plus repeating templates.
- **Goes up when:** pay is ticked, arrives early, or a direct deposit's day comes; income or a bank refund dated today or earlier is added; a higher balance is typed. **Goes down when:** something is spent; a bill is ticked or its autopay day comes; a card is paid; a lower balance is typed.
- **Must never be affected by:** expected, late or due-today-unticked pay; one-off income entered ahead and not yet ticked; unpaid bills; card purchases; moves into or out of savings; the saving goal.
- **Period:** a running total up to `now`.
- **Edge cases:** right after Update balance it equals the typed balance exactly. Autopay and direct deposit count as done on their own day. Under D7, an entry added later but dated on or before a typed balance was already inside it and is not counted again. Each entry belongs to the local calendar date it was made for (README §2.2). Example: 680.
- **When money is short:** it may be negative (overdrawn). It is shown with a minus sign or the Overdrawn switch and is never clamped.
- **Shown on:** the Update balance grey placeholder; How Today's "In the bank" line (only once a balance has been given).
- **Today in code:** ✅ the formula matches. ⚠️ It drifts from the real bank when:
  - pay or bills due today are assumed done, or not asked about (COR-1 (MR-01), COR-2 (MR-01), COR-5 (MR-06))
  - an earlier-dated entry is added after a balance (COR-6 (MR-25), core-B4 (MR-13)), or the pin is dropped at month end (COR-7 (MR-13))
  - a bill from an ended month was left unpaid (COR-9 (MR-24), core-B6 (MR-24))
  - a month had only automatic pay and bills (INC-4 (MR-14), core-B7 (MR-14))
  - a card payment is bigger than the known debt, or a higher card "set" is entered (COR-10 (MR-29), CB6 (MR-29))
  - card ordering, a card autopay bill added late, a card credit, or card debt from before Dec 2026 (CB1 (MR-15), CB3 (MR-32), CB4 (MR-33), CB5 (MR-28))
  - Reset savings is used (core-B11 (MR-34))
  - two partners tick the same item or save two balances at once (surf-B1 (MR-18), COR-8 (MR-38))
  - a move into savings is dated later today (COR-12 (MR-51))
  - the phone's time zone changes, so an entry moves day or month (MR-59)
  - **Fix:** D6 (MR-01, MR-06), D7 (MR-13, MR-25), D8 (MR-24), D11 (MR-18, MR-38, MR-59), D14 (MR-14), D15 (MR-29), D17 (MR-28), D18 (MR-34); plain fixes MR-15, MR-32, MR-33, MR-51.

#### Actual bank balance (the real bank) vs In your bank (B)
- **Means:** The figure the bank itself shows, compared with B, the app's own figure. The app never reads the bank; it only knows the real figure when the user types it on Update balance.
- **Formula:**
  - `Gap = actual − B`.
  - Gap = 0 whenever every real event has been entered (README section 3) and the savings are kept in the same account (README §2.1, "One account").
  - Typing the real balance saves one correction so that B = actual afterwards: the correction amount is `B − actual` (see The balance correction amount).
- **Source of truth:** the typed balance only (`planCorrection`, src/services/correction.ts:164-198). There is no bank link.
- **Goes up when / Goes down when:** the actual balance moves with every real event; B moves with every entered event. The gap grows when something real is not entered (a forgotten coffee), or when something entered has not really happened yet (an autopay bill that has not posted).
- **Must never be affected by:** the app must never guess the actual balance; nothing changes it except what really happens in the bank. Card purchases change neither figure; savings moves inside the one account change neither.
- **Period:** a moment in time.
- **Edge cases:**
  - Savings kept in a separate bank account: give the main account's balance (README §2.1).
  - Pay or bills due today: Update balance asks whether they have posted (D6), instead of assuming.
  - An entry added later but dated on or before the typed balance was already inside it (D7).
  - Example: a $30 coffee on Dec 16 was never entered, so the bank shows 650 against B = 680: Gap = −30. Typing 650 saves "Spending not tracked" 30. Then B = 650, L = 1,070 − 30 = 1,040, SaveNow stays 150 (cash cap 650 − 60 − 0 − 100 − 100 = 390), A = 650 − 60 − 0 − 150 − 100 − 100 = 240. The lower balance comes off rollover first (README §5.2 rule 4), so Today = 180 − 30 = 150, then 30 a day: 150 + 90 = 240 = A.
  - Check H: 240 + 60 + 0 + 150 + 100 + 100 = 650 = B. ✅ Check M: 650 + 1,500 = 2,150; 1,040 + 110 + 300 + 600 + 100 = 2,150. ✅
  - App (ran, `reconcile2/nd-actual-bank.test.mts`): correction expense 30, B 650, L 1,040, A 240, Today 150, most 239.97 (MR-40).
- **When money is short:** a real overdraft is typed as a negative balance (the Overdrawn switch); B follows it exactly.
- **Shown on:** typed on Update balance; the gap shows as the correction line ("Spending not tracked" or "Balance adjustment").
- **Today in code:** ✅ typing a balance sets B to it exactly. ⚠️ The gap reopens for the reasons listed under In your bank (B): due-today items (COR-1 (MR-01), COR-5 (MR-06)), earlier-dated entries (COR-6 (MR-25)), card debt from before tracking (CB5 (MR-28)), Reset savings (core-B11 (MR-34)).
  - **Fix:** D6 (MR-01, MR-06), D7 (MR-25), D17 (MR-28), D18 (MR-34).

#### Received (Rcv)
- **Means:** Income that has really arrived this month.
- **Formula:** `Rcv = Σ pay received + Σ one-off income received`, this month.
  - Pay is received when ticked, or for direct deposit on or after its day. Pay that arrives early (ticked before its date) counts from the day it arrives, in that month, and settles its occurrence.
  - One-off income typed on or after its date counts as confirmed at once. One-off income entered ahead of its date waits for a tick, also after its date (D1).
  - Refunds, take-outs from savings and corrections are left out.
- **Source of truth:** Spent tab "Received", src/screens/ExpensesScreen.tsx:83-96. This is the only copy that matches exactly. The received figure used for the saving share (monthSummary.ts:923-927) is the same. balanceByEntries' `received` (:281-283) also includes refunds and take-outs, which is right for the bank but not for "received".
- **Goes up when:** pay is ticked, a direct deposit's day comes, or one-off income arrives. **Goes down when:** something is unticked or deleted.
- **Must never be affected by:** expected, late or due-today-unticked pay; one-off income entered ahead and not ticked; refunds; take-outs; corrections.
- **Period:** month M, up to today.
- **Edge cases:** a ticked paycheck is dated noon today, and its due day is kept separately (`scheduledFor`). Example: 1,500.
- **When money is short:** not applicable; it is never negative.
- **Shown on:** Spent "Received"; How Today "Received" (until-payday view). It also sets SaveNow.
- **Today in code:** ✅ on Spent, and for one-off income typed on or after its date. ⚠️ Problems:
  - A paycheck typed by hand that is more than 25% off is not linked to the pay. It is added on top, and the full expected pay stays (INC-7 (MR-08)).
  - Two unnamed entries with the same amount are both counted (INC-9 (MR-31)).
  - A "salary" typed in the last week of a month is filed under next month (INC-12 (MR-30)).
  - A pay template created before the changeover counts earlier paydays without a tick (INC-10 (MR-50)).
  - Two partners ticking the same pay count it twice (surf-B1 (MR-18)).
  - Pay due today that is already in the bank is not asked about (COR-1 (MR-01)).
  - One-off income entered ahead of its date counts on its day without a tick (`isExpectedIncome` keeps one-off income expected only while it is dated after today, recurring.ts:72-77). Seen in E6: a promised gig left unpaid made the app's bank $400 too high.
  - **Fix:** D1 (one-off income entered ahead; no MR number of its own), D6 (MR-01), D10 (MR-08), D11 (MR-18); plain fixes MR-30, MR-31, MR-50.

#### Still to come (Exp)
- **Means:** Income planned for this month that has not arrived yet.
- **Formula:** `Exp = Σ pay occurrences in M not received (dated later, due today and not ticked, or late) + Σ one-off income in M entered ahead of its date and not yet ticked (also after its date)`. Refunds and take-outs are never in Exp; dated later, they count nowhere until their day (README §2.3).
- **Source of truth:** `isExpectedIncome`, src/services/recurring.ts:72-77. The Plan total is `pendingIncome`, src/hooks/useBudgetMonth.ts:147-182.
- **Goes up when:** pay or income entered ahead is added. **Goes down when:** pay is ticked (it moves to Received), an occurrence is skipped, or an amount is edited.
- **Must never be affected by:** nothing feeds it except planned income; it must never feed B, A, Today, SaveNow or Afford.
- **Period:** month M.
- **Edge cases:** late pay stays here, and in L, until it is ticked or skipped. At month end, pay that never came is dropped from the carry, from Year and from export (D12). Example: 1,500.
- **When money is short:** not applicable.
- **Shown on:** Plan "$X to come"; How Today "Still to come" (month view); Update balance "Pay still to come" (only when the month is over); payday notification.
- **Today in code:** ✅ for pay. ⚠️ Problems:
  - A later-dated **refund** or take-out is also counted as expected income, and can even become the "payday". I verified this: a $30 refund dated Dec 18 made `waiting.until` Dec 18 (`gift.test.mts`) (MR-56).
  - One-off income entered ahead leaves Exp on its day without a tick (see Received; D1).
  - The past-month panel and the Year screen count pay that never came (surf-B3 (MR-17)).
  - **Fix:** D1, D12 (MR-17); plain fix MR-56.

#### Late pay (and pay due today, not ticked)
- **Means:** A paycheck whose day has come and that hasn't been marked received.
- **Formula:** a pay occurrence with day ≤ today that is not received (not ticked, not direct deposit). Day < today is "late"; day = today is "due today". Under D1 both count as 0 in every "available" number (B, A, Today, Afford) and never set P. The amount stays in Exp and in L.
- **Source of truth:** `isLateIncome`, src/services/recurring.ts:87-88. Used in `cashInHand`, monthSummary.ts:379, 398-399, and in `overdueOf`, correction.ts:306-321.
- **Goes up when:** a pay day comes with no tick. **Goes down when:** it is ticked or skipped.
- **Must never be affected by:** nothing; but it must never feed B, A, Today or Afford.
- **Period:** month M. Pay that never came is left out of the carry (D12).
- **Edge cases:**
  - Direct-deposit pay is never late; it counts on its day.
  - When pay goes late, P moves to the next on-time payday, and the money in hand is shared again, evenly, over today to the new P − 1 (README §5.2 rule 7).
  - A pay ticked on its due day ends the previous run at the end of the day before; anything spent that morning belongs to the new run (README §5.2 rule 6).
  - Example, smaller setup (Pay A $1,500 ticked, $300 spent, Gym $40 autopaid on the 3rd, no goal; `autopay.test.mts`): on Dec 20 with Pay B unticked, B = 1,500 − 300 − 40 = 1,160. Target: P = Jan 5, H = Jan 20, DueBeforeP = Gym 40 (Jan 3), Ahead = 0 (Jan 5–19: Pay A 1,500, no bills), A = 1,160 − 40 = 1,120, Today = 1,120 ÷ 16 days (Dec 20–Jan 4) = **70.00**. Check H: 1,120 + 40 + 0 + 0 + 0 + 0 = 1,160. App: late = true, payday Dec 21, Today = **1,160**.
  - The same in the main example: on Dec 20 with Pay B unticked (phone still unpaid), P = Jan 5, H = Jan 20, DueBeforeP = Phone 60 + Internet 50 + January rent 1,000 = 1,110, Ahead = 0 (Jan 5–19: Pay A 1,500 − Phone 60 = +1,440). SaveNow = min(150, 300, max(0, 680 − 1,110 − 0 − 100 − 100)) = min(150, 300, 0) = 0: the saving can't be held, so all 300 is saving behind, not Short. A = 680 − 1,110 − 0 − 0 − 100 − 100 = **−630**: Today shows "−$630 short until Jan 5" until Pay B is ticked. Check H: −630 + 1,110 + 0 + 0 + 100 + 100 = 680. Check M: 680 + 1,500 = 2,180 = 1,070 + 110 + 300 + 600 + 100. App: late = true, payday Dec 21, Today = 270 (`nd-late.test.mts`).
- **When money is short:** while pay is late, bills up to the next on-time payday must come from cash in hand. Any cash gap shows as Short; a saving that can't be held shows as saving behind.
- **Shown on:** Today's payday line ("late"); Update balance overdue list ("received?"); payday notification.
- **Today in code:** ⚠️ Problems:
  - Late pay is treated as arriving **tomorrow, every day** (payday = max(due, tomorrow)). So only bills due before tomorrow are protected, and all cash in hand is offered as today's amount (INC-1 (MR-03), COR-11 (MR-03), BUG-LATE (MR-03), core-B2 (MR-03), surf-B4 (MR-03)).
  - Pay due **today** and unticked is called late too, with the same effect (verified above).
  - When the late money is typed as a one-off, Today jumps (core-B13 (MR-41)).
  - The calendar rewrites past late days once the pay is ticked (BUG-HIST-LATE (MR-42)).
  - Update balance names the late pay's own past date as "Until", not P (MR-66).
  - **Fix:** D1 (MR-03, MR-41); plain fixes MR-42 (re-checked after D1), MR-66.

#### Still to pay (Due)
- **Means:** Money that still has to leave the bank this month for bills and for anything entered with a later date.
- **Formula:** `Due = Σ bill occurrences in M not paid (not ticked, not autopaid by today; overdue included) + Σ spending entries in M dated after today`. Under D8, unpaid bills of ended months are added too.
- **Source of truth:** `billsStillDue`, src/services/monthSummary.ts:304-319.
- **Goes up when:** a bill or a later-dated entry is added. **Goes down when:** a bill is ticked or skipped, or its autopay day comes.
- **Must never be affected by:** card owed (that is its own row), spending already done, next month's bills.
- **Period:** month M (plus, under D8, unpaid bills of ended months).
- **Edge cases:** under D10 a payment is matched to its bill by name, whatever the amount; a short payment leaves the rest due (unless the bill is marked "amount varies"), and extra is spending. Example: 110.
- **When money is short:** it is an obligation and is never reduced. The gap shows in L, A or Short.
- **Shown on:** Plan "Still to pay"; How Today "Bills left"; Update balance "Bills to pay"; bill reminders (one per bill).
- **Today in code:** ✅ `billsStillDue` matches. ⚠️ Problems:
  - Plan's "Still to pay" uses its own sum (useBudgetMonth.ts:96-103). It counts repeating bills only, leaves out later-dated entries (MR-61), and leaves out the Credit card row listed under it (surf-B11 (MR-43)).
  - Unpaid bills of an ended month vanish (COR-9 (MR-24), core-B6 (MR-24)).
  - A partial payment more than 25% below the bill is counted on top of it (INC-3 (MR-08)). One within 25% settles the whole bill (INC-8 (X-01, uncertain)).
  - A late bill paid next month settles the wrong month (INC-2 (MR-07)). Next month's bill paid early is filed on its due date (INC-6 (MR-30)).
  - Unnamed same-amount entries count twice (INC-9 (MR-31)). Shared ticks count twice (surf-B1 (MR-18)).
  - A bill due today that the bank already paid is not asked about (COR-2 (MR-01)).
  - **Fix:** D6 (MR-01), D8 (MR-24), D10 (MR-08, X-01), D11 (MR-18); plain fixes MR-07, MR-30, MR-31, MR-43, MR-61.

#### Next payday (P) and horizon (H)
- **Means:** P is the day the next paycheck is due; the money in hand must last until then. H is how far ahead payday protection looks for bills that later pay can't cover.
- **Formula:**
  - `P` = the first day after today with a repeating pay that is neither late nor due today and still unticked (D1). Only repeating pay sets P; gifts, refunds and take-outs never do. If this month has no later payday, P is next month's first payday (D2). With no repeating pay at all, P is the 1st of next month.
  - `H` (revised by D23, README §4.2): H = E + 1 day, E = max(P ⊕ 1 month, d*), where d* is the latest day up to the cap (13 months after today) at which cash(t) is lowest. Every day from today to H − 1 is checked. *(Replaces "the later of next month's first payday and the first payday after P; with no repeating pay, H = P".)*
  - Every "until \<date\>" on every screen is P, taken from one function.
- **Source of truth:** `cashInHand` `payday` and `horizon`, src/services/monthSummary.ts:398 and :413-414 (`dayOf` :379). Today's "until" is `waiting.until`.
- **Goes up when (later):** pay goes late or is due today unticked (D1), or the month's last payday is received. **Goes down when (earlier):** a pay is added before the current P.
- **Must never be affected by:** one-off income, refunds, take-outs, bills, the balance.
- **Period:** today onward; it can reach into next month.
- **Edge cases:** example: P = Dec 20 (Pay B), H = Jan 5 (January's first payday and the first payday after Dec 20 are the same day). After Pay B, P = Jan 5 and H = Jan 20. With no repeating pay on Dec 16, P = H = Jan 1.
- **When money is short:** not applicable; it sets the period over which Short is measured.
- **Shown on:** Today "until \<date\>"; widget "until \<date\>"; How Today and Update balance "Bills before \<date\>"; reminders "to last until".
- **Today in code:** ⚠️ Problems:
  - Late or due-today pay sets P to tomorrow, every day (INC-1 (MR-03), core-B2 (MR-03)).
  - Any expected income sets P, including a later-dated gift, refund or take-out. Verified: a $200 gift dated Dec 18 made the payday Dec 18 (`gift.test.mts`) (MR-56).
  - There is no P after the month's last payday, and the horizon stops at month end (INC-5 (MR-04), BUG-XMONTH (MR-04), core-B3 (MR-04)). With nothing expected at all, the code has no P (`cashInHand` returns null).
  - Update balance names a late pay's own past date ("Until Dec 15") while Today says "until Dec 18" (MR-66).
  - **Fix:** D1 (MR-03), D2 (MR-04); plain fixes MR-56, MR-66.

#### Reserved for bills before payday (DueBeforeP)
- **Means:** Bills that must be paid from the money in hand, because they fall before the next pay arrives.
- **Formula:** `DueBeforeP = Σ unpaid bills and spending entered for a later day, dated before P` (this month's, overdue ones, and under D2 next month's before P).
  - Bills dated **on** a payday belong to that payday's pay period, so they are not here; Ahead reserves for them only if the running total can't cover them.
  - With no repeating pay (P is the 1st of next month, H = P), bills dated on P are included too.
- **Source of truth:** `cashInHand.dueFirst`, src/services/monthSummary.ts:404-409. The Update balance preview uses `billsStillDue(…, P)`, correction.ts:219-223.
- **Goes up when:** a bill dated before P is added, or P moves later. **Goes down when:** a bill is ticked, its autopay day comes, or payday arrives.
- **Must never be affected by:** bills dated on or after P (those belong to Ahead's pay periods, unless there is no repeating pay), bills already paid.
- **Period:** today to P − 1 (to P itself when there is no repeating pay).
- **Edge cases:** in the example it is 60 (the phone bill on Dec 18). Internet is Dec 25, after P. If the phone were due on Dec 20, it would belong to Pay B's period: DueBeforeP = 0, and the Dec 20–Jan 4 running total would be 1,500 − 60 − 50 − 1,000 = +390, so Ahead stays 0.
- **When money is short:** it is reserved in full, even if that pushes A below 0.
- **Shown on:** How Today "Bills before \<date\>"; Update balance "Bills before \<date\>".
- **Today in code:** ✅ bills on a real payday are left out (`tx.date < payday`, monthSummary.ts:408), as the README now says. ⚠️ Problems:
  - P is wrong while pay is late or due today (see Late pay), and the window stops at month end (INC-5 (MR-04), BUG-XMONTH (MR-04), core-B3 (MR-04)).
  - With no repeating pay, the code has no P, so bills on the 1st of next month are not held (D2, MR-04).
  - Small, wording only: `dueFirst` also includes bills autopaid earlier this month. The total is still right, but How Today (no balance given) lists them as still to pay. Verified: a $40 bill autopaid Dec 3 shows on Dec 16 as "Bills before payday −40" (`autopay.test.mts`). No MR number yet.
  - **Fix:** D1 (MR-03), D2 (MR-04).

#### Ahead reserve (bills a later paycheck can't cover)
- **Means:** Money kept now for later bills that the pay arriving before them won't be able to cover.
- **Formula:** the code's running total, extended to H (README §4.2):
  - Walk the pay periods from P to before H in date order. A period runs from one payday to the day before the next (the last one to H − 1). Bills dated on a payday belong to that payday's period.
  - Start at 0. For each period: running total += the repeating pay on its payday − the unpaid bills dated in it.
  - `Ahead = max(0, −(lowest value the running total reaches))`.
  - A later paycheck's spare money covers a still-later gap, so nothing is held twice. Bills already in DueBeforeP are not counted again.
  - **Bills come before saving.** No saving share is subtracted.
- **Source of truth:** `cashInHand` `lacking`/`ahead`, src/services/monthSummary.ts:427-445.
- **Goes up when:** a large bill follows a small paycheck. **Goes down when:** pay is added or raised, or a bill is paid or removed.
- **Must never be affected by:** bills before P (those are in DueBeforeP), the saving, the card, late pay, money in hand.
- **Period:** P to H − 1.
- **Edge cases:**
  - 0 when the running total never dips below 0. Example: Dec 20–Jan 4, 0 + Pay B 1,500 − Internet 50 − January rent 1,000 = +450, so 0.
  - A surplus covers a later gap: Dec 2, $800 in hand, Pay X $1,500 on Dec 5, Pay Y $500 on Dec 15, rent $1,000 on Dec 20 (H = Jan 5). Running total: Dec 5–14, +1,500 = 1,500; Dec 15–Jan 4, + 500 − 1,000 = 1,000. Never below 0, so Ahead = 0 and A = 800. App: Ahead 0, A = 800 (`reconcile/nd-ahead.test.mts`). ✅
  - A real dip: the same, but Pay Y $500 on Dec 5, rent $1,000 on Dec 10, Pay X $1,500 on Dec 15 (H = Jan 5). Running total: Dec 5–14, + 500 − 1,000 = −500; Dec 15–Jan 4, + 1,500 = 1,000. Lowest −500, so Ahead = 500 and A = 800 − 0 − 500 = 300. Check H: 300 + 0 + 500 + 0 + 0 + 0 = 800 = B. App: A = 300 (`reconcile2/nd-ahead-dip.test.mts`). ✅
- **When money is short:** it is reserved even if A goes below 0.
- **Shown on:** How Today "Bills later"; Update balance "Kept for later bills".
- **Today in code:** ✅ the running total itself, and bills on a payday belong to that payday's period. ⚠️ Problems:
  - It stops at month end, so rent on the 1st after pay on the 31st is not reserved (INC-5 (MR-04), BUG-XMONTH (MR-04), core-B3 (MR-04)).
  - Late pay is counted as covering bills (INC-1 (MR-03), core-B2 (MR-03)).
  - A later paycheck's saving share is held now when that pay won't fit it after its bills (`aheadKept − ahead`, see Saved so far) (MR-57).
  - **Fix:** D1 (MR-03), D2 (MR-04), D9 (MR-57).

#### Save a little every month (Goal)
- **Means:** The amount the user chose to save each month.
- **Formula:** the user's figure for M. Among saved changes dated at or before M, the latest edit wins.
- **Source of truth:** `goalFor`/`goalIn`, src/services/savingsPlan.ts:110-132. The data is the shared budget plan.
- **Goes up when / Goes down when:** the user edits it. A change applies from its month on, and past months keep their figure.
- **Must never be affected by:** income, spending, the bank balance.
- **Period:** per month.
- **Edge cases:** 0 means no saving. Example: 300.
- **When money is short:** it is only an intention. If the month's income is below it, Goal − SaveM can't be saved this month; the Savings screen shows "This month: X of Goal" (D9), so the gap is visible there and never as Short.
- **Shown on:** Savings screen "Save X a month"; Savings goal screen.
- **Today in code:** ✅ the selection logic. ⚠️ It is rounded to 2 decimals in every currency, not to the currency's own smallest unit (SB9 (MR-54)). The saving screen's "more than this month has left (X)" uses its own figure, not L (MR-63).
  - **Fix:** plain fixes MR-54, MR-63.

#### Saving this month (SaveM)
- **Means:** The part of this month's income set aside for savings, treated like a bill.
- **Formula:** `SaveM = min(Goal, SavingBase)` if both are above 0, otherwise 0.
  - `SavingBase = pay + one-off income of M (received + expected)`.
  - Refunds, take-outs from savings and corrections never count toward it (D9).
- **Source of truth:** `keptBack` + `savingBase`, src/services/monthSummary.ts:25-26 and :112, used in `monthFigures` :1151-1152. Copy: useBudgetMonth.ts:109.
- **Goes up when:** the goal is raised or income is added. **Goes down when:** the goal is lowered or income is removed.
- **Must never be affected by:** refunds, take-outs, corrections, spending.
- **Period:** month M. Ended months show 0, because their saving is already inside their month result.
- **Edge cases:** if the goal is bigger than income, SaveM = income. Example: min(300, 3,000) = 300.
- **When money is short:** SaveM itself is not lowered. When L < 0, the shortfall eats SaveM first ("into your savings by"); this also caps SaveNow at SaveM + min(L, 0). The part of SaveM not saved yet is saving behind (see Unfunded obligations), shown on the Savings screen, never as Short.
- **Shown on:** How Today "Saving"; Savings "This month's saving so far"; Year (this month and later months); Update balance (month view).
- **Today in code:** ⚠️ Problems:
  - A positive balance correction raises SavingBase (core-B8 (MR-22), SB6 (MR-22)). The COR-13 (MR-22) verifier called this a defensible policy; D9 settles it: corrections never count.
  - The unsaved part of the goal is never reported anywhere (D9).
  - **Fix:** D9 (MR-22).

#### Saved so far (SaveNow)
- **Means:** The part of this month's saving that the income already received holds back now.
- **Formula:**
  - Each income received this month (pay and one-off) carries a share: `share(x) = SaveM × x ÷ (Rcv + expected repeating pay)`.
  - A paycheck's share is never more than what is left of it after the bills of its own pay period. Bills come before saving.
  - Expected one-off income funds nothing: it is not in the divisor and has no share until it arrives.
  - `SaveNow = round-half-away( min( Σ shares, SaveM + min(L, 0), max(0, B − DueBeforeP − Ahead − max(C, 0) − max(Moved, 0)) ) )`.
  - When no repeating pay is still expected, the shares add up to the whole SaveM (the last paycheck takes the rounding rest). With no income this month, SaveNow = 0.
  - Refunds, take-outs and corrections never count (D9).
- **Source of truth:** `savingShare`, src/services/monthSummary.ts:931-936, and `savingNow`, :1031-1035.
- **Goes up when:** income is received or the goal is raised. **Goes down when:** more repeating pay is expected, the goal is lowered, bills before payday grow, L falls below 0, or the cash in hand falls below the share.
- **Must never be affected by:** refunds, take-outs, corrections, expected one-off income, later paychecks' saving shares.
- **Period:** month M, up to now. While pay is still to come it is held out of A; after the last payday it equals SaveM (unless a cap holds it lower).
- **Edge cases:**
  - Example: Pay A's share = 300 × 1,500 ÷ (1,500 + 1,500) = 150. Pay A's own period (Dec 5–19) has Phone 60, leaving 1,440, so the share stays 150. Caps: 300 + min(1,070, 0) = 300; max(0, 680 − 60 − 0 − 100 − 100) = 420. SaveNow = min(150, 300, 420) = 150. The Savings screen total is S + SaveNow (D9): 600 + 150 = 750.
  - Dec 20 with Pay B late (see Late pay): the cash cap is max(0, 680 − 1,110 − 0 − 100 − 100) = 0, so SaveNow = 0 and A = −630.
- **When money is short:** the third cap means the saving never makes anyone Short. What can't be held is saving behind (SaveM − SaveNow), shown on the Savings screen (D9).
- **Shown on:** How Today "Saving" (until-payday view); Update balance saving line (until-payday view); the Savings screen total (with S, under D9).
- **Today in code:** ✅ in the example (150), and the cash cap (`max(cash before saving, 0)`) matches the third cap while C ≥ 0 and Moved ≥ 0 (the code measures that cash as it stood this morning, before today's spending). ⚠️ It differs from the README when:
  - expected one-off income, or a later-dated refund or take-out, is in the divisor (`toCome` takes all expected income), so it lowers SaveNow. E6: $80 held instead of $100 (D9; the refund and take-out case is MR-56)
  - a later paycheck's share is added now when that pay won't fit it after its bills (`aheadKept − ahead`) (MR-57)
  - by reading the code: there is no SaveM + min(L, 0) cap, and no per-paycheck cap for pay already received (only the cash cap). No MR number yet.
  - the Savings screen shows all of SaveM, not SaveNow (SB1 (MR-02)).
  - **Fix:** D9 (MR-02, MR-57); plain fix MR-56; the missing caps have no MR number yet.

#### Savings (S), Moved and the bridge
- **Means:** Money put aside: earlier months' leftovers, plus money moved in, minus money taken out. The **bridge** ("Borrowed from savings until payday") is the part of earlier leftovers the app lets you spend as cash until payday. This month's plan (L) pays it back by month end.
- **Formula:**
  - `Moved = Σ moves into savings − Σ take-outs`, dated ≤ now, since the last Reset savings. Take-outs come first from moved-in money, then from earlier leftovers.
  - `S = max(carry, 0) + Moved`. Take-outs never exceed S + SaveNow (D9), so S ≥ 0.
  - `Bridge = max(carry, 0) + min(Moved, 0)`, so `S − Bridge = max(Moved, 0)` stays protected.
  - A negative carry appears only as Behind, inside L, never also in S (MR-26).
  - The Savings screen total is `S + SaveNow` (D9). Only that can be taken out.
- **Source of truth:** `savingsJar`, src/services/savings.ts:81-119 (screen: SavingsScreen.tsx:56-59). Moved is `jarHeldNow`, monthSummary.ts:192-196. The bridge is `known = carriedOf` inside `cashInHand`, monthSummary.ts:396 and :461.
- **Goes up when:** money is moved in, or a month ends with a leftover. **Goes down when:** money is taken out, or a month ends overspent.
- **Must never be affected by:** this month's plan until the month ends, the card, expected pay.
- **Period:** all time since carryStart (the Reset savings point). Under D18, Reset savings keeps an earlier overspend and keeps savings reserved.
- **Edge cases:**
  - In the example Moved = 100, S = 500 + 100 = 600, Bridge = 500 + min(100, 0) = 500, S − Bridge = 100. A = 270 includes the 500 bridge; with savings fully protected, A would be 270 − 500 = −230 (short).
  - Take out 400 on Dec 16: Moved = 100 − 400 = −300, S = 500 − 300 = 200, Bridge = 500 − 300 = 200, Savings total = 200 + 150 = 350. B stays 680. A = 680 − 60 − 0 − 150 − 100 − max(−300, 0) = 370: only the 100 moved in is new money for A; the other 300 was already in A through the bridge. L = 1,070 + 400 = 1,470. Today = 180 + 100 ÷ 4 days = 205 (README §5.2 rule 5).
  - Check H: 370 + 60 + 0 + 150 + 100 + 0 = 680. ✅ Check M: 680 + 1,500 = 2,180; 1,470 + 110 + 300 + 200 + 100 = 2,180. ✅
  - App (ran, `reconcile2/nd-takeout.test.mts`): B 680, L 1,470, held −300, Savings total 500, A **670**, Today **280**, most 669.96. The 300 of leftovers is counted twice in A (core-B1 (MR-12)), and the total includes all of SaveM (SB1 (MR-02)).
- **When money is short:** S is never below 0 by this formula, because a negative carry goes to Behind.
- **Shown on:** Savings screen (the big number and the Take out limit); How Today "Savings" line; Update balance savings line; under D3 a "Lent until \<payday\>: X" line on the Savings screen.
- **Today in code:** ⚠️ Problems:
  - The Savings screen adds all of this month's SaveM before the pay that funds it has arrived, and the user can take it out (SB1 (MR-02), critical). The example shows 900 = 500 + 100 + 300; the target is 750.
  - A negative carry shows in savings **and** in L (SB4 (MR-26), core-B9 (MR-26)).
  - An overspend this month beyond the saving is hidden until month end (SB7 (MR-26)).
  - Taking out last month's leftover counts it twice in cash in hand and in Afford (core-B1 (MR-12), SB2 (MR-12)); verified above.
  - The bridge is never disclosed to the user (SB3 (MR-11)).
  - Taking out more than savings hold is blocked only on screen (SB11 (MR-39)).
  - Reset savings followed by a balance turns old savings into spending money (core-B11 (MR-34); SB5 (MR-34), uncertain).
  - **Fix:** D3 (MR-11, MR-12), D9 (MR-02), D18 (MR-34); plain fixes MR-26, MR-39.

#### Reserved savings (alias: SaveNow + max(Moved, 0))
- **Means:** The part of savings that is really kept out of the money in hand now: this month's saving already held, plus money moved into savings on purpose. It is not a new number; it is the sum of two terms of check H.
- **Formula:** `Reserved savings = SaveNow + max(Moved, 0)`. Savings screen total = S + SaveNow = Reserved savings + Bridge (because S − Bridge = max(Moved, 0)).
- **Source of truth:** no single function: `waiting.saving` (savingNow, src/services/monthSummary.ts:1031-1035) plus the held part of `jarHeldNow` (:192-196).
- **Goes up when:** income is received (SaveNow) or money is moved in. **Goes down when:** money is taken out, more repeating pay is expected, the goal is lowered, or a cap holds SaveNow lower.
- **Must never be affected by:** the Bridge (lent, not reserved), the card, expected pay, the carry.
- **Period:** now; SaveNow resets with the month, Moved runs since the last Reset savings.
- **Edge cases:** example: 150 + 100 = 250; Savings total 750 = 250 reserved + 500 lent. After a 400 take-out: 150 + 0 = 150; total 350 = 150 + 200 lent. Under D18, Reset savings keeps it reserved.
- **When money is short:** max(Moved, 0) is held in full even if A goes below 0; SaveNow never pushes A below 0 (its cash cap).
- **Shown on:** not shown as one figure. Its parts show on How Today and Update balance ("Saving", "Savings"); under D3, the Savings screen shows the lent part ("Lent until \<payday\>: X"), so total − lent = reserved.
- **Today in code:** ✅ by construction in the example (check H holds). ⚠️ The same problems as its parts: a take-out of earlier leftovers counted twice (core-B1 (MR-12)), the Savings total uses SaveM (SB1 (MR-02)), Reset savings (core-B11 (MR-34)), and SaveNow's later-share term (MR-57).
  - **Fix:** D3 (MR-12), D9 (MR-02, MR-57), D18 (MR-34).

#### Card owed (C)
- **Means:** What is owed on credit cards now.
- **Formula:** `C = last "set" (negative if a credit) + Σ card purchases + Σ autopay bills charged to the card − Σ card refunds − Σ card payments`. It counts entries dated from `CARD_TRACKING_START` (Dec 1, 2026) or the last "set", whichever is later, through today, in order.
  - Card purchases before tracking began are treated as paid, so they are already inside B. D17: on first card use (or the first balance), the app asks the card's current balance so that older debt is reserved (MR-28).
  - C may go below 0; that is a credit on the card. A card credit is not cash.
  - D15: a card payment above what the app knows is owed is, by default, older card spending (it lowers L); it is a credit only if the user says so.
- **Source of truth:** `cardOwed`, src/services/creditCard.ts:153-293 (`CARD_TRACKING_START`, :125).
- **Goes up when:** there is a card purchase, or an autopay card bill's day comes. **Goes down when:** the card is paid, a card refund arrives, or a lower "set" is entered.
- **Must never be affected by:** L and Today (the purchase was already counted when made, and a payment is a transfer), Spent, income.
- **Period:** since tracking began or the last "set". Future-dated entries count from their day.
- **Edge cases:** below 0 means a credit on the card; it is not cash for bank bills, so A uses max(C, 0) and L − A gains max(−C, 0). The due date only places the row in the list. Example: 120 − 20 = 100.
- **When money is short:** not applicable (it is a debt).
- **Shown on:** Plan "Credit card" row (shows |C|, marked as a credit when below 0); Card screen; Update balance; How Today card line.
- **Today in code:** ⚠️ Problems:
  - A payment can only bring C down to 0. The excess ("beyond") is subtracted nowhere until a balance is typed (CB4 (MR-33), CB6 (MR-29), COR-10 (MR-29)).
  - A purchase entered after a same-day payment is applied in the wrong order (CB1 (MR-15)).
  - A November balance paid in December is saved as spending (CB2 (MR-27)).
  - An autopay card bill added after its day is spent but not owed (CB3 (MR-32)).
  - Card debt from before Dec 2026 is ignored (CB5 (MR-28)).
  - **Fix:** D15 (MR-29), D17 (MR-28); plain fixes MR-15, MR-27, MR-32, MR-33.

#### Reserved card payment (reserved for the card)
- **Means:** Money in hand kept back for paying the card.
- **Formula:** `= max(C, 0)`, held out of A in full whatever the card's due date. Card purchases come off cash when made; card payments are transfers. A credit on the card (C < 0) adds nothing to A.
- **Source of truth:** there is no separate function. Purchases are inside `paid` (src/services/monthSummary.ts:406), and the amount equals `bankParts.card` (correction.ts:125, 144).
- **Goes up when:** there is a card purchase. **Goes down when:** the card is paid or a refund reaches the card.
- **Must never be affected by:** L, the card's due date, card debt from before tracking that the user has not given (D17 asks for it).
- **Period:** until the card is paid.
- **Edge cases:** a card due after payday is still reserved in full now. This is the cautious choice the README makes (README §4.2). Example: 100. Paying the card (say 100 on Dec 16) lowers B and C by 100 together, so A, L and Today stay the same: check H 270 + 60 + 0 + 150 + 0 + 100 = 580 = 680 − 100.
- **When money is short:** it is reserved even if A goes below 0.
- **Shown on:** How Today "Card owed" (balance-given views only); Update balance "Credit card".
- **Today in code:** ✅ by construction (check H holds in the example). ⚠️ The same exceptions as Card owed (CB4 (MR-33), CB5 (MR-28), CB6 (MR-29)). Once C may go below 0 (MR-33), A must use max(C, 0), not C.
  - **Fix:** D15 (MR-29), D17 (MR-28); plain fix MR-33.

#### Short
- **Means:** How much cash is missing to cover what must be paid before payday, or how far the month plan is over.
- **Formula:**
  - Until payday: `Short = max(0, −A)`. It counts **cash only**: a saving that can't be made is saving behind, never Short.
  - It is shown with the day money first runs out: the first day on which B minus the bills, taken in date order, goes below 0, or "already overdrawn" (MR-58).
  - Month: if L < 0 and L + SaveM ≥ 0, show "into your savings by −L". If L + SaveM < 0, show "over by −(L + SaveM)" (`shortfallOf`, unchanged).
  - When both apply, the deeper of the two is shown (MR-10, README §4.2).
  - The threshold is one minor unit of the currency (README §2.1).
- **Source of truth:** `waiting.short`, src/services/monthSummary.ts:1085; `shortfallOf`, :1122-1128.
- **Goes up when:** there is spending, a new bill, a lower balance, or pay goes late (D1). **Goes down when:** income or refunds come in.
- **Must never be affected by:** rounding or clamping; the saving (SaveNow is capped so it never creates Short). It must never be hidden or shown as $0.
- **Period:** until P, or the month.
- **Edge cases:** example: 0 on Dec 16. If Pay B is still unticked on Dec 20, Short = 630 (see Late pay); the bank itself runs out on Jan 1 (680 − 60 − 50 − 1,000 = −430).
- **When money is short:** this number *is* the shortfall display.
- **Shown on:** Today "−X short until \<date\>"; widget; Today and widget "Over by / Into your savings by"; reminders; check-ins; the calendar cell and the Quick add toast; Update balance; How Today (with the run-out day).
- **Today in code:** ⚠️ Problems:
  - Reminders say "You have $0.00 to last until…" (COR-4 (MR-05), surf-B8 (MR-05)).
  - Check-ins say only "Nothing to spend today" (MR-05).
  - The month's "Over by" hides a larger shortfall before payday (COR-3 (MR-10)).
  - A clamp erases the shortfall, and a later refund then becomes spendable (BUG-CLAMP (MR-09)).
  - The graph shows 0 or a wrong value (BUG-GRAPH-SHORT (MR-21), surf-B16 (MR-21)).
  - The calendar cell and the Quick add toast show "over by" while Today shows "short" (MR-60).
  - No day money runs out is given (MR-58).
  - The Reset label reads "$0" (COR-16 (MR-45)).
  - Afford shows no answer at all (BUG-AFFORD-NULL (MR-23)).
  - Year can read "Over by $0.00" from rounding noise (surf-B14 (MR-46)).
  - **Fix:** plain fixes MR-05, MR-09, MR-10, MR-21, MR-23, MR-45, MR-46, MR-58, MR-60.

#### Unfunded obligations (Short + saving behind + overdue)
- **Means:** Everything the user is committed to that the money can't cover right now. It is three separate displays, each in its own place, not one new number.
- **Formula:**
  - **Short** = max(0, −A): the cash gap until P (see Short).
  - **Saving behind** = SaveM − SaveNow: the part of this month's saving not held yet (README §3). The Savings screen shows it as "This month: X of Goal" (D9).
  - **Overdue** = Σ unpaid bills dated before today (under D8, including ended months) and late pay to confirm. The bills are already inside DueBeforeP, so they are already inside A and Short.
  - Short and saving behind never overlap: SaveNow's cash cap gives either A ≥ 0 with part of the saving behind, or SaveNow = 0 with the rest as Short. Short is the cash gap until P; saving behind is the part of this month's saving not held yet, some of which later pay will fund. Overdue bills must **not** be added on top of Short; they are already part of it.
- **Source of truth:** Short is `waiting.short`, src/services/monthSummary.ts:1085. Saving behind has no function today (it would be `saving − waiting.saving`). Overdue is `overdueOf`, src/services/correction.ts:306-321.
- **Goes up when:** spending, a new or overdue bill, a lower balance, late pay. **Goes down when:** pay arrives, bills are paid, a higher balance is typed.
- **Must never be affected by:** rounding or clamping; L's pay still to come.
- **Period:** until P (Short), the month (saving behind), past due dates (overdue).
- **Edge cases:**
  - Dec 16 example: Short 0; saving behind 300 − 150 = 150, which simply waits for Pay B; overdue none.
  - Dec 20, Pay B late, phone unpaid: Short 630; saving behind 300 − 0 = 300; overdue Phone 60 (already inside the 1,110 DueBeforeP) and Pay B to confirm. Gap until P = 630 + 300 = 930. Check: DueBeforeP 1,110 + Ahead 0 + SaveM 300 + max(C, 0) 100 + max(Moved, 0) 100 = 1,610, and 1,610 − B 680 = 930. ✅
- **When money is short:** each part is shown where it belongs; none is ever hidden or shown as $0.
- **Shown on:** Short on Today, widget, reminders, check-ins, calendar, Quick add toast, Update balance; saving behind on the Savings screen; overdue on Update balance ("Overdue", "received?").
- **Today in code:** ⚠️ Problems:
  - Short is clamped or hidden in several places (see Short: MR-05, MR-09, MR-10, MR-21, MR-60).
  - Saving behind is never shown, and the Savings screen counts all of SaveM as saved (SB1 (MR-02)).
  - Unpaid bills of ended months vanish instead of showing as overdue (COR-9 (MR-24), core-B6 (MR-24)).
  - **Fix:** D8 (MR-24), D9 (MR-02); plain fixes as for Short.

#### Left to spend this month (L)
- **Means:** The month's plan: what is left for everyday spending once bills, the saving and any earlier overspend are covered, counting pay still to come.
- **Formula:** `L = Rcv + Exp + refunds + take-outs + corrections(M) − (spending + bills paid + Due + card purchases + moves into savings) − SaveM + Behind`, where `Behind = min(carry, 0)`. Spending, refunds and take-outs here are those dated ≤ today; later-dated spending is inside Due.
- **Source of truth:** `monthFigures`, src/services/monthSummary.ts:1153-1158. Identical copies: useBudgetMonth.ts:108-112, correction.ts:83-88, the QuickAdd toast.
- **Goes up when:** income, refunds or take-outs come in, or a higher balance is typed. **Goes down when:** spending, bills, card purchases or moves into savings are added; the goal is raised; a lower balance is typed; under D15, a card payment above the known debt.
- **Must never be affected by:** card payments (up to the known debt), a card "set", a positive carry, ticking a bill.
- **Period:** month M.
- **Edge cases:**
  - Late pay stays in L until it is ticked or skipped; at month end pay that never came is dropped (README §4.1, D12).
  - Every pay in the month counts, so a month with a third every-two-weeks paycheck has a larger L.
  - L is a plan; while Exp > 0 it is never shown as money available now.
  - Example: 1,500 + 1,500 − (300 + 1,000 + 110 + 120 + 100) − 300 + 0 = 3,000 − 1,630 − 300 = 1,070.
- **When money is short:** it may be negative, shown as "into your savings by" or "over by" (see Short).
- **Shown on:** How Today's total on the month basis; Today's month-over panel; reminders "left this month"; widget "This month" (max(L, 0)); the Update balance preview; the Year bar for this month. Plan does not show it (since 2026-12-12). It also caps Afford.
- **Today in code:** ✅ the formula. ⚠️ Problems:
  - Its inputs are skewed by SaveM including corrections (core-B8 (MR-22)), unlinked or partial payments (INC-2 (MR-07), INC-3 (MR-08), INC-7 (MR-08), INC-9 (MR-31)), shared ticks (surf-B1 (MR-18)), the card "beyond" amount (CB6 (MR-29)), and Reset savings dropping Behind (core-B11 (MR-34)).
  - The same words "left this month" are used for a different number on Spent (surf-B5 (MR-19), core-B12 (MR-19)).
  - How Today's month-basis total shows L even when A is lower (MR-65).
  - The Year bar for this month leaves out Behind (MR-62). The saving screen's "more than this month has left" ignores Behind and isn't rounded (MR-63).
  - **Fix:** D4 (MR-65), D5 (MR-19), D9 (MR-22), D10 (MR-08), D11 (MR-18), D12 (MR-62), D15 (MR-29), D18 (MR-34); plain fixes MR-07, MR-31, MR-63.

#### Left to spend until payday (A)
- **Means:** Money in hand that can be spent before the next pay arrives, after protecting bills, the card, money moved into savings and the saving.
- **Formula:** `A = B − DueBeforeP − Ahead − SaveNow − max(C, 0) − max(Moved, 0)`.
  - The same thing, written with S: `A = B − DueBeforeP − Ahead − SaveNow − max(C, 0) − (S − Bridge)`.
  - Earlier leftovers (the bridge) stay in A until payday.
- **Source of truth:** `cashInHand.untilPayday`, src/services/monthSummary.ts:461, minus `savingNow` (:1031-1041). The displayed value is `waiting.inHand`, :1083.
- **Goes up when:** money is received or a higher balance is typed. **Goes down when:** there is spending, a bill falls before P, a card purchase, a move into savings, the saving share grows, or pay goes late (D1).
- **Must never be affected by:** Exp, late or due-today pay, the part of the saving not yet funded, one-off income not yet received, a credit on the card.
- **Period:** today to P − 1. Under D2 there is always a P, so A always exists.
- **Edge cases:**
  - Only repeating pay sets P. In the code, any expected income sets P, including a later-dated gift or refund. Verified (`gift.test.mts`, Dec 16, $2,000 in hand, rent $900 on Dec 25, no repeating pay): by hand P = H = Jan 1, DueBeforeP = 900 (nothing on Jan 1), Ahead = 0, A = **1,100**. App: with a $200 gift dated Dec 18, payday Dec 18 and A = **1,300** (it lets the gift cover $200 of the rent); with a $30 refund dated Dec 18, A = **1,130** (MR-56).
  - Example: 270, of which 500 is the bridge.
- **When money is short:** it may be negative, which shows as Short. The code clamps the displayed `inHand` at 0 and reports `short` separately.
- **Shown on:** Today (only as −Short when nothing is in hand); widget "X · until \<date\>"; How Today total (until-payday view, and under D4 whenever A is lower than L); reminders "to last until"; Update balance "Until \<date\>".
- **Today in code:** ✅ check H holds in the example. ⚠️ Problems:
  - Late pay (INC-1 (MR-03), COR-11 (MR-03), core-B2 (MR-03), surf-B4 (MR-03)).
  - Month end (INC-5 (MR-04), core-B3 (MR-04), BUG-XMONTH (MR-04)).
  - Later-dated gifts, refunds and take-outs set P (MR-56).
  - A take-out of earlier leftover is counted twice (core-B1 (MR-12), SB2 (MR-12)): 670 instead of 370 (see Savings).
  - The bridge is not disclosed (SB3 (MR-11)).
  - How Today's total leaves out refunds and take-outs (BUG-HOW-REFUND (MR-20), core-B10 (MR-20)), and on the month basis shows L though A is lower (MR-65).
  - Later paychecks' saving shares are held now (MR-57; see Saved so far).
  - **Fix:** D1 (MR-03), D2 (MR-04), D3 (MR-11, MR-12), D4 (MR-65), D9 (MR-57); plain fixes MR-20, MR-56.

#### Safe to spend today
- **Means:** What can be spent today so the money lasts.
- **Formula:**
  - `perDay = min(month-plan share, hand share)`, and with D13 also the horizon share. The rolling rules are in README §5.2.
  - Each run has an exact daily share `s` (not rounded), set when the run starts or is re-spread: run money ÷ days in the run.
  - `today's amount = round-half-away(money left in the run − s × days after today)`. The last day of a run gets exactly what is left (README §5.3).
  - `today's left = today's amount − spent today`.
  - `spent today = today's everyday spending entered after any balance given today − today's refunds`. A move into savings comes out of the day's amount, labelled "Moved to savings", never "Spent". Under D16, a refund larger than today's spending is new money, shared from today over the days left, like a gift.
  - Under D13: `horizon share = (B − SaveNow − max(C, 0) − max(Moved, 0) + repeating pay dated P..H−1 − unpaid bills dated before H) ÷ days from today to H − 1`. It limits the base share, not rollover.
  - Overspend is checked against a threshold of one minor unit.
- **Source of truth:** `spendableToday`, src/services/monthSummary.ts:842-1112 (`rolling` :589-669, `spentTodayOf` :242-267).
- **Goes up when:** unspent days roll in, new money arrives (shared from its own day on), or payday comes. **Goes down when:** there is spending, a bill, or a lower balance (off rollover first, then re-spread), or the run gets longer (pay goes late: the money in hand is re-spread evenly over today to P − 1).
- **Must never be affected by:** expected, late or due-today pay. It must never be more than min(L, A).
- **Period:** today. The hand run is the last payday received to P − 1 (it can cross the 1st under D2); the month run is today to month end.
- **Edge cases:**
  - Payday: the previous run's leftover carries in whole; a negative leftover is taken from the new run's money first. A pay ticked on its due day ends the previous run at the end of the day before.
  - Month end: on the 1st, the month share is recalculated from the new L and the hand share from A (which still includes the leftover through the Bridge) over the rest of the run; nothing rolls across the 1st as daily rollover.
  - Spending exactly the shown amount every day leaves 0 at the end. Example: run share s = 30, so Dec 16 = 270 − 30 × 3 = 180 (share line 30, rolled over 150), then 30 + 30 + 30: 180 + 90 = 270 = A.
  - Under D13, the example's horizon share is (680 − 150 − 100 − 100 + 1,500 − (60 + 50 + 1,000)) ÷ 20 days (Dec 16–Jan 4) = 720 ÷ 20 = 36, above the 30 share, so Today stays 180.
- **When money is short:** perDay is at least 0. Today's left below 0 means over for today. When A < 0, Today shows "−Short until \<date\>". When L < 0, it shows the month's shortfall; when both, the deeper one.
- **Shown on:** Today's big number; widget and lock screen; reminders; check-ins; calendar (past days); Afford "Yes, today".
- **Today in code:** ✅ the exact-share rounding, the exact-sum and leaves-0 invariants (audit e5/e8/e9 and the example). ⚠️ Problems:
  - Late or due-today pay gives all cash today (BUG-LATE (MR-03), INC-1 (MR-03), core-B2 (MR-03)). Example: 1,160 instead of 70 (see Late pay).
  - The last day of the month hands out everything even with rent due on the 1st (core-B3 (MR-04), BUG-XMONTH (MR-04)).
  - It can be more than L (core-B5 (MR-09)).
  - A refund after a clamp creates money (BUG-CLAMP (MR-09)); a refund beyond today's spending is spread over the whole month (MR-64).
  - It jumps on a hand-entered payday (core-B13 (MR-41)).
  - A move into savings shows as "Spent today" (SB10 (MR-44)).
  - A take-out of earlier leftovers is shared as new money in full: 280 instead of 205 (core-B1 (MR-12); see Savings).
  - The calendar rewrites late days (BUG-HIST-LATE (MR-42)), and on short days the calendar cell shows "over by" (MR-60).
  - **Fix:** D1 (MR-03, MR-41), D2 (MR-04), D3 (MR-12), D16 (MR-64); plain fixes MR-09, MR-42, MR-44, MR-60; D13 if accepted.

#### Can I afford it "most"
- **Means:** The biggest purchase that fits now without leaving anything short before payday or overspending the month.
- **Formula:** `most = max(0, min(L, A))`, exactly, in minor units. The answers, in the app's own words:
  - **"Yes, today"** if price ≤ today's left (today's left is never above most)
  - **"Yes, if you go easier"** if price ≤ most
  - **"Not right now"** otherwise, showing most
- **Source of truth:** `affordCheck`, src/services/afford.ts:46-113.
- **Goes up when / Goes down when:** it moves with L and A.
- **Must never be affected by:** expected, late or due-today pay; savings beyond the bridge; a credit on the card.
- **Period:** today until payday, or until month end.
- **Edge cases:** when both runs end today, most = today's left. At exactly most, the answer may leave 0 a day until payday or month end; that is allowed. Example: min(1,070, 270) = 270, and L − A = 800 (see the checks at the top).
- **When money is short:** 0, with Short shown. It must never be a blank answer.
- **Shown on:** the Afford screen; a tried purchase on the graph must give the same most.
- **Today in code:** ✅ the three outcome labels. ⚠️ Problems:
  - It is found by searching until tomorrow's share stays ≥ 0.01, so it comes out about one smallest unit short per day left (BUG-AFFORD-CENTS (MR-40), COR-17 (MR-40)). Example: 269.96 instead of 270 with 4 days left. The fixed 0.01 also ignores the currency's precision.
  - It shows no answer when L ≤ 0 (BUG-AFFORD-NULL (MR-23)).
  - It is too high after a take-out (core-B1 (MR-12): 1,499.90 with $1,000 in the bank; 669.96 instead of 370 in the Savings example), while pay is late (MR-03), and after a refund (BUG-CLAMP (MR-09)).
  - **Fix:** D1 (MR-03), D3 (MR-12); plain fixes MR-09, MR-23, MR-40.

#### Projected future spending (draggable graph, days ahead, widget timeline)
- **Means:** What each later day this month would have to spend if nothing more is spent today. When a day is dragged, the figures are as if a purchase were made that day.
- **Formula:**
  - For each day d after today in M, compute Safe to spend today *at d*.
  - The graph assumes scheduled pay arrives on its day ("what if"); late pay is never assumed. The widget shows only what is known now.
  - A tried spend (dragging day d down by x) is a purchase of x **made on day d itself** (README §5.5, D24): today and every day before d keep the figures they showed; day d shows what Today would show on d after spending x that day; each later day shows what Today would show then with x spent on d and nothing else. *(Replaces "a tried spend counts exactly as entering it", which also lowered the days before d.)*
  - Spending already **entered** for a coming day is a real entry (D13): it is in L and Due at once and is taken off its own day. Short days show −Short, over days −shortfall (README §5.5).
- **Source of truth:** `daysAhead`, src/services/monthSummary.ts:1339-1398; `withTriedSpend`, :1301-1320. The widget uses src/hooks/useTodayWidget.ts:76-166; it does not assume pay arrived, and each entry is shown only on its own day.
- **Goes up when / Goes down when:** as for Safe to spend today.
- **Must never be affected by:** nothing saved; it is a preview only.
- **Period:** tomorrow to month end. The README does not say whether it should run on to P when P is next month (D2).
- **Edge cases:** the graph is hidden when nothing is in hand. Past days are frozen as they were shown (MR-42). Example: Dec 17, 18 and 19 each show 30 if nothing more is spent today.
- **When money is short:** it shows −Short on the short days, never 0 (MR-21).
- **Shown on:** the Today graph; widget timeline.
- **Today in code:** ⚠️ Problems:
  - Short days show 0, or the tried spend is taken off twice (BUG-GRAPH-SHORT (MR-21), surf-B16 (MR-21)).
  - Spending already entered for a later day is ignored on that day's bubble (BUG-GRAPH-AHEAD (MR-21)).
  - Widget/graph disagreement (surf-B7 (X-04)) was refuted.
  - **Fix:** plain fix MR-21.

#### Spent this month (Spent tab total)
- **Means:** Money really spent this month so far.
- **Formula:** `Spent = Σ cash/debit spending + Σ card purchases + Σ bills paid (ticked or autopaid), dated ≤ today − Σ refunds dated ≤ today`. Moves into savings, card payments, corrections, unpaid bills and later-dated entries are left out.
- **Source of truth:** src/screens/ExpensesScreen.tsx:61-105.
- **Goes up when:** there is spending, a card purchase, or a bill is paid. **Goes down when:** a refund comes in or an entry is deleted.
- **Must never be affected by:** moves into or out of savings, card payments, corrections, bills not yet paid.
- **Period:** month M, up to today.
- **Edge cases:** example: 300 + 120 + 1,000 = 1,420.
- **When money is short:** not applicable. It can go below 0 if refunds are bigger than spending.
- **Shown on:** the Spent tab.
- **Today in code:** ✅ on Spent. ⚠️ Problems:
  - Other screens call different numbers "Spent": reminders and Year use `month.spent`, which includes unpaid and later bills (example 1,530 = 1,420 + 110). Today's other-month panel uses `spent − unpaidTotal`, which includes later-dated entries.
  - Today's "spent today" counts moves into savings (SB10 (MR-44)).
  - The sum is not rounded before display.
  - **Fix:** D5 (one name per number, MR-19), D12 (MR-62); plain fix MR-44.

#### Spent tab "Left this month"
- **Means (today):** This month's cash change according to the entries. It is not L and not B.
- **Formula (today):** `balanceByEntries = Rcv + refunds + take-outs + corrections(M) − spending − card purchases − moves into savings − bills paid` (dated ≤ today). This equals `B − carry − held in savings − C`.
- **Source of truth:** src/screens/ExpensesScreen.tsx:107, which calls monthSummary.ts:276-297.
- **Goes up when / Goes down when:** cash comes in or goes out this month.
- **Must never be affected by:** expected pay, unpaid bills, earlier months.
- **Period:** month M, up to today.
- **Edge cases:** it is negative whenever earlier savings or unpaid card purchases are carrying the month. Example: 1,500 − 300 − 120 − 100 − 1,000 = −20, while L = 1,070 and B = 680. Check: B − carry − held − C = 680 − 500 − 100 − 100 = −20. Received − Spent (1,500 − 1,420 = 80) ≠ −20, because of the move into savings (100).
- **When money is short:** negative, shown with a minus sign.
- **Shown on:** the Spent tab.
- **Today in code:** ⚠️ Reminders use the same words for L (surf-B5 (MR-19), core-B12 (MR-19)).
  - **Fix:** D5 (MR-19): rename it (for example "Net so far") or show L.

#### The balance correction amount
- **Means:** The difference between the balance typed and what the app expected, saved as one entry.
- **Formula:** `diff = B(app, without this month's corrections) − typed`.
  - In code: `cleanBalance + carry + held in savings − (typed − C)`.
  - If diff > 0, a "Spending not tracked" expense of diff is saved. If diff < 0, a "Balance adjustment" income of −diff is saved.
  - There is one per month. A new one replaces the last, and earlier steps are kept on their own days.
- **Source of truth:** `planCorrection`, src/services/correction.ts:164-198.
- **Goes up when / Goes down when:** the typed balance moves away from, or back toward, the app's figure.
- **Must never be affected by:** it must never count as earned or spent, appear in categories or the Spent list, or count toward SaveM (D9).
- **Period:** the month it is typed in. Today applies it from the day it was given.
- **Edge cases:** typing the balance the app already shows changes nothing. Items due today are asked about (D6). An entry added later but dated on or before the balance was already inside it (D7). A higher balance is new money for Today, shared from its own day on; a lower one comes off rollover first (README §5.2 rules 4 and 5). Example: typing 650 against 680 saves "Spending not tracked" 30 (see Actual bank balance).
- **When money is short:** it can push L below 0 and is never clamped.
- **Shown on:** Update balance; How Today "Balance"; the export's Corrections column. It is not shown on Spent.
- **Today in code:** ⚠️ Problems:
  - Due-today items (COR-1 (MR-01), COR-2 (MR-01), COR-5 (MR-06)).
  - It is saved as a fixed difference (COR-6 (MR-25), core-B4 (MR-13)), and the carry pin is dropped at month end (COR-7 (MR-13)).
  - Two balances at once add up (COR-8 (MR-38)). Steps merge after 20 (COR-14 (MR-48)).
  - Card cases (CB1 (MR-15), CB4 (MR-33), CB5 (MR-28)). Reset savings (core-B11 (MR-34), SB5 (MR-34, uncertain)).
  - The Reset label is clamped to $0 (COR-16 (MR-45)). It counts toward SaveM (core-B8 (MR-22), SB6 (MR-22)).
  - The "Until \<date\>" on the preview is a late pay's own date, not P (MR-66).
  - **Fix:** D6 (MR-01, MR-06), D7 (MR-13, MR-25), D9 (MR-22), D11 (MR-38), D17 (MR-28), D18 (MR-34); plain fixes MR-15, MR-33, MR-45, MR-48, MR-66.

#### Month result carried into savings at month end (carry)
- **Means:** What a finished month left over (it goes into savings) or overspent (it becomes Behind).
- **Formula:** for each ended, tracked month m from carryStart on:
  - `result(m) = totalIncome(m) − pay that never came(m) − totalExpenses(m)`.
  - Corrections, moves into and out of savings, and card purchases are included; card payments are not. The saving stays inside the result.
  - An unpaid bill leaves its month's result and becomes Due (D8).
  - `carry = Σ results`, pinned at a balance correction (D7).
  - A month with nothing at all adds nothing. A month with only automatic pay and bills counts as tracked (D14).
- **Source of truth:** `carryInto`, src/services/savings.ts:25-55; the pin is `carriedOf`, monthSummary.ts:328-339.
- **Goes up when:** a month ends with money left. **Goes down when:** a month ends overspent.
- **Must never be affected by:** the month in progress, pay that never came, months before carryStart.
- **Period:** month by month. Under D18, Reset savings keeps an earlier overspend.
- **Edge cases:** example: November 3,000 − 2,500 = 500. If December goes to plan, its result is 3,000 − 1,630 = 1,370, and the January carry is 500 + 1,370 = 1,870 (verified). Check: the bank at the end of December is 680 − 60 + 1,500 − 50 = 2,070, and 2,070 − moved in 100 − card 100 = 1,870. On Jan 1 the leftover is still in A through the Bridge, and nothing rolls across the 1st as daily rollover (README §5.2 rule 8).
- **When money is short:** a negative carry becomes Behind and reduces next month's L.
- **Shown on:** Savings screen month lines; Update balance "earlier" line; How Today; Plan (only a warning when earlier months overspent).
- **Today in code:** ⚠️ Problems:
  - A month with only automatic pay and bills is erased (INC-4 (MR-14), core-B7 (MR-14)).
  - An unpaid bill from a past month is counted as spent and then forgotten (COR-9 (MR-24), core-B6 (MR-24)).
  - The pin is dropped at month end (COR-7 (MR-13), core-B4 (MR-13)).
  - A late bill paid next month is counted twice (INC-2 (MR-07)).
  - Reset savings (core-B11 (MR-34)).
  - An entry can move month when the time zone changes (MR-59).
  - **Fix:** D7 (MR-13), D8 (MR-24), D11 (MR-59), D14 (MR-14), D18 (MR-34); plain fix MR-07.

#### Year totals (Year screen) and export totals
- **Means:** Year: each month's money in, money out and leftover, plus the year's totals. Export: a record of what really happened, month by month.
- **Formula (target, D12):**
  - Year: In = Received; Out = Spent; ended months' Left = result(m) (the carry result). This month is labelled "so far", and its bar is L (README §4.1).
  - Export: per month, income = Received; expenses = Spent; corrections separate; `net = income − expenses + corrections`.
  - Savings moves and card payments appear as transfers, not as income or spending. Untracked months and pay that never came are left out.
- **Source of truth:** Year, src/screens/YearScreen.tsx:50-86. Export, src/services/exportData.ts:94-150 and :400.
- **Goes up when / Goes down when:** with income and spending.
- **Must never be affected by:** transfers (moves into savings, card payments), unconfirmed pay.
- **Period:** month and calendar year.
- **Edge cases:** example, December:
  - Year by hand: In 1,500, Out 1,420, Left 1,070 (L, "so far"). App: In 3,000, Out 1,530, Left 1,070. In the app, In − Out = 1,470 and 1,470 − 300 (saving) − 100 (move into savings) = 1,070.
  - Export by hand: income 1,500, expenses 1,420, net 1,500 − 1,420 + 0 = 80. App: income 1,500, expenses 1,520 (the move into savings counted as spending), net −20.
- **When money is short:** negative bars; "Over by".
- **Shown on:** Year screen; spreadsheet export.
- **Today in code:** ⚠️ Problems:
  - Year counts expected pay and pay that never came (surf-B3 (MR-17)), invents months before the budget existed (surf-B2 (MR-16)), can say "Over by $0.00" (surf-B14 (MR-46)), and subtracts SaveM only for this month and later ones.
  - Year's bar for this month leaves out Behind, and In/Out leave out savings moves while Left includes them (MR-62).
  - Export counts moves into savings as income and spending (surf-B6 (MR-35), SB8 (MR-35)) and invents early months (surf-B2 (MR-16)).
  - Export uses 2 decimals for 3-decimal currencies (surf-B15 (MR-55)). Currency rounding differs between app and export (surf-B9 (MR-37)).
  - **Fix:** D12 (MR-16, MR-17, MR-35, MR-62); plain fixes MR-37, MR-46, MR-55.

#### Notification and check-in figures
- **Means:** The same numbers as Today, worded for reminders, morning check-ins and bill alerts.
- **Formula:** must use the same functions as Today:
  - "until payday" = A, or −Short, with the date P
  - "today" = Safe to spend today
  - "left this month" = L
  - the month's shortfall comes from `shortfallOf`; when both shortfalls apply, the deeper one (MR-10)
  - a bill alert shows the bill's own amount, or under D10 what is left of it
- **Source of truth:** `budgetStatusOf`, src/services/budgetStatus.ts:29-62, which calls `monthFigures`. Words: budgetStatus.ts:69-126 and checkIn.ts:101-131. Bills: billReminders.ts:58-135.
- **Goes up when / Goes down when:** as for the underlying numbers.
- **Must never be affected by:** nothing of its own; it uses the app's figures and no separate math.
- **Period:** the moment the message is planned. Later mornings are estimates.
- **Edge cases:** example: "You have $270.00 to last until Dec 20. Today you can spend $180.00."
- **When money is short:** must state the Short amount. It must never say $0.00.
- **Shown on:** push notifications; morning check-ins; bill reminders.
- **Today in code:** ✅ it uses the shared function. ⚠️ Problems:
  - "Until payday" is clamped at $0.00 and Short is never stated (COR-4 (MR-05), surf-B8 (MR-05)).
  - Check-ins say "Nothing to spend today" with no amount (MR-05), using a fixed 0.01 threshold instead of one minor unit (README §2.1).
  - The month's "Over by" hides a larger shortfall before payday (COR-3 (MR-10)).
  - An unlinked partial payment leaves the full bill reminder (INC-3 (MR-08)).
  - The `totalIncome` and `totalExpenses` fields are `earned` and `spent`, which include expected pay and unpaid bills.
  - surf-B18 (X-06, offline plan fallback) was refuted.
  - **Fix:** D10 (MR-08); plain fixes MR-05, MR-10; the check-in threshold falls under README §2.1 with no MR number yet.
