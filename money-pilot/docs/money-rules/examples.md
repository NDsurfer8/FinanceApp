# Worked examples

[← Money rules](README.md)

> **Final status (report stage, 2026-12-21; final code = freeze `008f20c6da16963ecb1fecf26e2166caca88beb44e98dec547e2a0ffaa501780`, recorded by git commit `e6de588`).** This page was written against the code of 2026-12-16. Read its "Today in code" / ⚠️ markers as the state **before** the fixes. Since then:
> - **Every bug a ⚠️ names is fixed**, with an active regression test that passes in strict mode: MR-01 to MR-72, MR-64 included (both halves), and MR-28 ([bugs.md](bugs.md) §0, [reconciliation.md](reconciliation.md)).
> - **The user's decisions of 2026-12-17 replace three readings on this page:**
>   - D15's "older card balance by default" is replaced by **D21**: a payment above what is owed is a card credit unless the user confirms older debt.
>   - The **bridge (LB)** of D3/MR-11 is **retired by D20**: LB = 0, and legacy savings are never cash.
>   - D6's same-day question is replaced by **D19**: one Yes/No per item, stored on the balance.
>   - Where an older paragraph here disagrees with README §8.4, §8.4 wins.
> - D19–D24 are built. Their status, tests and open points are in README §8.6. The final validation is in [validation-report.md](validation-report.md), [runs-r2.md](runs-r2.md) and [release-readiness.md](release-readiness.md).
> - **E70–E80** (D19–D24) are asserted by named tests that pass on the final code: `tests/regressionsDecisions.test.mts` (38 / 38 strict, the tests named "D19 (E70 …)", "D19 (E71)", "D20 (E72)", "D21 (E73)", "D22 (E74)", "D23 (E75)" to "D23 (E79)" and "D24 (E80)") and `tests/moneyModel2Examples.test.mts` (model 2's hand-worked examples). The earlier examples' ⚠️ cases are covered by the regression test of the MR bug each one names.
> - E23 (a bill that "varies" settled lower, MR-64's open half) is built: today 680.63, tomorrow 761.25 (`regressionsDecisions` "MR-64 …", active).

Each example is worked out by hand under the rules in [README.md](README.md), in whole minor units, then run through the app's current code. ✅ means the app already agrees; ⚠️ means it differs, with the bug and the decision that fixes it. Bug ids are the audit's (INC-, COR-, BUG-, SB, CB, core-B, surf-B); [bugs.md](bugs.md#audit-id-index) maps each one to its MR number. E-numbers are grouped: E1–E9 income, E20–E29 card and savings, E40–E48 shortfalls and your case, E60–E65 calendar and currency, E70–E80 the user's decisions D19–D24 (target figures only, not run against the app).

> Experiment files named below (`*.test.mts`) were throwaway scripts run against the real code while writing this guide. They are not in the repo; step 3 turns these examples into permanent tests.

## Worked examples: income (E1–E9)

Notes for all examples in this group:
- Amounts are in dollars and every sum was checked in cents. All "By hand" values follow the rules in README.md; formulas use its symbols (§3).
- "Today's amount was spent exactly" means the user spent exactly what the app showed on each earlier day. Under the target rules those earlier amounts are the same, except in E2 (the note under its table says what the target would have shown). Today's amount follows README §5.3: a run has an exact daily share s, and today's amount = round(money left in the run − s × days after today). Where nothing rolled over, that is the money left for the run divided by the days left in it.
- Each budget is set up on the first day of the month, so nothing is carried from earlier months and S = 0 unless the example says otherwise. Repeating pay waits for a tick (the mode new budgets use). Card owed (C) is 0 throughout, and nothing is moved into or taken out of savings (Moved = 0). So S = max(carry, 0), Bridge = max(carry, 0), and A = B − DueBeforeP − Ahead − SaveNow.
- SaveNow follows README §3: each income received this month carries share = SaveM × x ÷ (Rcv + expected repeating pay); a paycheck's share is never more than what is left of it after its own pay period's bills; expected one-off income funds nothing; when no repeating pay is still expected the shares are the whole SaveM. Then SaveNow = min(Σ shares, SaveM + min(L, 0), max(0, B − DueBeforeP − Ahead − max(C, 0) − max(Moved, 0))). Each table gives the shares and the two caps.
- P, H and Ahead follow README §4.2. H is the later of next month's first payday and the first payday after P (with no repeating pay, H = P and Ahead = 0). Ahead is the running total of the pay periods from P to before H, in date order: each period adds its pay and subtracts its bills (no saving share), and Ahead is the deepest the total dips below 0. A later paycheck's spare money covers a still-later gap. Bills dated on a payday belong to that payday's period.
- Bug ids are written audit-id (MR-nn): the audit's id, then the bugs.md number. Some audit B-numbers appear in two areas, so they carry a prefix: **core-B#** = map:core-month, **surf-B#** = map:surfaces-money. Bugs found later have only an MR number.
- All experiments are in `income-examples`/ (shared helper h.mts). Run each one with `node --no-warnings --import /Users/noahduran/FinanceApp/money-pilot/tests/ts-loader.mjs --test <file>` from /Users/noahduran/FinanceApp/money-pilot. All were rerun on 2026-12-16 after the README revision; every "App today" value below was confirmed.
- The list asked for one twice-monthly example covering two cases. It is split in two: E4 covers the 1st and 15th, and E5 covers the 15th and 31st in a short month.

---

### E1. Monthly income
**Setup.**
- Salary $4,000 on the 1st. Dec 1 is ticked.
- Rent $1,500 on Dec 2 (ticked). Phone $60 on autopay, Dec 10. Internet $80 due Dec 20. Car insurance $100 due Dec 28.
- Monthly saving $400.
- Today's amount was spent exactly: $60 a day, Dec 1–15, which is $900.
- Today is Wed Dec 16.

**By hand (target rules).**
| Number | Value | How |
|---|---|---|
| In your bank (B) | $1,540 | 4,000 − 1,500 − 60 − 900 |
| Received | $4,000 | Dec 1 pay |
| Expected | $0 | no more December pay |
| Bills still to pay (Due) | $180 | 80 + 100 |
| Saving this month (SaveM) / saved so far (SaveNow) | $400 / $400 | SaveM = min(400, 4,000). Dec 1 share: 400 × 4,000 ÷ (4,000 + 0) = 400; its period (Dec 1–31) has bills of 1,740, leaving 2,260, so the share stands. No repeating pay is still expected this month, so the shares are the whole SaveM. Caps: SaveM + min(L, 0) = 400; cash 1,540 − 180 − 0 = 1,360. SaveNow = min(400, 400, 1,360) |
| Savings S | $0 | nothing carried, no moves |
| Left to spend this month (L) | $960 | 4,000 − (1,500 + 60 + 80 + 100) − 900 − 400 |
| Next payday (P) | Jan 1 | no later December payday, so look into January (D2) |
| Reserved for bills before payday (DueBeforeP) | $180 | internet + insurance. No January bill falls before Jan 1. Jan 1 is a real payday, so a bill dated Jan 1 would belong to that pay's period, not here; there is none |
| Ahead | $0 | H = Feb 1 (the first payday after P; next month's first payday is Jan 1). Running total: Jan 1–31: +4,000 − January's bills (1,500 + 60 + 80 + 100 = 1,740) = 2,260. It never goes below 0 |
| Safe to spend until payday (A) | $960 | 1,540 − 180 − 0 − 400 |
| Safe to spend today | $60 | 960 ÷ 16 days (Dec 16–31); month and hand share are both 60 |
| Can I afford it, most | $960 | max(0, min(960, 960)) |
| Short | none | |

Check M: B + Exp = 1,540 + 0 = 1,540; L + Due + SaveM + S + C = 960 + 180 + 400 + 0 + 0 = 1,540 ✓.
Check H (P = Jan 1): A + DueBeforeP + Ahead + SaveNow + max(C, 0) + max(Moved, 0) = 960 + 180 + 0 + 400 + 0 + 0 = 1,540 = B ✓.

**App today (ran).** File: `e1_monthly.test.mts`
- These match: planCorrection().appBalance $1,540; monthFigures().left $960; billsStillDue $180; saving $400; today.perDay $60 (month basis, no "until payday"). The code's own check M is off by 0.
- savingsJar total is $400. That is this month's saving, which is fully funded here.
- affordCheck most is **$959.85**.
- The Spent tab's "Left this month" (balanceByEntries) is $1,540.

**Status.** ⚠️ One difference: Can I afford it is $0.15 too low (1¢ for each of the 15 days after today). This is BUG-AFFORD-CENTS, COR-17 (MR-40). README §6, "most = max(0, min(L, A)) exactly", fixes it; it is a plain bug fix (README §8.1), no decision needed. Also, the Spent tab shows $1,540 as "Left this month" while the reminders and the widget's "This month" give L, $960, as what is left this month: surf-B5, core-B12 (MR-19), fixed by D5. The Savings screen total, S + SaveNow = $400, matches (D9). Everything else ✅.

---

### E2. Weekly income
**Setup.**
- You typed your bank balance, $600, on Dec 1.
- Pay $1,200 every Friday. Dec 4 and Dec 11 are ticked. Dec 18 and Dec 25 are still to come. The next one is Jan 1.
- Rent $1,600 on Dec 5 (ticked). Phone $60 on autopay, Dec 10. Car loan $450 due Dec 17. Electric $120 due Dec 22.
- Saving $200.
- Spending: $30 a day Dec 1–3, $0 Dec 4–10 (that week's pay went to rent), $100 a day Dec 11–15. Total $590. These are the amounts the app showed. The target rules would have shown more; see the note under the table.
- Today is Wed Dec 16.

**By hand (target rules).**
| Number | Value | How |
|---|---|---|
| B | $750 | 600 + 2,400 − 1,600 − 60 − 590 |
| Received | $2,400 | Dec 4 + Dec 11 |
| Expected | $2,400 | Dec 18 + Dec 25 |
| Due | $570 | 450 + 120 |
| SaveM / SaveNow | $200 / $50 | SaveM = min(200, 4,800). Each pay's share is 200 × 1,200 ÷ (2,400 + 2,400) = 50. Dec 4 pay: its period (Dec 4–10) has rent 1,600 + phone 60 = 1,660, more than the pay, so nothing is left of it and its share is 0 (bills come before saving). Dec 11 pay: its period (Dec 11–17) has the car loan, 450, leaving 750, so its share stays 50. Σ = 50. Caps: SaveM + min(L, 0) = 200; cash 750 − 450 − 0 = 300. SaveNow = min(50, 200, 300) |
| S | $0 | |
| L | $2,380 | 600 (balance typed) + 4,800 − (1,600 + 60 + 450 + 120) − 590 − 200 |
| P | Dec 18 | |
| DueBeforeP | $450 | car loan on Dec 17 |
| Ahead | $0 | H = Jan 1 (the first payday after P, Dec 25, is earlier). Running total: Dec 18–24: +1,200 − 120 = 1,080; Dec 25–31: +1,200 − 0 = 2,280. It never goes below 0 |
| A | $250 | 750 − 450 − 0 − 50 |
| Safe to spend today | $150 | The run Dec 11–17 began with A = 750 (see the note): $50 carried in whole from Dec 4–10, and 700 shared over 7 days, s = 100. Money left today: 750 − 500 spent = 250. Today = 250 − 100 × 1 day after today = 150 (README §5.3). The month amount is far higher: 2,380 left in the month's run − 95.81 × 15 days = 942.90 (s = 2,970 ÷ 31) |
| Can I afford it, most | $250 | max(0, min(2,380, 250)) |
| Short | none | |

Check M: B + Exp = 750 + 2,400 = 3,150; L + Due + SaveM + S + C = 2,380 + 570 + 200 + 0 + 0 = 3,150 ✓.
Check H: 250 + 450 + 0 + 50 + 0 + 0 = 750 = B ✓.
README §6 check: L − A = Exp − (Due − DueBeforeP − Ahead) − (SaveM − SaveNow) − Bridge + max(−C, 0) = 2,400 − (570 − 450 − 0) − (200 − 50) − 0 + 0 = 2,130 = 2,380 − 250 ✓.
(December has 4 Fridays. January 2027 has 5: the 1st, 8th, 15th, 22nd and 29th. January's plan will count five paychecks.)

Earlier days under the target rules:
- **Dec 1–3.** P = Dec 4, H = Jan 1. Running total from Dec 4: Dec 4–10: 1,200 − 1,660 (rent + phone) = −460; Dec 11–17: +1,200 − 450 → 290; Dec 18–24: +1,080 → 1,370; Dec 25–31: +1,200 → 2,570. The deepest dip is −460, so Ahead = 460. No income yet, so SaveNow = 0, and A = 600 − 0 − 460 − 0 = 140: $46.67 a day, not $30. Dec 3 shows $80; spending $30 leaves $50.
- **Dec 4–10.** The pay arrives. B = 1,710; DueBeforeP = 1,660 (rent and phone, before Dec 11); Ahead = 0; the pay's saving share is 0 (above). A = 1,710 − 1,660 − 0 − 0 = 50. That is the $50 left over, carried in whole; the pay adds nothing spendable. Today shows $50 every day (the app showed $0). Nothing is spent, so $50 carries into Dec 11.
- **Dec 11.** B = 1,250; DueBeforeP = 450; Ahead = 0; SaveNow = 50. A = 1,250 − 450 − 0 − 50 = 750: the $50 carried in, plus 700 shared over Dec 11–17 at s = 100. Today shows $150, and with $100 spent each day it stays $150 through Dec 16.
- Payday never shows less than what the day before left ($50 on Dec 4). The earlier draft's drop to $0 on Dec 4 is gone, because a paycheck that cannot pay its own period's bills funds no saving share (README §3).

**App today (ran).** File: `e2_weekly.test.mts`
- These match: appBalance $750; left $2,380; billsStillDue $570; ahead 0; until Fri Dec 18.
- waiting.inHand is **$200** and waiting.saving **$100**: the code gives the Dec 4 pay its $50 saving share although that pay could not cover its own week's bills. today.perDay is **$100** (hand basis).
- waiting.dueFirst is $510. That is the car loan plus the $60 phone already taken by autopay. The code also leaves that phone payment out of "paid", so the net is the same.
- affordCheck most is **$199.98**.
- The Savings screen shows **$200**.
- Spent tab $750.

**Status.** ⚠️ Three differences:
- Safe until payday is $50 too low ($200 vs $250) and the saving held now is $100 vs $50, so Today is $50 too low ($100 vs $150). The code holds a saving share for a paycheck that could not pay its own period's bills. Bills come before saving (README §3): MR-57, fixed with D9. Since Dec 4 the app has also shown less than the target every day (the note above).
- Can I afford it is $50.02 too low ($199.98 vs $250): $50 from the saving share above (MR-57) and $0.02 from BUG-AFFORD-CENTS (MR-40; plain bug fix, README §6).
- The Savings screen shows the whole month's $200 saving, but the target total is S + SaveNow = 0 + 50 = $50: only $50 is funded by pay received so far that could spare it. SB1 (MR-02), fixed by D9.

L and B ✅.

---

### E3. Biweekly income (rent bigger than one paycheck)
**Setup.**
- You typed your balance, $260, on Dec 1.
- Pay $1,500 every other Friday. Dec 4 is ticked. Dec 18 is still to come. The next one is Jan 1.
- Rent $1,700 on Dec 20 (more than one paycheck). Phone $60 on autopay, Dec 10. Car insurance $60 due Dec 17.
- Saving $200.
- Spending: $40 a day Dec 1–15, which is $600. This is what the app showed every day, and the target shows the same. On Dec 1–3: P = Dec 4, H = Jan 1, and the running total from Dec 4 never dips (Dec 4–17: 1,500 − 120 = 1,380; Dec 18–31: −200, leaving 1,180), so Ahead = 0 and A = 260, which is 86.67 a day. The month share, 1,240 ÷ 31 = 40, is lower. From Dec 4 the month share stays the lower one.
- Today is Wed Dec 16.

**By hand (target rules).**
| Number | Value | How |
|---|---|---|
| B | $1,100 | 260 + 1,500 − 60 − 600 |
| Received / Expected | $1,500 / $1,500 | Dec 4 / Dec 18 |
| Due | $1,760 | 1,700 + 60 |
| SaveM / SaveNow | $200 / $100 | SaveM = min(200, 3,000). Dec 4 share: 200 × 1,500 ÷ (1,500 + 1,500) = 100; its period (Dec 4–17) has bills of 120, leaving 1,380, so it stands. Caps: SaveM + min(L, 0) = 200; cash 1,100 − 60 − 200 = 840. SaveNow = min(100, 200, 840) |
| L | $640 | 260 + 3,000 − (1,700 + 60 + 60) − 600 − 200 |
| P | Dec 18 | |
| DueBeforeP | $60 | insurance on Dec 17 |
| Ahead | $200 | H = Jan 1 (next month's first payday, and also the first payday after P). Running total: Dec 18–31: 1,500 − rent 1,700 = −200. The deepest dip is 200. No saving share is subtracted (README §4.2) |
| A | $740 | 1,100 − 60 − 200 − 100. A is $100 above L: the Dec 18 paycheck's $100 saving share is not held from cash; the month plan (L) still keeps the whole $200 saving |
| Safe to spend today | $40 | the lower of the month share (640 ÷ 16 = 40) and the hand amount ($740 left for Dec 16–17, so at least $370 today) |
| Can I afford it, most | $640 | max(0, min(640, 740)) |

Check M: B + Exp = 1,100 + 1,500 = 2,600; L + Due + SaveM + S + C = 640 + 1,760 + 200 + 0 + 0 = 2,600 ✓.
Check H: 740 + 60 + 200 + 100 + 0 + 0 = 1,100 = B ✓.
README §6 check: L − A = Exp − (Due − DueBeforeP − Ahead) − (SaveM − SaveNow) − Bridge + max(−C, 0) = 1,500 − (1,760 − 60 − 200) − (200 − 100) − 0 + 0 = −100 = 640 − 740 ✓.

**App today (ran).** File: `e3_biweekly.test.mts`
- These match: left $640; perDay $40 (month basis); appBalance $1,100; Due $1,760; How Today's total $640 (month basis, the lower figure).
- inHand is $640 until Dec 18.
- cashInHand gives ahead $200 and aheadKept $300. waiting.saving is $200. So the code reserves $200 for "ahead" plus $200 for saving: it holds the Dec 18 paycheck's $100 saving share from cash now.
- affordCheck most is **$639.85**.
- The Savings screen shows **$200**.

**Status.** ⚠️ Three differences:
- Can I afford it is $0.15 too low (BUG-AFFORD-CENTS (MR-40); plain bug fix, README §6).
- Safe until payday is $100 too low ($640 vs $740), and "Saving" in the until-payday breakdown is $200 vs $100. The code holds a saving share for a later paycheck that cannot pay its own bills; bills come before saving (README §3, §4.2). This is MR-57, fixed with D9. Today and Can I afford it are not affected, because L ($640) is the lower figure.
- The Savings screen shows $200; the target total is S + SaveNow = $100 (SB1 (MR-02); D9).

Everything else ✅.

---

### E4. Twice-monthly income (1st and 15th)
**Setup.**
- Pay $2,500 on the 1st and the 15th. Dec 1 is ticked. Dec 15 is still to come.
- Rent $1,400 on Dec 3 (ticked). Phone $80 on autopay, Dec 8. Car loan $400 due Dec 12. Internet $90 due Dec 20.
- Saving $400.
- Today's amount was spent exactly: $30 a day Dec 1–9, which is $270.
- Today is Thu Dec 10.

**By hand (target rules).**
| Number | Value | How |
|---|---|---|
| B | $750 | 2,500 − 1,400 − 80 − 270 |
| Received / Expected | $2,500 / $2,500 | |
| Due | $490 | 400 + 90 |
| SaveM / SaveNow | $400 / $200 | SaveM = min(400, 5,000). Dec 1 share: 400 × 2,500 ÷ (2,500 + 2,500) = 200; its period (Dec 1–14) has bills of 1,400 + 80 + 400 = 1,880, leaving 620, so it stands. Caps: SaveM + min(L, 0) = 400; cash 750 − 400 − 0 = 350. SaveNow = min(200, 400, 350) |
| L | $2,360 | 5,000 − (1,400 + 80 + 400 + 90 = 1,970) − 270 − 400 |
| P | Dec 15 | |
| DueBeforeP | $400 | car loan on Dec 12 |
| Ahead | $0 | H = Jan 1 (next month's first payday, and also the first payday after P). Running total: Dec 15–31: 2,500 − 90 = 2,410 |
| A | $150 | 750 − 400 − 0 − 200 |
| Safe to spend today | $30 | 150 ÷ 5 days (Dec 10–14). The run began Dec 1 with A = 2,500 − 1,880 − 200 = 420, which is 30 a day over 14 days |
| Can I afford it, most | $150 | max(0, min(2,360, 150)) |

Check M: B + Exp = 750 + 2,500 = 3,250; L + Due + SaveM + S + C = 2,360 + 490 + 400 + 0 + 0 = 3,250 ✓.
Check H: 150 + 400 + 0 + 200 + 0 + 0 = 750 = B ✓.

**App today (ran).** File: `e4_semimonthly.test.mts`
- These match: occurrencesForMonth gives 2026-12-01 and 2026-12-15; appBalance $750; left $2,360; inHand $150 until Dec 15; perDay $30 (hand basis); waiting.saving $200.
- affordCheck most is **$149.95**.
- The Savings screen shows **$400**.

**Status.** ⚠️ Two differences:
- Can I afford it is $0.05 too low (BUG-AFFORD-CENTS (MR-40); plain bug fix, README §6).
- The Savings screen shows $400, but the target total is S + SaveNow = $200 (SB1 (MR-02); fixed by D9).

Everything else ✅.

---

### E5. Twice-monthly income (15th and 31st) in a short month
**Setup.**
- February 2027. On Feb 1 you ticked rent ($1,450, due on the 1st) and then typed your balance, $980.
- Pay $2,000 on the 15th and the 31st. In February the "31st" falls on the last day, Feb 28. Feb 15 is ticked, and Feb 28 was ticked this morning. The next pay is Mar 15.
- Phone $80 on autopay, Feb 20. Saving $200.
- Today's amount was spent exactly: $70 a day Feb 1–14 and $140 a day Feb 15–27. Total $2,800.
- March rent, $1,450, is due tomorrow (Mar 1).
- Today is Sun Feb 28, just after ticking pay.

**By hand (target rules).**
| Number | Value | How |
|---|---|---|
| B | $2,100 | 980 + 2,000 + 2,000 − 80 − 2,800 |
| Received / Expected | $4,000 / $0 | |
| Due (February) | $0 | |
| SaveM / SaveNow | $200 / $200 | SaveM = min(200, 4,000). Feb 15 share 100; its period (Feb 15–27) has the phone, 80, leaving 1,920. Feb 28 share 100; its period (Feb 28–Mar 14) has March rent, 1,450, leaving 550. No repeating pay is still expected in February, so the shares are the whole SaveM, 200 × 4,000 ÷ (4,000 + 0). Caps: SaveM + min(L, 0) = 200; cash 2,100 − 1,450 − 0 = 650. SaveNow = min(200, 200, 650) |
| L | $1,900 | 980 (balance typed after rent) + 4,000 − 80 − 2,800 − 200 |
| P | Mar 15 | no later February payday, so look into March (D2) |
| DueBeforeP | $1,450 | March rent on Mar 1 |
| Ahead | $0 | H = Mar 31 (the first payday after P; next month's first payday is Mar 15). Running total: Mar 15–30: 2,000 − 80 (Mar 20 phone) = 1,920 |
| A | $450 | 2,100 − 1,450 − 0 − 200 |
| Safe to spend today | $30 | The Feb 28 pay was ticked on its due day, so the previous run ended at the end of Feb 27 (README §5.2 rule 6); it was spent exactly, so nothing carries in. The new run is Feb 28–Mar 14: 450 ÷ 15 days = 30. The month share is higher (the last day of the month gets all of L, 1,900) |
| Can I afford it, most | $450 | max(0, min(1,900, 450)) |

Check M (February): B + Exp = 2,100 + 0 = 2,100; L + Due + SaveM + S + C = 1,900 + 0 + 200 + 0 + 0 = 2,100 ✓.
Check H: 450 + 1,450 + 0 + 200 + 0 + 0 = 2,100 = B ✓.
Dates: the 15th/31st pair gives 24 paydays in 2027. The second date falls on Jan 31, Feb 28, Mar 31, Apr 30, and so on. The code's dates are correct.
Earlier days check:
- Feb 1: P = Feb 15, H = Mar 15. Running total: Feb 15–27: 2,000 − 80 = 1,920; Feb 28–Mar 14: +2,000 − 1,450 → 2,470. No dip, so Ahead = 0. A = 980 − 0 − 0 − 0 = 980 ÷ 14 = 70 (the month share, 4,700 ÷ 28 = 167.86, is higher).
- Feb 15: B = 2,000, P = Feb 28, H = Mar 15, Ahead = 0 (Feb 28–Mar 14: 550). SaveNow = 200 × 2,000 ÷ (2,000 + 2,000) = 100. A = 2,000 − 80 − 0 − 100 = 1,820 ÷ 13 = 140.
- The target agrees with the amounts spent.

**App today (ran).** File: `e5_semi_short.test.mts`
- Feb 28: today.perDay is **$1,900** (month basis; the run is Feb 28 only). There is no "until payday" figure. affordCheck most is **$1,900**. left $1,900; appBalance $2,100.
- If that $1,900 is spent on Feb 28, then on Mar 1: appBalance $200, rent $1,450 due, waiting.inHand $0 and **short $1,250** until Mar 15.
- On Mar 1 the jar shows $400: February's leftover of $200, plus March's $200 saving, which no March pay has funded yet.

**Status.** ⚠️ Two differences, plus one match:
- Today is $1,870 too high ($1,900 vs $30), and Can I afford it is $1,450 too high ($1,900 vs $450). Pay on the last day of the month is handed out in one day while rent is due the next morning. This is core-B3, BUG-XMONTH, INC-5 (MR-04), fixed by **D2**. Short months make this worse, because the "31st" can fall on the 28th.
- The jar on Mar 1 counts a saving no pay has funded yet. The target total is S + SaveNow = 200 + 0 = $200 (SB1 (MR-02); D9).
- Payday dates ✅.

---

### E6. Irregular income (no repeating pay, one-off gigs)
**Setup.**
- You typed your balance, $650, on Dec 1. There is no repeating pay.
- Gigs: $1,000 on Dec 1 and $600 on Dec 12, each typed on its date when it arrived. Income typed on or after its date counts as confirmed, so both are received (README §2.3).
- Rent $900 due Dec 20. Phone $30 on autopay, Dec 8. Saving $100.
- Today's amount was spent exactly: $20 a day Dec 1–11 and $50 a day Dec 12–15 (the Dec 12 gig is new money shared over Dec 12–31, adding $30 a day). Total $420.
- On Dec 16 at 9:00 you enter a promised $400 gig dated Dec 22. It was entered ahead of its date, so it waits for a tick, also after its date.
- Today is Dec 16, 10:00.

**By hand (target rules).**
| Number | Value | How |
|---|---|---|
| B | $1,800 | 650 + 1,600 − 30 − 420 |
| Received | $1,600 | gigs typed on their date |
| Expected | $400 | one-off income entered ahead, not yet ticked |
| Due | $900 | rent |
| SaveM / SaveNow | $100 / $100 | SaveM = min(100, 2,000). Shares: 100 × 1,000 ÷ 1,600 = 62.50 and 100 × 600 ÷ 1,600 = 37.50 (Rcv 1,600 + expected repeating pay 0). The promised gig funds nothing until it arrives (README §3, D9). No repeating pay is expected, so the shares are the whole SaveM, 100. Caps: SaveM + min(L, 0) = 100; cash 1,800 − 900 − 0 = 900. SaveNow = min(100, 100, 900) |
| L | $1,200 | 650 + 1,600 + 400 − 930 − 420 − 100 (it was $800 before the promised gig was entered) |
| P | Jan 1 | no repeating pay, so the first day of next month (D2). Only repeating pay sets P; the gig never does (MR-56) |
| DueBeforeP | $900 | rent. P is not a real payday, so bills dated Jan 1 would count too; there are none |
| Ahead | $0 | no repeating pay, so H = P and Ahead = 0 |
| A | $800 | 1,800 − 900 − 0 − 100 |
| Safe to spend today | $50 | month share: the $800 that does not depend on the gig ÷ 16 = 50 (the promised $400 is new money, shared only from the day it is confirmed: README §5.2 rule 5, D1). Hand share: 800 ÷ 16 = 50 |
| Can I afford it, most | $800 | max(0, min(1,200, 800)) |
| Dec 23, gig never paid, entry left alone (rent ticked Dec 20, nothing else spent) | B $900; Expected $400; L $1,200; A $800; Today $400; most $800 | The gig was entered ahead and never ticked, so it stays Expected and never enters B (D1). A = 900 − 0 − 0 − 100. Today: 800 left in the run − 50 × 8 days after today (Dec 24–31) = 400, which is the 8 days Dec 16–23 at 50 with nothing spent |

Check M: B + Exp = 1,800 + 400 = 2,200; L + Due + SaveM + S + C = 1,200 + 900 + 100 + 0 + 0 = 2,200 ✓.
Check H: 800 + 900 + 0 + 100 + 0 + 0 = 1,800 = B ✓.
README §6 check: L − A = 400 − (900 − 900 − 0) − (100 − 100) − 0 + 0 = 400 = 1,200 − 800 ✓.
Dec 23: M: 900 + 400 = 1,300 = 1,200 + 0 + 100 + 0 + 0 ✓. H: 800 + 0 + 0 + 100 + 0 + 0 = 900 ✓.

**App today (ran).** File: `e6_irregular.test.mts`
- These match: appBalance $1,800; left $1,200 ($800 before the entry); saving $100; perDay $50.
- waiting.saving is $80 and waiting.inHand is $820.
- waiting.until is **Tue Dec 22**: the code treats the promised gig as a payday (dueFirst $930).
- How Today's total is **$1,200** (month basis, L), above the $820 the code itself has until Dec 22.
- affordCheck most is **$799.85**. Spending more than $800 today would leave nothing for Dec 17–21, before the gig's day.
- On Dec 23, if the gig never paid and the entry was left alone (rent ticked Dec 20, nothing else spent): appBalance is **$1,300** while the real bank holds $900. L is still $1,200, Today is **$480** and affordCheck most is **$1,199.91**.

**Status.** ⚠️ Five differences:
- The payday is wrong. The code counts the promised gig as a payday and shows "until Dec 22"; the target is Jan 1 (README §4.2: only repeating pay sets P). This is MR-56, a plain bug fix.
- Safe until payday is $20 too high ($820 vs $800), and saving held now is $80 vs $100: the code lets the promised gig fund part of the saving. README §3 (expected one-off income funds no saving, D9) fixes it. bugs.md has no row for this yet.
- How Today's total shows L ($1,200) while the money until payday is lower ($800 target): MR-65, fixed by D4 (show A whenever A < L).
- Can I afford it is $0.15 too low ($799.85 vs $800; BUG-AFFORD-CENTS (MR-40); plain bug fix, README §6).
- On Dec 23 the app's bank is $400 too high ($1,300 vs $900), Today is $80 too high ($480 vs $400), and Can I afford it is $399.91 too high ($1,199.91 vs $800). The code counts one-off income entered ahead as received on its date without a tick. Fixed by **D1** (one-off income entered ahead of its date waits for a tick; while unticked it stays Expected). bugs.md has no row for this yet.

---

### E7. Multiple income sources (two jobs on different schedules)
**Setup.**
- You typed your balance, $90, on Dec 1.
- Job A pays $1,500 every other Friday. Dec 4 is ticked, Dec 18 is still to come, and the next one is Jan 1.
- Job B pays $1,000 monthly on the 24th.
- Rent $1,000 on Dec 5 (ticked). Phone $70 on autopay, Dec 10. Car loan $300 due Dec 21. Utilities $150 due Dec 28.
- Saving $400.
- Today's amount was spent exactly: $30 a day Dec 1–3 and $20 a day Dec 4–15. Total $330.
- Today is Wed Dec 16.

**By hand (target rules).**
| Number | Value | How |
|---|---|---|
| B | $190 | 90 + 1,500 − 1,000 − 70 − 330 |
| Received | $1,500 | Job A, Dec 4 |
| Expected | $2,500 | Job A Dec 18 (1,500) + Job B Dec 24 (1,000) |
| Due | $450 | 300 + 150 |
| SaveM / SaveNow | $400 / $150 | SaveM = min(400, 4,000). Dec 4 share: 400 × 1,500 ÷ (1,500 + 2,500) = 150; its period (Dec 4–17) has rent 1,000 + phone 70 = 1,070, leaving 430, so it stands. Caps: SaveM + min(L, 0) = 400; cash 190 − 0 − 0 = 190. SaveNow = min(150, 400, 190) |
| L | $1,840 | 90 + 4,000 − (1,000 + 70 + 300 + 150) − 330 − 400 |
| P | Dec 18 | the nearest payday of either job |
| DueBeforeP | $0 | |
| Ahead | $0 | H = Jan 1 (next month's first payday; the first payday after P is Dec 24). Running total: Dec 18–23 (Job A): 1,500 − 300 = 1,200; Dec 24–31 (Job B): +1,000 − 150 → 2,050. It never goes below 0 |
| A | $40 | 190 − 0 − 0 − 150 |
| Safe to spend today | $20 | 40 ÷ 2 days |
| Can I afford it, most | $40 | max(0, min(1,840, 40)) |

Check M: B + Exp = 190 + 2,500 = 2,690; L + Due + SaveM + S + C = 1,840 + 450 + 400 + 0 + 0 = 2,690 ✓.
Check H: 40 + 0 + 0 + 150 + 0 + 0 = 190 = B ✓.
Earlier days check: Dec 1, P = Dec 4, H = Jan 1, the running total from Dec 4 never dips (430, then 1,630, then 2,480), so A = 90 ÷ 3 = 30; Dec 4, A = 1,500 − 1,070 − 0 − 150 = 280 ÷ 14 = 20. The target agrees with the amounts spent.

**App today (ran).** File: `e7_two_jobs.test.mts`
- These match: appBalance $190; left $1,840; expected $2,500; inHand $40 until Dec 18; waiting.saving $150; perDay $20 (hand basis); ahead 0.
- affordCheck most is **$39.98**.
- The Savings screen shows **$400**.

**Status.** ⚠️ Two differences:
- Can I afford it is $0.02 too low (BUG-AFFORD-CENTS (MR-40); plain bug fix, README §6).
- The Savings screen shows $400; the target total is S + SaveNow = $150 (SB1 (MR-02); D9).

Everything else ✅. (Related risk, not shown here: if both jobs paid the same amount and you logged one without a name, it would count twice. That is INC-9 (MR-31); D10 matches payments by name.)

---

### E8. Late paycheck (due Dec 15, still not ticked on Dec 17, rent due Dec 20)
**Setup.**
- Pay $2,000 every other Tuesday. Dec 1 is ticked. **Dec 15 is not ticked.** Dec 29 is still to come, and the next one is Jan 12.
- Phone $60 on autopay, Dec 10. Rent $1,200 due Dec 20. Internet $80 due Dec 26.
- Saving $300.
- Everyday spending: $160 on Dec 5 and $160 on Dec 12, which is $320. Nothing is spent Dec 13–17.
- Today is Thu Dec 17. The pay is 2 days late.

**By hand (target rules).**
| Number | Value | How |
|---|---|---|
| B | $1,620 | 2,000 − 60 − 320 |
| Received | $2,000 | |
| Expected | $4,000 | 2,000 late (Dec 15) + 2,000 (Dec 29) |
| Due | $1,280 | 1,200 + 80 |
| SaveM / SaveNow | $300 / $100 | SaveM = min(300, 6,000). Dec 1 share: 300 × 2,000 ÷ (2,000 + 4,000) = 100. Even with every December bill before Dec 29 in its period (60 + 1,200 + 80 = 1,340), the Dec 1 pay has 660 left, so it stands. The late pay's share is not held from cash. Caps: SaveM + min(L, 0) = 300; cash 1,620 − 1,280 − 0 = 340. SaveNow = min(100, 300, 340) |
| L | $4,040 | 6,000 − 1,340 − 320 − 300. This is the plan, and it still counts the late pay (README §4.1) |
| P | Dec 29 | late pay never sets P (D1) |
| DueBeforeP | $1,280 | rent Dec 20 + internet Dec 26 |
| Ahead | $0 | H = Jan 12 (next month's first payday, and also the first payday after P). Running total: Dec 29–Jan 11: 2,000 − 60 (Jan 10 phone) = 1,940 |
| A | $240 | 1,620 − 1,280 − 0 − 100 |
| Safe to spend today | $51.43 | On Dec 15, D1 moved P to Dec 29 (the pay was due that day and not ticked), so the money in hand, $240, was spread again evenly over Dec 15–28 (README §5.2 rule 7): s = 240 ÷ 14 = 17.142857. Nothing was spent Dec 15–16, so 240 is still left. Today = round(240 − 17.142857 × 11 days after today) = round(51.428571) = 51.43 (README §5.3) |
| Can I afford it, most | $240 | max(0, min(4,040, 240)) |
| Dec 15 (due today, not yet ticked) | A $240; today $17.14 | D1: pay due today and not ticked never sets P, so P = Dec 29 on Dec 15 too. Today = round(240 − 17.142857 × 13) = 17.14; the last day of the run gets what is left (README §5.3) |

Check M: B + Exp = 1,620 + 4,000 = 5,620; L + Due + SaveM + S + C = 4,040 + 1,280 + 300 + 0 + 0 = 5,620 ✓.
Check H: 240 + 1,280 + 0 + 100 + 0 + 0 = 1,620 = B ✓.
README §6 check: L − A = 4,000 − (1,280 − 1,280 − 0) − (300 − 100) − 0 + 0 = 3,800 = 4,040 − 240 ✓.

**App today (ran).** File: `e8_e9_late_missing.test.mts`
- Dec 17: waiting.until is **Fri Dec 18** ("tomorrow") and late is true. inHand is **$1,520**, today.perDay **$1,520** (hand basis), affordCheck most **$1,520**. dueFirst is only the already-paid phone ($60): the rent is not reserved. L $4,040 and appBalance $1,620 match.
- Dec 15: the same $1,520, until Wed Dec 16.
- If the $1,520 is spent on Dec 17 and the pay still has not come, then on Dec 20: appBalance $100, rent $1,200 due, **short $1,100**. Payday still shows as "tomorrow" (Dec 21).

**Status.** ⚠️ Safe until payday and Can I afford it are each $1,280 too high ($1,520 vs $240). Today is $1,468.57 too high on Dec 17 ($1,520 vs $51.43) and $1,502.86 too high on Dec 15 ($1,520 vs $17.14). The late pay is assumed to arrive tomorrow and to cover the rent. This is INC-1, BUG-LATE, COR-11, core-B2, surf-B4 (MR-03), fixed by **D1**. L and B ✅.

---

### E9. Missing paycheck (never arrives, skipped at month end)
**Setup.**
- This continues E8. The Dec 15 pay never arrives.
- Dec 17–28: you spent $20 a day, which is $240: the whole $240 of the Dec 15–28 run, so nothing is left over into Dec 29. Rent was ticked Dec 20 and internet Dec 26.
- Dec 29: pay ticked on its day. You spent $70 on Dec 29 and $70 on Dec 30.
- Dec 31, 10:00: read the numbers, then skip the Dec 15 pay ("didn't come") and read them again.
- Then Jan 1, 2027.

**By hand (target rules).**
| Number | Value | How |
|---|---|---|
| B (Dec 31) | $1,960 | 4,000 − (60 + 1,200 + 80) − (320 + 240 + 140) |
| Received | $4,000 | |
| Expected: before / after skip | $2,000 / $0 | the late Dec 15 pay |
| Due | $0 | |
| SaveM; SaveNow before / after | $300; $200 / $300 | Before: Dec 1 share 100 and Dec 29 share 300 × 2,000 ÷ 6,000 = 100 (its period, Dec 29–Jan 11, has the Jan 10 phone, 60, leaving 1,940), Σ = 200. After the skip no repeating pay is still expected, so the shares are the whole SaveM: 300 × 4,000 ÷ 4,000. Caps both times: SaveM + min(L, 0) = 300; cash 1,960 − 60 − 0 = 1,900 |
| L: before / after skip | $3,660 / $1,660 | 6,000 or 4,000, minus 1,340 bills, 700 spent and 300 saving |
| P | Jan 12 | late pay never sets P (D1); look into January (D2) |
| DueBeforeP | $60 | Jan 10 phone (autopay, not yet taken) |
| Ahead | $0 | H = Jan 26 (the first payday after P; next month's first payday is Jan 12). Running total: Jan 12–25: 2,000 − 1,200 (Jan 20 rent) = 800 |
| A: before / after skip | $1,700 / $1,600 | 1,960 − 60 − 0 − 200, then 1,960 − 60 − 0 − 300 |
| Safe to spend today: before / after | $254.29 / $154.29 | The Dec 29 pay was ticked on its due day, so the run Dec 15–28 ended at the end of Dec 28 with nothing left. The run Dec 29–Jan 11 (14 days) started with A = 2,100 − 60 − 0 − 200 = 1,840, s = 131.428571. Dec 31: 1,840 − 140 spent = 1,700 left; today = round(1,700 − 131.428571 × 11) = 254.29 (122.86 of it is rollover). The skip raises SaveNow by 100, so A drops by 100; the drop comes off rollover first (README §5.2 rule 4): 254.29 − 100 = 154.29 |
| Can I afford it, most: before / after | $1,700 / $1,600 | max(0, min(L, A)) |
| Jan 1: carried / Savings S | $1,960 / $1,960 | carry = 4,000 − 1,340 − 700. The missing pay is not counted, skipped or not (D12). S = max(carry, 0) + Moved = 1,960 + 0 |
| Jan 1: B, Expected, Due | $1,960; $4,000; $1,340 | Jan 12 + Jan 26 pay; phone 60, rent 1,200, internet 80 |
| Jan 1: SaveM / SaveNow | $300 / $0 | min(300, 4,000); no January pay received yet, so there are no shares |
| Jan 1: L | $2,360 | 4,000 − 1,340 − 300 (Behind = 0) |
| Jan 1: Bridge | $1,960 | max(carry, 0) + min(Moved, 0) = 1,960 + 0. December's leftover is lent until Jan 12 (D3) |
| Jan 1: A | $1,900 | B − DueBeforeP − Ahead − SaveNow − max(C, 0) − max(Moved, 0) = 1,960 − 60 − 0 − 0 − 0 − 0. Ahead: H = Feb 9 (next month's first payday; the first payday after P is Jan 26). Running total: Jan 12–25: 2,000 − 1,200 = 800; Jan 26–Feb 8: +2,000 − 80 (the Jan 26 internet bill is on a payday, so it belongs to that period) → 2,720. It never goes below 0 |
| Jan 1: Safe today / most | $76.13 / $1,900 | On the 1st both shares are recalculated (README §5.2 rule 8): month 2,360 ÷ 31 = 76.13; hand, from A including the Bridge, 1,900 ÷ 11 days (Jan 1–11) = 172.73. The lower is 76.13. most = max(0, min(2,360, 1,900)) |
| Jan 1: Savings screen total | $1,960 | S + SaveNow = 1,960 + 0 (D9). With D3 the screen also shows "Lent until Jan 12: $1,960" |
| Year, December | money in $4,000, left over $1,960 | pay that never came is not income (D12) |

Check M on Dec 31: before the skip, B + Exp = 1,960 + 2,000 = 3,960 = 3,660 + 0 + 300 + 0 + 0 ✓; after it, 1,960 + 0 = 1,660 + 0 + 300 + 0 + 0 = 1,960 ✓.
Check H on Dec 31: before the skip, 1,700 + 60 + 0 + 200 + 0 + 0 = 1,960 ✓; after it, 1,600 + 60 + 0 + 300 + 0 + 0 = 1,960 ✓.
Jan 1: M: 1,960 + 4,000 = 5,960 = 2,360 + 1,340 + 300 + 1,960 + 0 ✓. H: A + DueBeforeP + Ahead + SaveNow + max(C, 0) + max(Moved, 0) = 1,900 + 60 + 0 + 0 + 0 + 0 = 1,960 ✓.
README §6 check on Jan 1: L − A = Exp − (Due − DueBeforeP − Ahead) − (SaveM − SaveNow) − Bridge + max(−C, 0) = 4,000 − (1,340 − 60 − 0) − (300 − 0) − 1,960 + 0 = 460 = 2,360 − 1,900 ✓.

**App today (ran).** File: `e8_e9_late_missing.test.mts`
- Dec 31, not skipped: until **Fri Jan 1**, late true, inHand **$1,760**, perDay **$1,760**, most $1,760, L $3,660.
- Dec 31, skipped: no until-payday figure, perDay **$1,660** (all of L on the last day), most $1,660, L $1,660.
- Jan 1: carryInto $1,960 whether skipped or not ✅; inHand $1,900 ✅; perDay $76.13 ✅; L $2,360 ✅; most **$1,899.89**.
- The jar on Jan 1 shows **$2,260**: $1,960 plus January's $300, which no January pay has funded yet.
- Year, December, if the pay was not skipped: money in **$6,000**, left over **$3,960**. If skipped: $4,000 and $1,960.

**Status.** ⚠️ Five differences:
- On Dec 31 the code hands out almost all the cash in one day: $1,760 (or $1,660 after the skip) against a target of $254.29 (or $154.29). Late pay is treated as arriving tomorrow (BUG-LATE (MR-03), D1), and the month's end is a hard stop (BUG-XMONTH, core-B3 (MR-04), D2).
- Safe until payday is $60 too high ($1,760 vs $1,700) because the Jan 10 bill is not reserved (MR-04, D2).
- Year shows $2,000 of pay that never came unless you skip it (surf-B3 (MR-17), fixed by D12).
- The Jan 1 jar shows $2,260; the target total is S + SaveNow = $1,960 (SB1 (MR-02), D9).
- Can I afford it on Jan 1 is $0.11 too low (BUG-AFFORD-CENTS (MR-40); plain bug fix, README §6).

Carry and the month plan after the skip ✅. On Dec 31, before the skip, Left to spend this month (L) is still $3,660 while the bank holds $1,960; it shows on the surfaces that carry L (How Today's month total, the widget's "This month", the reminders). The target rules do the same: README §4.1 keeps late pay in L until the month ends (D12 drops it then) and never presents L as money available while Expected > 0. With D4, How Today's total shows A ($1,700) instead, because A < L.


---

## Worked examples E20–E29: cards, bill payments, refunds, savings jar, shared budgets

**Experiment for all of these:** `e20.test.mts`. The helpers are in `h.mts` and the raw output is in `run.txt`. The same test was run again on 2026-12-16 from `card-savings`/` and gave the same output, line for line (`run.txt`). Every test first calls `setIncomeConfirmedFrom(null)`, so pay counts as received on its day. E29 then switches to confirm mode, where pay waits for a tick. All dates are passed in explicitly. The app values come from `monthFigures` (L = `.left`, A = `.today.waiting.inHand`, Short = `.today.waiting.short`, today = `.today.left`, SaveM = `.saving`, SaveNow = `.today.waiting.saving`), `planCorrection().appBalance` (B), `cardOwed()` (C), `billsStillDue()` (Due), `affordCheck(price 100,000).most`, `balanceByEntries` (the Spent tab's "Left this month") and `savingsJar().total` (the Savings screen, called the way SavingsScreen calls it).

Bug numbers (MR-xx) are those in [bugs.md](bugs.md). Formulas and decisions (D1–D18) are those in the [README](README.md). Moved = moves into savings − take-outs since the last Reset savings (README §3).

### Shared setup for E20–E29 (the "base budget")
- Today is Wed Dec 16, 2026 (evening). The budget was in use before December, so the daily count starts Dec 1. Earlier months left nothing over (carry 0) unless an example says so.
- Pay 2,000 repeats monthly on Dec 1 and has arrived. Pay 2 is 2,000 on Dec 21 and is expected. Pay 2 is repeating pay dated later, so it is not late and P = Dec 21 (README §4.2: only repeating pay sets P). The payday run is Dec 1–20 (20 days).
- The horizon H (D2) is the later of next month's first payday (Jan 1) and the first payday after P (also Jan 1): H = Jan 1. So the only pay period from P to before H is Dec 21–31.
- Phone bill 80 is due Dec 18 (before payday), not autopay, so it is in DueBeforeP. Rent 1,200 is due Dec 26, in the Dec 21–31 period. No bill falls on a payday.
- **Ahead** (README §4.2, the running total to H): start at 0; the Dec 21–31 period adds Pay 2 and takes off its bills: 0 + 2,000 − 1,200 = 800. The total never dips below 0, so Ahead = 0.
- The monthly saving goal is 240. SaveM = min(240, 4,000) = 240.
- **SaveNow** (README §3): Pay 1's share = SaveM × 2,000 ÷ (Rcv 2,000 + expected repeating pay 2,000) = 120. Pay 1 has 2,000 − 80 = 1,920 left after its own period's bills (Dec 1–20: phone 80), which is more than 120, so the share stands. SaveNow = round(min(120, SaveM + min(L, 0), max(0, B − DueBeforeP − Ahead − max(C, 0) − max(Moved, 0)))) = round(min(120, 240 + 0, max(0, 1,400 − 80 − 0 − 0 − 0))) = min(120, 240, 1,320) = **120**. Each example below re-checks the third cap; it only binds in the E24 "short" variant.
- Groceries cost 600 (debit) on Dec 10.
- **Base numbers:**
  - B = 2,000 − 600 = 1,400
  - Received = 2,000 and Expected = 2,000
  - Due = 80 + 1,200 = 1,280, of which DueBeforeP = 80
  - Moved = 0, S = max(0, 0) + 0 = 0, Bridge = max(0, 0) + min(0, 0) = 0
  - L = 4,000 − 600 − 1,280 − 240 = **1,880**
  - A = B − DueBeforeP − Ahead − SaveNow − max(C, 0) − max(Moved, 0) = 1,400 − 80 − 0 − 120 − 0 − 0 = **1,200**
  - Check M: B + Exp = 1,400 + 2,000 = 3,400; L + Due + SaveM + S + C = 1,880 + 1,280 + 240 + 0 + 0 = 3,400 ✓.
  - Check H: A + DueBeforeP + Ahead + SaveNow + max(C, 0) + max(Moved, 0) = 1,200 + 80 + 0 + 120 + 0 + 0 = 1,400 = B ✓.
  - L − A (README §6): Exp − (Due − DueBeforeP − Ahead) − (SaveM − SaveNow) − Bridge + max(−C, 0) = 2,000 − (1,280 − 80 − 0) − (240 − 120) − 0 + 0 = 680 = 1,880 − 1,200 ✓.
  - Savings screen (D9): S + SaveNow = 0 + 120 = **120**, with "This month: 120 of 240".
- **How "Safe to spend today" is worked out in these examples** (README §5, rounding as in §5.3). Money not spent on a day rolls into the next day in full. Each run has an exact daily share `s`, not rounded, set when the run starts or is re-spread. Today's amount = (money left in the run − s × days after today), rounded half away from zero to the cent. "Money left in the run" is the run's money minus what was spent or moved to savings before today. The last day of a run gets exactly what is left. While no day has run over its share:
  - **Month plan:** the run is Dec 1–31, with (L + everyday spending already done this month, before today) = 1,880 + 600 = 2,480. So s = 2,480 ÷ 31 = 80. Money left in the run = 2,480 − 600 = 1,880. There are 15 days after today (Dec 17–31), so today's amount = 1,880 − 80 × 15 = 1,880 − 1,200 = **680**.
  - **Payday run:** the run is Dec 1–20, with (A + spending since payday) = 1,200 + 600 = 1,800. So s = 1,800 ÷ 20 = 90. Money left = 1,800 − 600 = 1,200. There are 4 days after today (Dec 17–20): 1,200 − 90 × 4 = 840.
  - Today's share is the lower of the two (80 against 90), so the month plan is used: **680**. "Safe to spend today" is today's amount minus what was spent today, net of refunds.
  - **New money** (a take-out, a refund beyond today's spending (D16), a bill settled for less, a higher balance) is shared from today over the days left (README §5.2 rule 5). It adds to the money left, and s grows by the new money ÷ the days from today to the run's end (16 for the month run, 5 for the payday run). It never goes to past days.
  - **Less money** (anything that lowers A or L) comes off rollover first (README §5.2 rule 4): the money left drops and s stays.
  - **D13** (even spread to the horizon) changes nothing in E20–E29. The horizon share is (B − SaveNow − max(C, 0) − max(Moved, 0) + repeating pay dated P..H−1 − unpaid bills dated before H) ÷ days from today to H−1. For the base: (1,400 − 120 − 0 − 0 + 2,000 − 1,280) ÷ 16 = 2,000 ÷ 16 = 125, above the month share of 80. In every example below it stays above the share used; the lowest is 100, in E22b. (In the E24 "short" variant it is 770 ÷ 16 = 48.125, but that day shows "short", not a daily number.)
- **App (test BASE):** every number above matches. Two exceptions:
  - Afford most is 1,199.95 instead of 1,200: 0.01 short for each of the 5 days left in the run (MR-40, a plain bug fix, README §6).
  - The Savings screen shows 240, the whole month's saving, although only 120 has been funded by pay received (MR-02, D9). The same gap is on the Savings screen in every example below.

---

### E20. Credit card purchase (spent on the day, the money stays in the bank)
**Setup.**
- The base budget.
- Dec 16, 11:00: shoes 300 bought on the credit card. Nothing else today.

**By hand (target rules).**
| Number | Value | How |
|---|---|---|
| In your bank (B) | 1,400 | A card purchase does not touch the bank (README §2.3) |
| Card owed (C) | 300 | 0 + 300. The purchase is after card tracking began (Dec 1, 2026), so it counts |
| Still to pay (Due) | 1,280 | Unchanged. The card is not a bill; Plan lists it as its own row |
| SaveM / SaveNow | 240 / 120 | Third cap: max(0, 1,400 − 80 − 0 − 300 − 0) = 1,020, so 120 stands |
| Left to spend this month (L) | 1,580 | 1,880 − 300 (counted as spending on the day it was bought) |
| Left to spend until payday (A) | 900 | 1,400 − 80 − 0 − 120 − max(300, 0) − 0. The whole card balance is held now (README §4.2) |
| Safe to spend today | 380 | Today's amount 680 (month plan; the payday run gives 840) − 300 spent today |
| Can I afford it, most | 900 | max(0, min(1,580, 900)) |
| Savings screen | 120 | S 0 + SaveNow 120 (D9) |

Check M: 1,400 + 2,000 = 3,400 = 1,580 + 1,280 + 240 + 0 + 300 ✓. Check H: 1,400 = 900 + 80 + 0 + 120 + 300 + 0 ✓.
L − A: 2,000 − 1,200 − 120 − 0 + 0 = 680 = 1,580 − 900 ✓.

**App today (ran)** (test "E20"): B 1,400 (`appBalance`; bankParts month 1,100 + card 300), C 300, Due 1,280, L 1,580, A 900, today's amount 680, today's left 380, Afford most **899.95**, Savings screen 240. The Spent tab's "Left this month" (`balanceByEntries`) shows **1,100**.

**Status.** ✅ B, C, L, A and today all match. ⚠️ Four side issues:
- Afford most is 0.05 short: 0.01 for each of the 5 days left in the run (MR-40). README §6, "most = max(0, min(L, A)) exactly", fixes it; no decision is needed.
- The Spent tab labels 1,100 "Left this month" while the bank is 1,400 and L is 1,580 (MR-19). D5 fixes it.
- Plan's "Still to pay" band shows 1,280, with a 300 Credit card row listed under it (MR-43, found by reading the code). The plain bug fixes (MR-43, MR-61) show Due + max(C, 0) = 1,280 + 300 = 1,580.
- Savings screen 240 against 120 (MR-02, D9).

### E21. Credit card paid in full
**Setup.**
- The base budget.
- Dec 12: shoes 300 bought on the card.
- Dec 16, 15:00: the card is paid 300 from the bank.

**By hand (target rules).**
| Number | Value (before → after the payment) | How |
|---|---|---|
| In your bank (B) | 1,400 → 1,100 | The payment leaves the bank |
| Card owed (C) | 300 → 0 | 300 − 300 |
| Left to spend this month (L) | 1,580 → 1,580 | A card payment is a transfer, not spending (README §2.3) |
| SaveNow | 120 → 120 | Third cap: before max(0, 1,400 − 80 − 0 − 300 − 0) = 1,020; after max(0, 1,100 − 80 − 0 − 0 − 0) = 1,020 |
| Left to spend until payday (A) | 900 → 900 | Before: 1,400 − 80 − 0 − 120 − 300 − 0. After: 1,100 − 80 − 0 − 120 − 0 − 0 |
| Safe to spend today | 380 → 380 | Month plan: s = 2,480 ÷ 31 = 80; money left = 2,480 − 900 spent before today = 1,580; 1,580 − 80 × 15 = 380. Payday run: s = (900 + 900) ÷ 20 = 90; money left = 1,800 − 900 = 900; 900 − 90 × 4 = 540. The lower share is the month plan: 380 |
| Can I afford it, most | 900 | max(0, min(1,580, 900)) |

Before the payment, check M: 1,400 + 2,000 = 3,400 = 1,580 + 1,280 + 240 + 0 + 300 ✓. Check H: 1,400 = 900 + 80 + 0 + 120 + 300 + 0 ✓.
After the payment, check M: 1,100 + 2,000 = 3,100 = 1,580 + 1,280 + 240 + 0 + 0 ✓. Check H: 1,100 = 900 + 80 + 0 + 120 + 0 + 0 ✓.

**App today (ran)** (tests "E21 before" and "E21 after"):
- Before: B 1,400, C 300, L 1,580, A 900, today 380.
- After: B 1,100, C 0, L 1,580, A 900, today 380, Afford most 899.95.

**Status.** ✅ Everything matches except Afford most (−0.05, MR-40) and the Savings screen (240 against 120, MR-02).

### E22. Partial card payment (and paying more than the app knows you owe)
**Setup.**
- The base budget.
- Dec 12: shoes 300 bought on the card.
- (a) Dec 16: 100 paid to the card.
- (b) Dec 16: 400 paid to the card instead, which is 100 more than the app knows is owed.

D15 decides (b): by default the extra 100 is older card spending the app never saw, booked on the payment day (it lowers Left to spend), unless the user says it is a credit on the card. Both answers are worked out. If the older debt dated from before card tracking began (Dec 1, 2026), D17's one-time question on first card use would already have reserved it (MR-28).

**By hand (target rules).**
| Number | (a) pay 100 | (b) pay 400, D15 default: older spending | (b) pay 400, user says "it's a credit" | How |
|---|---|---|---|---|
| In your bank (B) | 1,300 | 1,000 | 1,000 | 1,400 − payment |
| Card owed (C) | 200 | 0 | −100 (a credit on the card) | (a) 300 − 100. (b) default: 300 + 100 older spending − 400. (b) credit: 300 − 400 (README §3: C below 0 is a credit) |
| Left to spend this month (L) | 1,580 | 1,480 | 1,580 | Payments are transfers. The default books the extra 100 as spending |
| SaveNow | 120 | 120 | 120 | Third cap: (a) max(0, 1,300 − 80 − 0 − 200 − 0) = 1,020; (b) max(0, 1,000 − 80 − 0 − 0 − 0) = 920 in both answers |
| Left to spend until payday (A) | 900 | 800 | 800 | B − 80 − 0 − 120 − max(C, 0) − 0. A card credit is not cash for bank bills (README §4.2) |
| Safe to spend today | 380 | 280 | 380 | (a) as in E21. (b) default: the 100 is spending on the payment day, so it comes off today's 380 (less money comes off rollover first, README §5.2 rule 4): 380 − 100. (b) credit: the month plan is unchanged at 380; the payday run loses 100 of rollover (money left 800; 800 − 90 × 4 = 440) and stays higher |
| Can I afford it, most | 900 | 800 | 800 | max(0, min(L, A)) |

Check M for (a): 1,300 + 2,000 = 3,300 = 1,580 + 1,280 + 240 + 0 + 200 ✓. Check H for (a): 1,300 = 900 + 80 + 0 + 120 + 200 + 0 ✓.
Check M for (b) default: 1,000 + 2,000 = 3,000 = 1,480 + 1,280 + 240 + 0 + 0 ✓. Check H: 1,000 = 800 + 80 + 0 + 120 + 0 + 0 ✓.
Check M for (b) credit: 1,000 + 2,000 = 3,000 = 1,580 + 1,280 + 240 + 0 + (−100) ✓. Check H: 1,000 = 800 + 80 + 0 + 120 + max(−100, 0) + 0 = 800 + 80 + 0 + 120 + 0 + 0 ✓.
L − A for (b) credit (README §6): 2,000 − (1,280 − 80 − 0) − (240 − 120) − 0 + max(100, 0) = 2,000 − 1,200 − 120 − 0 + 100 = 780 = 1,580 − 800 ✓. The last term is the card credit: it is in L but not in A.

**App today (ran)** (tests "E22 pay100", "E22 pay400", "E22 pay400 after correction"):
- (a) B 1,300, C 200, L 1,580, A 900, today 380.
- (b) `cardOwed` gives owed 0 and "beyond" 100. B 1,100, which is 100 above the real bank. L 1,580, A 900, today 380.
- (b), after the user answers the balance prompt with the real 1,000: `planCorrection` books "Spending not tracked" 100. Then L 1,480, A 800, today 280, Afford most 799.95.

**Status.** (a) ✅ (Afford −0.05, MR-40). (b) ⚠️:
- Until a balance is typed, B, L, A and today are each 100 too high against the D15 default, because the extra 100 goes to "beyond", which no number uses (MR-29). D15 fixes it: the payment books the extra at once, with one question.
- Once the real balance is typed, the app matches the D15 default ✅ (Afford −0.05).
- If the user says it is a credit, the app cannot show it: each payment is clamped at 0 owed (MR-33), so C stays 0 and the balance prompt books the 100 as spending. L and today come out 100 too low against the credit answer (A and most happen to match). D15's "credit" answer and the MR-33 fix are both needed.

### E23. Partial bill payment (phone bill 80, 50 paid now)
**Setup.**
- The base budget.
- Dec 16, 10:00: Quick add "Phone 50" (debit), against the Phone bill of 80 due Dec 18.
- Later the same day: "Phone 30".
- Variant: a single "Phone 70" instead.

**By hand (target rules, D10: a payment matched by name settles that bill, whatever the amount. A short payment leaves the rest due, unless the bill is marked "amount varies". Extra is spending).**
| Number | After "Phone 50" | After "Phone 30" too | Variant "Phone 70" (fixed bill) | How |
|---|---|---|---|---|
| In your bank (B) | 1,350 | 1,320 | 1,330 | 1,400 − paid |
| Still to pay (Due) | 1,230 | 1,200 | 1,210 | Phone remainder (30 / 0 / 10) + rent 1,200 |
| DueBeforeP | 30 | 0 | 10 | Phone remainder |
| SaveNow | 120 | 120 | 120 | Third cap: B − DueBeforeP = 1,320 in all three, so 120 stands |
| Left to spend this month (L) | 1,880 | 1,880 | 1,880 | The phone still costs 80 in total. Paying a bill leaves L unchanged (README §9) |
| Left to spend until payday (A) | 1,200 | 1,200 | 1,200 | B − remainder − 0 − 120 − 0 − 0 |
| Safe to spend today | 680 | 680 | 680 | A bill payment is not everyday spending: the bill was already taken off L. Month plan 680, payday run 840 |
| Can I afford it, most | 1,200 | 1,200 | 1,200 | max(0, min(L, A)) |

If the bill is marked "amount varies", the 70 settles it and the variant becomes: Due 1,200, DueBeforeP 0, L 1,890, A 1,330 − 0 − 0 − 120 − 0 − 0 = 1,210, most 1,210. The 10 the bill came in under is new money from today (README §5.2 rule 5: "a planned bill that is settled or changed to a lower amount"). Month plan: s = 80 + 10 ÷ 16 = 80.625; money left = 1,880 + 10 = 1,890; today = 1,890 − 80.625 × 15 = 1,890 − 1,209.375 = 680.625, rounded half away from zero to **680.63**. The payday run gives s = 90 + 10 ÷ 5 = 92 and 1,210 − 92 × 4 = 842, so the month plan stays lower.

Check M after "Phone 50": 1,350 + 2,000 = 3,350 = 1,880 + 1,230 + 240 + 0 + 0 ✓. Check H: 1,350 = 1,200 + 30 + 0 + 120 + 0 + 0 ✓.
Check M after "Phone 30" too: 1,320 + 2,000 = 3,320 = 1,880 + 1,200 + 240 + 0 + 0 ✓. Check H: 1,320 = 1,200 + 0 + 0 + 120 + 0 + 0 ✓.
Check M for the 70 variant: 1,330 + 2,000 = 3,330 = 1,880 + 1,210 + 240 + 0 + 0 ✓. Check H: 1,330 = 1,200 + 10 + 0 + 120 + 0 + 0 ✓.
Check M for "amount varies": 1,330 + 2,000 = 3,330 = 1,890 + 1,200 + 240 + 0 + 0 ✓. Check H: 1,330 = 1,210 + 0 + 0 + 120 + 0 + 0 ✓.

**App today (ran)** (tests "E23 …"):
- `findBillMatch` does not match "Phone 50", because 50 is more than 25% below 80. It is saved as everyday spending: B 1,350, Due 1,280 (the whole 80 still shown as owed), L **1,830**, A **1,150**, today 680 − 50 = **630**, Afford most 1,149.95.
- "Phone 30" does not match either. Then L **1,800**, Due 1,280, A 1,120, today **600**: the phone is counted at 160 and is still shown as owed.
- "Phone 70" matches and settles the whole bill: Due 1,200, L 1,890, A 1,210, today **685.16** (= 2,490 × 16 ÷ 31 − 600: the 10 is spread over all 31 days).

**Status.** ⚠️ Three cases:
- After "Phone 50": L, A and today are each 50 too low, and Due is 50 too high (MR-08).
- After "Phone 30" too: L, A and today are each 80 too low, Due is 80 too high, and the reminder still fires (MR-08).
- "Phone 70": for a fixed bill, L and A are 10 too high, and 10 of the bill vanishes (INC-8 (X-01), uncertain: right only for bills whose amount varies). For an "amount varies" bill, L, A and Due match, but today is 4.53 above 680.63, because the 10 is handed partly to past days. This is the same mechanism as MR-64, which names only refunds.

D10 fixes all three (with MR-08's remainder row). README §5.2 rule 5 settles how the 10 reaches today's number.

### E24. Refund to the bank, larger than today's spending
**Setup.**
- The base budget.
- Dec 16, 11:00: lunch 30 (debit).
- Dec 16, 13:00: refund of 50 to the bank for the Dec 10 groceries.
- Variant "short": the same refund, no lunch, but a car repair of 1,400 (debit) was paid on Dec 12.

**By hand (target rules).** A refund lowers spending (README §2.3). Under D16 it first cancels today's spending; what is beyond that is new money, shared from today over the days left (README §5.2 rule 5).
| Number | Value | How |
|---|---|---|
| In your bank (B) | 1,420 | 1,400 − 30 + 50 |
| Received | 2,000 | A refund is not income |
| Left to spend this month (L) | 1,900 | 1,880 − 30 + 50 |
| SaveNow | 120 | Third cap: max(0, 1,420 − 80 − 0 − 0 − 0) = 1,340 |
| Left to spend until payday (A) | 1,220 | 1,420 − 80 − 0 − 120 − 0 − 0 |
| Safe to spend today | 681.25 | The refund cancels the 30 lunch, so spent today = 0. The other 20 is new money (D16): s = 80 + 20 ÷ 16 = 81.25; money left = 1,880 + 20 = 1,900; today = 1,900 − 81.25 × 15 = 1,900 − 1,218.75 = 681.25. The payday run gives s = 90 + 20 ÷ 5 = 94 and 1,220 − 94 × 4 = 844, so the month plan stays lower. Tomorrow, if nothing is spent: 1,900 − 81.25 × 14 = 762.50 (= 681.25 + 81.25) |
| Can I afford it, most | 1,220 | max(0, min(1,900, 1,220)) |
| Variant "short": B / L / SaveNow / A / Short | 50 / 530 / 0 / −30 / 30 | B = 2,000 − 600 − 1,400 + 50. L = 4,050 − 2,000 − 1,280 − 240. SaveNow: Pay 1's share is 240 × 2,000 ÷ 4,000 = 120 (Pay 1 covers its own bills, 80), but the third cap is max(0, 50 − 80 − 0 − 0 − 0) = 0, so SaveNow = round(min(120, 240 + min(530, 0), 0)) = 0 (README §3). The 240 not saved yet is "saving behind" on the Savings screen ("This month: 0 of 240"), never Short. A = 50 − 80 − 0 − 0 − 0 − 0 = −30. Short is cash only: 30. Money first runs out Dec 18 (50 − 80 < 0, MR-58). Today shows "short 30 until Dec 21" (README §4.2, §5.2 rule 9); Afford most max(0, min(530, −30)) = 0 |

Check M: 1,420 + 2,000 = 3,420 = 1,900 + 1,280 + 240 + 0 + 0 ✓. Check H: 1,420 = 1,220 + 80 + 0 + 120 + 0 + 0 ✓.
Variant, check M: 50 + 2,000 = 2,050 = 530 + 1,280 + 240 + 0 + 0 ✓. Check H: 50 = −30 + 80 + 0 + 0 + 0 + 0 ✓. L − A: 2,000 − (1,280 − 80 − 0) − (240 − 0) − 0 + 0 = 560 = 530 − (−30) ✓.
Over the rest of the month the target hands out 681.25 (today) + 15 × 81.25 (Dec 17–31) = 681.25 + 1,218.75 = 1,900 = L, if nothing more is spent.

**App today (ran)** (tests "E24 …" and "E24-short …"):
- B 1,420, L 1,900, A 1,220. Spent today is 0, which is clamped (it does not go below 0).
- Today is **690.32** = 2,500 × 16 ÷ 31 − 600. The extra 20 is spread over all 31 days, of which 16 have already gone.
- Tomorrow (nothing spent today) is **780** = 17 × 80 − 580: by then the whole 20 sits in past days' rollover. If exactly 690.32 is spent today, tomorrow is 89.68 = 80 + 9.68.
- Afford most 1,219.95.
- Variant: B 50, L 530, SaveNow **0**, Short **30**, in hand 0 (the shortfall is reported separately as `short`), today 0, Afford most 0, Savings screen 240. The app caps SaveNow at the money in hand (`monthSummary.ts` 1031–1035: "a saving never shows as being short").

**Status.** ⚠️ Today is 9.07 above the D16 target (690.32 against 681.25), and tomorrow 17.50 above it (780 against 762.50); the later days are lower by the same total. No money is created, but the refund goes to past days, which D16 rules out (MR-64, fixed by D16). Afford most is −0.05 (MR-40).
Variant ✅: B, L, SaveNow, Short and Afford most match: the README's third SaveNow cap is the app's own cap. ⚠️ The Savings screen shows 240 against 0 saved so far (MR-02, D9). The app does not give the run-out day, Dec 18 (MR-58). MR-09 (a refund turning an erased shortfall into money to spend) does not appear here: today stays 0. The audit's reproduction of MR-09 is `e7.test.mts`.

### E25. Refund to the card
**Setup.**
- The base budget.
- Dec 12: shoes 300 bought on the card.
- Dec 16, 13:00: refund of 40 to the card.
- Variant: the same refund with nothing owed on the card (no shoes).

**By hand (target rules).**
| Number | Value (variant) | How |
|---|---|---|
| In your bank (B) | 1,400 (1,400) | A card refund does not touch the bank |
| Card owed (C) | 260 (−40) | 300 − 40 (0 − 40: a credit on the card) |
| Left to spend this month (L) | 1,620 (1,920) | 1,880 − 300 + 40 (1,880 + 40) |
| SaveNow | 120 (120) | Third cap: max(0, 1,400 − 80 − 0 − 260 − 0) = 1,060 (variant max(0, 1,400 − 80 − 0 − 0 − 0) = 1,320) |
| Left to spend until payday (A) | 940 (1,200) | 1,400 − 80 − 0 − 120 − max(C, 0) − 0. In the variant max(−40, 0) = 0: a card credit is not cash for bank bills (README §4.2) |
| Safe to spend today | 382.50 (682.50) | No spending today, so all 40 is new money (D16): s = 80 + 40 ÷ 16 = 82.50. Money left = 2,480 + 40 − 900 = 1,620 (variant 2,480 + 40 − 600 = 1,920). Today = 1,620 − 82.50 × 15 = 1,620 − 1,237.50 = 382.50 (variant 1,920 − 1,237.50 = 682.50). The payday run is higher: s = 90 + 40 ÷ 5 = 98 and 940 − 98 × 4 = 548 (variant: A does not change, so 1,200 − 90 × 4 = 840). Tomorrow, if nothing is spent: 1,620 − 82.50 × 14 = 465 (variant 1,920 − 1,155 = 765) |
| Can I afford it, most | 940 (1,200) | max(0, min(L, A)) |

Check M: 1,400 + 2,000 = 3,400 = 1,620 + 1,280 + 240 + 0 + 260 ✓. Check H: 1,400 = 940 + 80 + 0 + 120 + 260 + 0 ✓.
Variant, check M: 1,400 + 2,000 = 3,400 = 1,920 + 1,280 + 240 + 0 + (−40) ✓. Check H: 1,400 = 1,200 + 80 + 0 + 120 + max(−40, 0) + 0 = 1,200 + 80 + 0 + 120 + 0 + 0 ✓.
Variant, L − A (README §6): 2,000 − 1,200 − 120 − 0 + max(40, 0) = 720 = 1,920 − 1,200 ✓. The card credit is the last term.

**App today (ran)** (tests "E25 …" and "E25 next day"):
- B 1,400, C 260, L 1,620, A 940. Today **400.65** = 2,520 × 16 ÷ 31 − 900; tomorrow **500**. Afford most 939.95.
- Variant: C −40, L 1,920, A **1,240**, today **700.65**, Afford most **1,239.95**.

**Status.** ✅ C, B, L and A match in the main case. ⚠️ Today is 18.15 above the D16 target (400.65 against 382.50) and tomorrow 35 above it (500 against 465), for the same reason as E24: the refund goes to past days (MR-64, fixed by D16). Afford most is −0.05 (MR-40).
Variant ⚠️: A and Afford most are 40 too high, because the app counts the card credit as cash before payday. README §4.2 (max(C, 0)) fixes it; no MR bug in [bugs.md](bugs.md) covers it yet. Today is 18.15 above the target (700.65 against 682.50), MR-64 again.

### E26. Savings deposit (move 100 into the jar)
**Setup.**
- The base budget.
- Dec 16, 13:00: 100 moved into the savings jar.

**By hand (target rules).**
| Number | Value | How |
|---|---|---|
| In your bank (B) | 1,400 | The jar is a label; nothing leaves the bank (README §2.3) |
| Moved | 100 | 100 moved in − 0 taken out |
| Savings (jar) (S) | 100 | max(carry 0, 0) + Moved 100 |
| Bridge | 0 | max(0, 0) + min(100, 0) |
| SaveM / SaveNow | 240 / 120 | Third cap: max(0, 1,400 − 80 − 0 − 0 − 100) = 1,220, so 120 stands |
| Left to spend this month (L) | 1,780 | 1,880 − 100 |
| Left to spend until payday (A) | 1,100 | 1,400 − 80 − 0 − 120 − 0 − max(100, 0) |
| Safe to spend today | 580 | 680 − 100: the move comes out of that day's amount, labelled "Moved to savings", never "Spent" (README §2.3) |
| Can I afford it, most | 1,100 | max(0, min(1,780, 1,100)) |
| Savings screen | 220 | S 100 + SaveNow 120 (D9) |

Check M: 1,400 + 2,000 = 3,400 = 1,780 + 1,280 + 240 + 100 + 0 ✓. Check H: 1,400 = 1,100 + 80 + 0 + 120 + 0 + 100 ✓.

**App today (ran)** (test "E26"): B 1,400 (month 1,300 + jar 100), L 1,780, A 1,100, spent today 100, today 580, Afford most 1,099.95. The Savings screen shows **340** (100 + this month's whole saving of 240). The Spent tab's spent figure does not include the move.

**Status.** ✅ The core numbers match. ⚠️ Three side issues:
- The Savings screen's 340 includes 120 of this month's saving that no pay has funded yet; it should be 220 (MR-02, D9).
- How Today shows the move as "Spent today", but the Spent tab does not count it (MR-44, a plain bug fix: show a "Moved to savings" line).
- Afford most is −0.05 (MR-40).

### E27. Savings withdrawal (take out 100 that was moved in earlier)
**Setup.**
- The base budget.
- Dec 5: 100 moved into the jar.
- Dec 16, 13:00: 100 taken out of the jar.

**By hand (target rules).**
| Number | Before → after the take-out | How |
|---|---|---|
| In your bank (B) | 1,400 → 1,400 | A label change only |
| Moved | 100 → 0 | 100 − 0, then 100 − 100 |
| Savings (jar) (S) | 100 → 0 | max(0, 0) + Moved (taken first from money moved in) |
| Bridge | 0 → 0 | max(0, 0) + min(100, 0) = 0; after, max(0, 0) + min(0, 0) = 0 |
| Left to spend this month (L) | 1,780 → 1,880 | +100 |
| SaveNow | 120 → 120 | Third cap: max(0, 1,400 − 80 − 0 − 0 − 100) = 1,220, then max(0, 1,400 − 80 − 0 − 0 − 0) = 1,320 |
| Left to spend until payday (A) | 1,100 → 1,200 | 1,400 − 80 − 0 − 120 − 0 − max(100, 0), then − max(0, 0). The jar money is free again |
| Safe to spend today | 580 → 586.25 | Before: s = 80; money left = 2,480 − 700 (the Dec 5 move came out of that day's money) = 1,780; 1,780 − 80 × 15 = 580. After: the 100 is new money from today (README §5.2 rule 5): s = 80 + 100 ÷ 16 = 86.25; money left 1,880; 1,880 − 86.25 × 15 = 1,880 − 1,293.75 = 586.25. The payday run is higher: s = 90 + 100 ÷ 5 = 110; money left 1,100 + 100 = 1,200; 1,200 − 110 × 4 = 760 |
| Can I afford it, most | 1,100 → 1,200 | max(0, min(L, A)) |
| Savings screen | 220 → 120 | S + SaveNow (D9). The take-out (100) is within the 220 that may be taken out |

Before the take-out, check M: 1,400 + 2,000 = 3,400 = 1,780 + 1,280 + 240 + 100 + 0 ✓. Check H: 1,400 = 1,100 + 80 + 0 + 120 + 0 + 100 ✓.
After the take-out, check M: 1,400 + 2,000 = 3,400 = 1,880 + 1,280 + 240 + 0 + 0 ✓. Check H: 1,400 = 1,200 + 80 + 0 + 120 + 0 + 0 ✓.

**App today (ran)** (tests "E27a before" and "E27a after"):
- Before: L 1,780, A 1,100, today 580, Savings screen 340.
- After: L 1,880, A 1,200, today 586.25, Savings screen 240, Afford most 1,199.95.

**Status.** ✅ L, A and today match, before and after. ⚠️ The Savings screen is 120 too high both times (340 against 220, then 240 against 120: MR-02, D9). Afford most is −0.05 (MR-40).

### E28. Savings withdrawal from last month's leftover
**Setup.**
- November: earned 2,500, spent 2,000, so the carry is +500 and the jar shows 500.
- December is the base budget.
- Dec 16, 13:00: 100 taken out of the jar.

**By hand (target rules, D3 bridge kept: earlier leftovers may be used as cash until payday).**
| Number | Before → after the take-out | How |
|---|---|---|
| In your bank (B) | 1,900 → 1,900 | 1,400 + 500 from November |
| Moved | 0 → −100 | Nothing was moved in, so the take-out comes from the earlier leftover |
| Savings (jar) (S) | 500 → 400 | max(500, 0) + Moved: 500 + 0, then 500 − 100 |
| Bridge (borrowed from savings until payday) | 500 → 400 | max(carry, 0) + min(Moved, 0): 500 + min(0, 0) = 500, then 500 + min(−100, 0) = 400 |
| Left to spend this month (L) | 1,880 → 1,980 | +100 taken out |
| SaveNow | 120 → 120 | Third cap: max(0, 1,900 − 80 − 0 − 0 − 0) = 1,820 both times |
| Left to spend until payday (A) | 1,700 → **1,700** | 1,900 − 80 − 0 − 120 − 0 − max(Moved, 0). Before max(0, 0) = 0; after max(−100, 0) = 0. The take-out only relabels money already counted as cash |
| Safe to spend today | 680 → 686.25 | Month plan: 680, then the 100 is new money from today: s = 80 + 100 ÷ 16 = 86.25; money left = 1,880 + 100 = 1,980; 1,980 − 86.25 × 15 = 1,980 − 1,293.75 = 686.25. The payday run: s = (1,700 + 600) ÷ 20 = 115; money left 1,700; 1,700 − 115 × 4 = 1,240, before and after (A does not change) |
| Can I afford it, most | 1,700 | max(0, min(1,880, 1,700)), then max(0, min(1,980, 1,700)) |
| Savings screen | 620 → 520 | S + SaveNow (D9): 500 + 120, then 400 + 120. While the bridge is in use, D3 adds the line "Lent until Dec 21: 500", then 400 |

Before, check M: 1,900 + 2,000 = 3,900 = 1,880 + 1,280 + 240 + 500 + 0 ✓. Check H: 1,900 = 1,700 + 80 + 0 + 120 + 0 + max(0, 0) = 1,700 + 80 + 0 + 120 + 0 + 0 ✓.
After, check M: 1,900 + 2,000 = 3,900 = 1,980 + 1,280 + 240 + 400 + 0 ✓. Check H: 1,900 = 1,700 + 80 + 0 + 120 + 0 + max(−100, 0) = 1,700 + 80 + 0 + 120 + 0 + 0 ✓.
L − A (README §6): before 2,000 − 1,200 − 120 − 500 + 0 = 180 = 1,880 − 1,700 ✓; after 2,000 − 1,200 − 120 − 400 + 0 = 280 = 1,980 − 1,700 ✓.
Under D3's alternative (the jar is fully protected, Bridge = 0), A would be 1,900 − 80 − 120 − 500 = 1,200 before the take-out and 1,900 − 80 − 120 − 400 = 1,300 after it.

**App today (ran)** (tests "E28 …"; `carryInto` = 500):
- Before: B 1,900, L 1,880, A 1,700, today 680, Afford most 1,699.95, Savings screen 740.
- After: B 1,900 (bankParts jar −100), L 1,980, A **1,800**, today 686.25, Afford most **1,799.95**, Savings screen 640.

**Status.** ⚠️ After the take-out, A and Afford most are 100 too high. The take-out is added on top of the carry, which is already counted as cash (MR-12). With the app's A, check H gives 1,800 + 80 + 0 + 120 + 0 + 0 = 2,000 ≠ 1,900. Today happens to be right only because the month plan is the lower of the two here. The Savings screen is 120 too high before and after (740 against 620, 640 against 520), because it holds this month's whole saving (MR-02, D9), and it does not show the "Lent until Dec 21" line (MR-11, D3). MR-12 is fixed by the README §4.2 formula's last term, max(Moved, 0), under D3.

### E29. Shared budget (both partners tick the same paycheck; one partner adds spending offline)
**Setup.**
- Confirm mode: pay waits for a tick.
- Partners A and B share the base budget.
- Dec 1, 12:00: A ticks Pay 2,000. Dec 1, 12:05: B, offline, ticks the same Pay.
- Dec 10: A enters groceries 600.
- Dec 15, 20:00: B, offline, adds dinner 60.
- B's phone reconnects on Dec 16, and both of B's entries sync.
- Pay 2 (Dec 21) is dated later, so it is not late and still sets P = Dec 21 (D1).

**By hand (target rules, D11: one record per occurrence, so the paycheck counts once; a partner's entries count on their own date whenever they sync).**
| Number | Value | How |
|---|---|---|
| Received | 2,000 | One paycheck, however many ticks |
| In your bank (B) | 1,340 | 2,000 − 600 − 60 |
| SaveNow | 120 | 240 × 2,000 ÷ (2,000 + 2,000). Third cap: max(0, 1,340 − 80 − 0 − 0 − 0) = 1,260 |
| Left to spend this month (L) | 1,820 | 4,000 − 660 − 1,280 − 240 |
| Left to spend until payday (A) | 1,140 | 1,340 − 80 − 0 − 120 − 0 − 0 |
| Safe to spend today | 620 | Month plan: s = 80; money left = 2,480 − 660 = 1,820; 1,820 − 80 × 15 = 620. The payday run gives s = (1,140 + 660) ÷ 20 = 90 and 1,140 − 90 × 4 = 780. Before the sync, A's phone shows 680: it cannot know about the dinner yet. Once synced, the dinner counts on Dec 15 and takes 60 off today's rollover |
| Can I afford it, most | 1,140 | max(0, min(1,820, 1,140)) |
| Savings screen | 120 | S 0 + SaveNow 120 (D9) |

Check M: 1,340 + 2,000 = 3,340 = 1,820 + 1,280 + 240 + 0 + 0 ✓. Check H: 1,340 = 1,140 + 80 + 0 + 120 + 0 + 0 ✓.

**App today (ran)** (tests "E29 …"):
- A's phone before the sync: L 1,880, today 680 ✅.
- After the sync, if only one tick existed: L 1,820, A 1,140, today 620 ✅.
- After the sync with both ticks, which is what actually happens: income 6,000, Received 4,000, B **3,340**, L **3,820**, SaveNow 160 (= 240 × 4,000 ÷ 6,000), A **3,100**, today **1,652.26**, Afford most 3,099.95, Savings screen 240.

**Status.** ⚠️ The second tick adds a paycheck that never came. L and B are each 2,000 too high, SaveNow 40 too high, A 1,960 too high and today 1,032.26 too high (MR-18). D11 fixes it. Related, from the audit: MR-52 (a partner's live sync misses entries filed under another UTC month, such as a jar move on the evening of Dec 31 in US time zones), MR-59 (entries move day or month when the phone's time zone changes) and MR-36 (currency is set per phone, not per budget). D11 covers MR-36 and MR-59; MR-52 is listed under D11 in [bugs.md](bugs.md).

### Points from these examples, checked against the README
Each point was raised by these examples. Where the README now settles it, the rule is named; the rest are still open and are listed with the README problems.
1. **Refunds and today's number.** Settled by D16 and README §5.2 rule 5: a refund first cancels today's spending, and the rest is new money shared from today. The app still hands part of it to past days (E24, E25: MR-64).
2. **The savings bridge.** Settled by README §3 (Moved, S = max(carry, 0) + Moved, Bridge = max(carry, 0) + min(Moved, 0)) and the last term of the §4.2 A formula, max(Moved, 0). This fixes MR-12 (E28). D3 adds the "Lent until \<payday\>" line on the Savings screen (MR-11).
3. **Paying the card more than the app knows is owed.** Settled by D15: older card spending by default, a credit only if the user says so (E22b). Card debt from before tracking began is asked once under D17 (MR-28).
4. **A card credit and cash.** Settled by README §4.2 (A subtracts max(C, 0), so a credit is not cash for bank bills) and by the §6 formula's last term, + max(−C, 0) (E22b credit, E25 variant: the checks add up). Still open: the app counts the credit as cash (E25 variant: A +40), and no MR bug in bugs.md covers it.
5. **Partial bill payments (D10).** Settled: matched by name, whatever the amount; a short payment leaves the rest due unless the bill is marked "amount varies"; extra is spending (E23). A bill payment does not lower today's number, which follows from "ticking a bill leaves L unchanged" (README §9). A bill that comes in lower is new money from today (README §5.2 rule 5). Still open: the app spreads that money over the whole month, as in MR-64, but MR-64 names only refunds.
6. **The Savings screen's number.** Settled by D9: S + SaveNow, with "This month: X of Goal" (E26, E27, E28, E24 variant).
7. **Plan's "Still to pay" total and the card row.** Settled as plain bug fixes (MR-43, MR-61): billsStillDue + max(C, 0) when the card row is shown (E20). The README itself does not define this total; Plan no longer shows L.
8. **Moves into the jar on Today.** Settled by README §2.3: a move comes out of that day's amount, labelled "Moved to savings", never "Spent" (E26, MR-44).
9. **Shared budgets beyond double ticks.** D11 settles double ticks, the currency, and late-syncing entries (they count on their own date). README §8.3 notes flagging duplicate entries between partners for later. Still open: which amount counts when two ticks of the same occurrence carry different amounts (E29).
10. **A saving that cannot be funded yet.** Settled by README §3's third SaveNow cap: SaveNow ≤ max(0, B − DueBeforeP − Ahead − max(C, 0) − max(Moved, 0)), so a saving never makes anyone short, and Short is cash only. In the E24 variant this gives SaveNow 0 and Short 30, the same as the app; the 240 shows as saving behind on the Savings screen.

## Summary
- **10 examples (E20–E29), all numbers checked by hand under the README and against the running code.** Checks M and H hold, with real numbers, for every target value.
- **Matching:** card purchase and full payment (E20, E21), partial card payment (E22a), card overpayment once the real balance is typed (E22b, D15 default), card refund for B, C, L and A (E25), jar deposit and withdrawal for L, A and today (E26, E27), a refund on a short day (E24 variant: SaveNow 0, Short 30). Afford most is still 0.05 short everywhere (MR-40), and the Savings screen holds this month's whole saving everywhere (MR-02, D9).
- **Wrong today:**
  - Partial bill payments (E23): MR-08 and INC-8 (X-01), fixed by D10. A bill coming in lower also reaches past days (same mechanism as MR-64).
  - Card overpayment before a balance is typed (E22b): MR-29, fixed by D15; a credit answer also needs MR-33.
  - Refunds land partly on past days (E24 +9.07, E25 +18.15 today): MR-64, fixed by D16.
  - A card credit counted as cash (E25 variant: A +40): not in bugs.md, fixed by README §4.2.
  - Taking out last month's leftover (E28): MR-12, fixed under D3; the "Lent until" line is missing (MR-11).
  - Shared double tick (E29): MR-18, fixed by D11.
  - No run-out day on a short day (E24 variant): MR-58.
- **README and app disagree on purpose:** none left in these examples. The earlier E24-variant disagreement (Short 150 against 30) is settled by the README's third SaveNow cap, which matches the app.


---

## Worked examples E40–E48: money problems and the user's own case

All runs are against the current working tree, read-only. They use pay that waits for a tick, which is how new budgets work in production (`setIncomeConfirmedFrom` is reset to null first, then set to the budget's start). The budget is new in December, there is no saving goal, and earlier months hold nothing (carry 0) unless an example says otherwise. All "App today (ran)" values were run again on 2026-12-16 and still hold.

Helpers are in `lib.mts`. Run any file from `/Users/noahduran/FinanceApp/money-pilot` with `node --no-warnings --import /Users/noahduran/FinanceApp/money-pilot/tests/ts-loader.mjs --test <file>`.

Short names used below (README §3 and §4.2):
- B = in your bank. Exp = income still to come. Due = bills still to pay. L = left to spend this month. A = safe to spend until payday. Short = max(0, −A), cash only.
- P = the next payday (only repeating pay that is neither late nor due today and unticked sets it). H = the horizon: the later of next month's first payday and the first payday after P.
- DueBeforeP = unpaid bills and later-dated spending dated before P. Bills dated on a payday belong to that payday's pay period, so they are not in it.
- Ahead = how far the running total dips below 0 when we walk the pay periods from P to the day before H, adding each period's pay and taking off its bills (no saving share).
- S = savings = max(carry, 0) + Moved. Moved = moves into savings − take-outs since the last Reset savings. Bridge = max(carry, 0) + min(Moved, 0), earlier leftovers lent until payday. C = card owed. SaveM = this month's saving. SaveNow = saved so far.

The checks used in every example (README §3 and §6):
- M: B + Exp = L + Due + SaveM + S + C
- H: B = A + DueBeforeP + Ahead + SaveNow + max(C, 0) + max(Moved, 0)
- L − A = Exp − (Due − DueBeforeP − Ahead) − (SaveM − SaveNow) − Bridge + max(−C, 0)

None of E40–E48 has a saving goal, savings, card or carry unless it says so, so SaveM, SaveNow, S, Moved, Bridge and C are 0 in the checks below unless shown.

Bugs are written audit-id (MR-nn) the first time an audit id applies, then MR-nn alone; see [bugs.md](bugs.md). Decisions are README §8.2 (D1–D18).

Daily amounts follow README §5.2 and §5.3, which now describe what the code does: unspent days roll over in full. Each run has an exact daily share s (set when the run starts or is re-spread), and today's amount = round-half-away(money left in the run − s × days after today). The last day gets exactly what is left.

---

### E40. Negative bank balance (overdrawn −120)
**Setup.**
- Dec 14, 9:00: the budget is set up. Pay is 2,000 a month on the 20th (waits for a tick). Phone bill is 80 a month on the 18th (not autopay).
- Dec 14, 9:05: Update balance, typed **−120**. The bank is overdrawn.
- We look at Dec 14, 15:00. Nothing has been spent since.

**By hand (target rules).**
| Number | Value | How |
|---|---|---|
| In your bank (B) | −120 | The typed balance |
| Expected | 2,000 | Pay on Dec 20 |
| Bills still to pay | 80 | Phone on Dec 18 |
| Left to spend this month (L) | 1,800 | 0 received + 2,000 expected − 120 (the balance) − 80 |
| P / H | Dec 20 / Jan 20 | H is the later of next month's first payday (Jan 20) and the first payday after P (Jan 20) |
| Reserved for bills before payday (DueBeforeP) | 80 | Phone (Dec 18) comes before P = Dec 20 |
| Ahead | 0 | One period from P to before H, Dec 20 – Jan 19: running total 0 + 2,000 pay − 80 (Jan 18 phone) = 1,920, never below 0 |
| Safe to spend until payday (A) | **−200** | B − DueBeforeP − Ahead − SaveNow − max(C, 0) − max(Moved, 0) = −120 − 80 − 0 − 0 − 0 − 0 |
| Short | **200**; "already overdrawn" | −A, cash only. B is already below 0 today (Dec 14), so the run-out day is "already overdrawn"; the phone on Dec 18 takes it to −200 (README §4.2) |
| Safe to spend today | no number; shows "−200 short until Dec 20" | README §5.2 rule 9 and §4.2 |
| Can I afford it, most | 0, "Not right now" | max(0, min(1,800, −200)) |

Check M: B + Exp = −120 + 2,000 = 1,880, and L + Due + SaveM + S + C = 1,800 + 80 + 0 + 0 + 0 = 1,880 ✓.
Check H: B = −120, and A + DueBeforeP + Ahead + SaveNow + max(C, 0) + max(Moved, 0) = −200 + 80 + 0 + 0 + 0 + 0 = −120 ✓.
L − A = 1,800 − (−200) = 2,000 = Exp 2,000 − (Due 80 − DueBeforeP 80 − Ahead 0) − (SaveM 0 − SaveNow 0) − Bridge 0 + max(−C, 0) 0 = 2,000 ✓ (README §6).

**Dec 20, with the pay ticked and the phone paid (target rules).**
| Number | Value | How |
|---|---|---|
| B / L | 1,800 / 1,800 | −120 + 2,000 − 80. The shortfall is made up first, before anything is shared out |
| P / H | Jan 20 / Feb 20 | No later December payday, so P is next month's first payday (D2) |
| DueBeforeP | 80 | The Jan 18 phone is before P (D2) |
| Ahead | 0 | Period Jan 20 – Feb 19: 0 + 2,000 − 80 (Feb 18 phone) = 1,920, never below 0 |
| A | 1,720 | 1,800 − 80 − 0 − 0 − 0 − 0 |
| Safe to spend today | **55.48** | Hand run Dec 20 – Jan 19 is 31 days: 1,720 ÷ 31 = 55.483… The month share 1,800 ÷ 12 = 150.00 is higher, so the hand share is used |
| Can I afford it, most | **1,720.00** | min(1,800, 1,720) |

M: 1,800 + 0 = 1,800, and 1,800 + 0 + 0 + 0 + 0 = 1,800 ✓. H: 1,800 = 1,720 + 80 + 0 + 0 + 0 + 0 = 1,800 ✓. L − A = 1,800 − 1,720 = 80 = Exp 0 − (Due 0 − DueBeforeP 80 − Ahead 0) − 0 − 0 + 0 = 80 ✓.

**App today (ran).** File: `e40_41.test.mts`, plus `preview.test.mts`.
- The balance was saved as a 120 "Spending not tracked" entry.
- `planCorrection.appBalance` −120. `monthFigures.left` 1,800. Expected 2,000. `billsStillDue` 80.
- Today (`spendableToday`): perDay 0, waiting.inHand 0, **waiting.short 200**, until Dec 20. How Today total −200 (in bank −120, bills before −80).
- Update balance preview after typing −120: **−200 until Dec 20**.
- Can I afford it (`affordCheck`) for 20: "Not right now" (kind `no`), most 0.
- Budget reminder (`budgetStatusOf` + `budgetMessage`): **"You have $0.00 to last until Dec 20. Today you can spend $0.00."**
- Dec 20: Today **150.00** (month basis, no until-payday figure). Afford most **1,799.88**.

**Status.** ⚠️ Differs in four places:
- The reminder hides the 200 shortfall ("$0.00 to last"). This is COR-4 (MR-05). README §4.2 (Short) says reminders must show it, never $0. Plain bug fix, no decision needed.
- No day is shown for when the money runs out (here: "already overdrawn"). README §4.2 asks for it (MR-58). Plain bug fix.
- Dec 20: Today is 150.00 against 55.48, and most is 1,799.88 against 1,720.00. Payday protection stops at month end, so the Jan 18 phone and the 19 January days before the next pay are not held for (INC-5 / BUG-XMONTH (MR-04)). **D2** fixes it.
- On top of that, Can I afford it is 0.12 short of the app's own figure (BUG-AFFORD-CENTS (MR-40), 0.01 per remaining day, 12 days). README §6: most = max(0, min(L, A)) exactly.

On Dec 14, Today, the month figure (`monthFigures.left`), How Today and the Update balance preview all match ✓. (Plan no longer shows L, README §4.1.)

---

### E41. Not enough money before payday (rent due before the paycheck)
**Setup.**
- Dec 1: the budget is set up and Update balance is typed **600**.
- Rent is 1,500 a month on the 10th (not autopay). Pay is 2,400 a month on the 15th (waits for a tick).
- We look at Dec 5, 15:00. Nothing has been spent.

**By hand (target rules).**
| Number | Value | How |
|---|---|---|
| In your bank (B) | 600 | Typed |
| Expected | 2,400 | Dec 15 |
| Bills still to pay | 1,500 | Rent on Dec 10 |
| Left to spend this month (L) | 1,500 | 600 + 2,400 − 1,500 |
| P / H | Dec 15 / Jan 15 | Next month's first payday and the first payday after P are both Jan 15 |
| Reserved for bills before payday (DueBeforeP) | 1,500 | Rent (Dec 10) comes before P = Dec 15 |
| Ahead | 0 | Period Dec 15 – Jan 14: 0 + 2,400 − 1,500 (Jan 10 rent) = 900, never below 0 |
| Safe to spend until payday (A) | **−900** | 600 − 1,500 − 0 − 0 − 0 − 0 |
| Short | **900, money runs out Dec 10** | −A, cash only. B minus the bills in date order: 600 − 1,500 (rent, Dec 10) = −900, so the first day below 0 is Dec 10 (README §4.2) |
| Safe to spend today | no number; "−900 short until Dec 15" | README §5.2 rule 9 and §4.2 |
| Can I afford it, most | 0, "Not right now" | max(0, min(1,500, −900)) |

M: 600 + 2,400 = 3,000, and 1,500 + 1,500 + 0 + 0 + 0 = 3,000 ✓. H: 600 = −900 + 1,500 + 0 + 0 + 0 + 0 = 600 ✓. L − A = 1,500 − (−900) = 2,400 = Exp 2,400 − (Due 1,500 − DueBeforeP 1,500 − Ahead 0) − 0 − 0 + 0 = 2,400 ✓.

In plain words: the month as a whole is fine (+1,500), but the rent comes 5 days before the pay. A planner would tell the user now to move 900 in, or ask the landlord to wait until the 15th.

**App today (ran).** File: `e40_41.test.mts` and `preview.test.mts`.
- Dec 5 and Dec 9: B 600, L 1,500, Exp 2,400, Due 1,500.
- Today perDay 0, **short 900** until Dec 15. How Today total −900.
- Update balance preview after typing 600: **−900 until Dec 15**.
- Afford: "Not right now", most 0.
- Reminder: **"You have $0.00 to last until Dec 15."**

**Status.** ⚠️ Two things differ:
- The reminder hides the 900 shortfall (MR-05). Plain bug fix under README §4.2.
- The app says "until Dec 15" but never says the money runs out on **Dec 10**, the rent day. README §4.2 requires that day (MR-58). Plain bug fix.

Everything else matches ✓.

---

### E42. Overspending (500 on day 1 of a 3,100 month), then rollover
**Setup.**
- Pay is 3,100 a month on the 1st. It is ticked on Dec 1. There are no bills. December has 31 days, so the plan is 100 a day.
- Dec 1, 14:00: a 500 phone is bought.
- Nothing is spent on Dec 2. From Dec 3 on, the user spends exactly what Today shows.

**By hand (target rules).**
| Number | Value | How |
|---|---|---|
| In your bank (B) | 2,600 | 3,100 − 500 |
| Received / Expected | 3,100 / 0 | The next pay is Jan 1 |
| Left to spend this month (L) | 2,600 | |
| P / H | Jan 1 / Feb 1 | D2. Ahead 0: period Jan 1–31 is 0 + 3,100 with no bills |
| Safe to spend until payday (A) | 2,600 | No bills, no saving, no card, nothing moved |
| Safe to spend today, Dec 1 | 100 share → **−400 left** | "Over by 400 today" |
| Safe to spend today, Dec 2 | **86.67** | The overspend is re-spread (README §5.2 rule 3): s = 2,600 ÷ 30 days = 86.666…; 2,600 − 29 × 86.666… = 86.67 |
| Safe to spend today, Dec 3 (Dec 2 unspent) | **173.33** | Dec 2 rolls over in full (rule 2): 2,600 − 28 × 86.666… = 173.33 |
| Dec 4 … Dec 31, spending exactly each day | 86.67, 86.67, 86.66 in turn; Dec 31 gets the rest, 86.67 | Dec 3–31 add to exactly 2,600.00 (see "About the cents") |
| Can I afford it, most (Dec 1) | 2,600.00 | max(0, min(2,600, 2,600)) |

M: 2,600 + 0 = 2,600, and 2,600 + 0 + 0 + 0 + 0 = 2,600 ✓. H: 2,600 = 2,600 + 0 + 0 + 0 + 0 + 0 ✓. L − A = 0 = Exp 0 − (0 − 0 − 0) − 0 − 0 + 0 ✓. No pay is pending, so most = L (README §6).

About the cents (README §5.3). The exact share s = 2,600 ÷ 30 = 86.666… is set when the run is re-spread on Dec 2. Each day, today's amount = round-half-away(money left in the run − s × days after today):
- Dec 3: 2,600.00 − 28 × 86.666… = 2,600.00 − 2,426.666… = 173.33. Left after spending it: 2,426.67.
- Dec 4: 2,426.67 − 27 × 86.666… = 2,426.67 − 2,340.00 = 86.67. Left: 2,340.00.
- Dec 5: 2,340.00 − 26 × 86.666… = 86.666… → 86.67. Left: 2,253.33.
- Dec 6: 2,253.33 − 25 × 86.666… = 86.663… → 86.66. Left: 2,166.67.
- The pattern 86.67, 86.67, 86.66 then repeats. Each three days use exactly 260.00 (8,667 + 8,667 + 8,666 = 26,000 cents).
- Dec 4–30 is 27 days, 9 rounds: 2,340.00. Dec 31 gets the rest: 2,426.67 − 2,340.00 = 86.67.
- Dec 3–31: 173.33 + 2,426.67 = 2,600.00 (17,333 + 242,667 = 260,000 cents) exactly, so no money is made or lost.

This is exactly what the code does (below).

**App today (ran).** File: `e42_45.test.mts`.
- Dec 1: left −400 ✓.
- Dec 2: 86.67 ✓.
- Dec 3: 173.33 ✓. The app's breakdown is "share 100 + rolled 73.33", which still adds to 173.33.
- Spending exactly the shown amount each day from Dec 3 to Dec 31 adds to **260,000 cents exactly** ✓. The daily amounts are 86.67, 86.67, 86.66 in turn, the last day is 86.67, L ends at 0, and each "spent exactly" leaves 0 ✓ (the same as the hand working above).
- Afford most: **2,599.70** on Dec 1 and **2,599.72** on Dec 3.

**Status.**
- ✅ Today, rollover, L, the cents day by day, and the exact total.
- ⚠️ Can I afford it is 0.30 low on Dec 1 and 0.28 low on Dec 3 (BUG-AFFORD-CENTS (MR-40)). Plain bug fix, README §6.
- Note on the breakdown: "share 100 + 73.33 rolled over" adds to 173.33 ✓ and follows README §5.2 rule 3 (the breakdown keeps showing the planned share, so the dip is visible). Read word for word, README §5.3 ("the share line is `s` rounded", with `s` reset on the re-spread) would give 86.67 + 86.66 instead. See the README notes.

---

### E43. Forgotten purchase (noticed through Update balance, entered later)
**Setup.**
- Pay is 3,000 a month on the 1st, ticked Dec 1. No bills.
- Dec 5: groceries 200 entered. Dec 6: lunch 50, not entered.
- Dec 9, 10:00: Update balance, the bank shows **2,750**. The app adds a 50 "Spending not tracked" entry.
- Dec 10, 10:00: the user remembers and enters the 50 lunch, dated Dec 6.

**By hand (target rules, with D7: a typed balance anchors history, so entries dated on or before it were already inside it).**
| Number | Value | How |
|---|---|---|
| In your bank (B) | **2,750** | The Dec 9 balance already contained the lunch |
| Left to spend this month (L) | **2,750** | 3,000 − 200 − 50. The "not tracked" 50 is replaced by the real lunch, not added to it |
| Safe to spend until payday (A) | 2,750 | P = Jan 1, H = Feb 1, no bills, Ahead 0 |
| Safe to spend today (Dec 10) | **717.74** | s = 3,000 ÷ 31 = 96.774…; 2,750 − 21 later days × 96.774… = 2,750 − 2,032.26 = 717.74 (the earlier unspent days rolled over) |
| Savings on Jan 2 (if nothing more is spent in December) | 2,750 | December's leftover: S = max(carry 2,750, 0) + Moved 0. No goal, so SaveNow 0 |

M: 2,750 + 0 = 2,750, and 2,750 + 0 + 0 + 0 + 0 = 2,750 ✓. H: 2,750 = 2,750 + 0 + 0 + 0 + 0 + 0 ✓. L − A = 0 ✓.

**App today (ran).** File: `e42_45.test.mts`.
- Dec 9 after the balance: B 2,750, L 2,750, Today 620.97 ✓ (2,750 − 22 × 96.774… = 620.97).
- Dec 10 after entering the lunch: **B 2,700, L 2,700, Today 667.74**, afford most 2,699.79.
- Control run (lunch entered on Dec 6, so the balance matches and no correction is made): Dec 10 B 2,750, L 2,750, Today 717.74.
- Jan 2: savings / carry **2,700** against 2,750 in the control.

**Status.** ⚠️ The lunch is counted twice. B, L and Afford are 50 low, Today is 50 low, and the 50 is lost from January's savings until the balance is typed again. This is COR-6 (MR-25), and COR-7 (MR-13) once it crosses a month. **D7** fixes it.

---

### E44. Balance correction (typed higher, then typed lower)
**Setup.**
- Pay is 3,100 on Dec 1 (ticked). No bills. On Dec 1–9 the user spends exactly 100 each day, so B is 2,200 and nothing has rolled over.
- Dec 10, 9:00: Update balance. Case (a): the bank shows **2,420**, so there is 220 more than the app knew. Case (b): the bank shows **2,090**, so 110 of spending was never entered.

**By hand (target rules).**
| Number | (a) higher | (b) lower | How |
|---|---|---|---|
| Correction | +220 "Balance adjustment" | −110 "Spending not tracked" | shown as the change to the bank (typed − app record, 2,200); numbers.md writes the same amount as diff = B − typed, so "Spending not tracked" is diff > 0 |
| In your bank (B) | 2,420 | 2,090 | The typed balance |
| Left to spend this month (L) | 2,420 | 2,090 | 2,200 ± correction |
| Safe to spend until payday (A) | 2,420 | 2,090 | P = Jan 1, no bills, Ahead 0 |
| Safe to spend today (Dec 10) | **110.00** | **95.00** | (a) New money is shared from its own day on: 100 + 220 ÷ 22 days = 100 + 10. (b) Nothing had rolled over to absorb it, so the rest of the month is re-spread: 2,090 ÷ 22 = 95 (README §5.2 rule 4) |
| Dec 11, if Dec 10 is unspent | 220.00 | 190.00 | The unspent day rolls over in full |
| Saving this month (D9) | not raised by +220 | not lowered by −110 | A correction is never income for the saving |
| Same, with a goal of 3,200 | SaveM **3,100** | SaveM **3,100** | min(3,200, pay 3,100). The correction does not count |

M (a): 2,420 + 0 = 2,420 + 0 + 0 + 0 + 0 ✓. M (b): 2,090 + 0 = 2,090 + 0 + 0 + 0 + 0 ✓. H (a): 2,420 = 2,420 + 0 + 0 + 0 + 0 + 0 ✓. H (b): 2,090 = 2,090 + 0 + 0 + 0 + 0 + 0 ✓. (No goal in these checks.)

**App today (ran).** File: `e42_45.test.mts`.
- (a): entry +220. B 2,420, L 2,420. Today **110.00**, then 220.00.
- (b): entry −110. B 2,090, L 2,090. Today **95.00**, then 190.00.
- Afford most: 2,419.79 and 2,089.79.
- With an (unrealistic) goal of 3,200, which is more than the pay: saving kept is **3,200** in (a) against 3,100 in (b). The +220 correction is counted as saving base.

**Status.**
- ✅ B, L and Today.
- ⚠️ Can I afford it is 0.21 low (COR-17 (MR-40)). Plain bug fix.
- ⚠️ A positive correction raises the saving when the goal is larger than income (SB6 (MR-22)). **D9** fixes it.

---

### E45. Bills bigger than income (bills 2,600, pay 2,400)
**Setup.**
- Pay is 2,400 on Dec 1, ticked. No starting balance.
- Bills: rent 1,800 on Dec 5, car 500 on Dec 15, phone 300 on Dec 25. Total 2,600. The same every month.
- We look at Dec 2. Then Jan 2, with December's bills paid, the Jan 1 pay ticked and nothing else.

**By hand (target rules), Dec 2.**
| Number | Value | How |
|---|---|---|
| In your bank (B) | 2,400 | |
| Bills still to pay | 2,600 | |
| Left to spend this month (L) | **−200** → "Over by 200" | 2,400 − 2,600 |
| P / H | Jan 1 / Feb 1 | D2 |
| Reserved for bills before payday (DueBeforeP) | 2,600 | All three December bills are before Jan 1 |
| Ahead | **200** | One period from P to before H, Jan 1 – Jan 31: running total 0 + 2,400 pay − 2,600 (its own Jan 5, 15 and 25 bills) = −200. The deepest dip is 200 |
| Safe to spend until payday (A) | **−400** | 2,400 − 2,600 − 200 − 0 − 0 − 0 |
| Short | **400; money first runs out Dec 25** | Cash only. B minus the bills in date order: 2,400 − 1,800 − 500 = 100, then 100 − 300 = −200 on Dec 25. The other 200 is January's own gap, held now (principle 9) |
| Safe to spend today | no number; shows the deeper shortfall, **400 short until Jan 1** | Short 400 is deeper than over by 200 (README §4.2, COR-3 (MR-10)) |
| Can I afford it, most | 0, **"Not right now"** ("Nothing more fits until more money comes in.") | max(0, min(−200, −400)). The screen still answers (README §6) |

M: 2,400 + 0 = 2,400, and −200 + 2,600 + 0 + 0 + 0 = 2,400 ✓.
H: 2,400 = −400 + 2,600 + 200 + 0 + 0 + 0 = 2,400 ✓.
L − A = −200 − (−400) = 200 = Exp 0 − (Due 2,600 − DueBeforeP 2,600 − Ahead 200) − 0 − 0 + 0 = 200 ✓.

**By hand (target rules), Jan 2.**
| Number | Value | How |
|---|---|---|
| B | 2,200 | 2,400 − 2,600 + 2,400 |
| Behind | −200 | December's overspend, made up from January |
| L | **−400** | 2,400 − 2,600 − 200 |
| Savings | **0** | carry −200 gives S = max(carry, 0) + Moved = 0 + 0 = 0. A negative carry shows only as Behind, never in savings too (README §3) |
| P / H | Feb 1 / Mar 1 | |
| DueBeforeP / Ahead | 2,600 / 200 | January's bills; February's own gap: 0 + 2,400 − 2,600 = −200 |
| A | **−600** | 2,200 − 2,600 − 200 − 0 − 0 − 0. Bridge = max(−200, 0) + min(0, 0) = 0 |
| Short | 600; money first runs out Jan 15 | 2,200 − 1,800 (Jan 5) = 400, then 400 − 500 = −100 on Jan 15 |

M (Jan 2): 2,200 + 0 = 2,200, and −400 + 2,600 + 0 + 0 + 0 = 2,200 ✓.
H (Jan 2): 2,200 = −600 + 2,600 + 200 + 0 + 0 + max(Moved 0, 0) = 2,200 ✓.
L − A (Jan 2) = −400 − (−600) = 200 = Exp 0 − (2,600 − 2,600 − 200) − 0 − Bridge 0 + 0 = 200 ✓.

**App today (ran).** File: `e42_45.test.mts`.
- Dec 2: B 2,400, L −200, shortfall "over by 200". Reminder: "You're $200.00 over this month." Today: `today` is null, so the screen shows the over state.
- `affordCheck` returns **null**: no answer at all.
- No until-payday figure (there is no pay left in December). No date for when the money runs out.
- Jan 2: B 2,200, L −400, **savings −200**.

**Status.**
- ✅ The over-by amount, L, and B.
- ⚠️ Today shows "over by 200" instead of "400 short". Protection does not cross month end, so January's 200 gap is not seen until January (MR-04). **D2** fixes it; README §4.2 then shows the deeper shortfall (MR-10).
- ⚠️ No run-out day (Dec 25). README §4.2 (MR-58).
- ⚠️ Can I afford it gives no answer (BUG-AFFORD-NULL (MR-23)). Plain bug fix: "Not right now", most 0.
- ⚠️ In January savings shows −200 while L already includes the −200. The parts add to 2,000, not the bank's 2,200 (SB4 / SB7 (MR-26)). README §3 (S = max(carry, 0) + Moved, Behind only in L) fixes it.
- A planner would also want "your bills are 200 more than your pay every month", because the gap grows −200, −400, … With D2 the next month's gap is at least held early. The README lists this notice under "Noted, not proposed now" (§8.3).

---

### E46. Purchase bigger than the money until payday (want 900, have 600)
**Setup.**
- Pay A is 2,000 on the 1st (ticked Dec 1). Pay B is 2,000 on the 15th.
- Rent 1,000 on the 1st (ticked Dec 1). Utilities 300 on the 20th.
- Dec 3: groceries 400.
- We look at Dec 10. The user wants to buy something for **900**.

**By hand (target rules).**
| Number | Value | How |
|---|---|---|
| In your bank (B) | 600 | 2,000 − 1,000 − 400 |
| Received / Expected | 2,000 / 2,000 | |
| Bills still to pay | 300 | Utilities, Dec 20 |
| Left to spend this month (L) | 2,300 | 4,000 − 1,000 − 400 − 300 |
| P / H | Dec 15 / Jan 1 | Next month's first payday and the first payday after P are both Jan 1 |
| Reserved before payday / Ahead | 0 / 0 | No bills before Dec 15. One period from P to before H, Dec 15–31: 0 + 2,000 − 300 = 1,700, never below 0 |
| Safe to spend until payday (A) | **600** | 600 − 0 − 0 − 0 − 0 − 0 |
| Safe to spend today | **381.82** | Hand run Dec 1–14: 1,000 ÷ 14 = 71.43 a day. Dec 3 overspent, so the 600 left was re-spread over Dec 4–14: s = 600 ÷ 11 = 54.545… a day. Dec 10 = 600 − 4 later days × 54.545… = 381.82. The month plan gives 575.00 (2,300 re-spread over Dec 4–31 = 82.14 a day, minus 21 later days), so the lower one is used |
| Can I afford it, most | **600.00** | min(2,300, 600). It is less than L because 2,000 of pay is still to come (README §6) |
| Answer for 900 | **"Not right now"; the most that fits is 600** | |
| Answer for 600 | "Yes, if you go easier" | Exactly most: 0 a day for Dec 11–14, which README §6 allows |
| Answer for 500 | "Yes, if you go easier" | 381.82 − 500 overspends today, so 600 − 500 = 100 is re-spread over Dec 11–14: from tomorrow 25 a day instead of 436.36 (381.82 + 54.545… if nothing is bought) |
| After Pay B (Dec 15), nothing bought | A 2,300, Today 700 | P = Jan 1, H = Jan 15. DueBeforeP 300 (utilities, Dec 20). The Jan 1 rent is dated on a payday, so it belongs to the Jan 1 period and is not in DueBeforeP. Ahead: period Jan 1–14, 0 + 2,000 − 1,000 = 1,000, never below 0, so 0. A = 2,600 − 300 − 0 = 2,300. Today = 600 carried in whole + (2,300 − 600) ÷ 17 days (Dec 15–31) = 600 + 100 = 700. Now 900 gives "Yes, if you go easier" |

M: 600 + 2,000 = 2,600, and 2,300 + 300 + 0 + 0 + 0 = 2,600 ✓. H: 600 = 600 + 0 + 0 + 0 + 0 + 0 ✓.
L − A = 2,300 − 600 = 1,700 = Exp 2,000 − (Due 300 − DueBeforeP 0 − Ahead 0) − 0 − 0 + 0 = 1,700 ✓.
Dec 15: M: 2,600 + 0 = 2,600, and 2,300 + 300 + 0 + 0 + 0 = 2,600 ✓. H: 2,600 = 2,300 + 300 + 0 + 0 + 0 + 0 ✓. L − A = 0 = Exp 0 − (300 − 300 − 0) ✓.

**App today (ran).** File: `e46_47.test.mts`.
- B 600, L 2,300, inHand 600 until Dec 15. Today **381.82** (hand basis).
- Afford: 900 gives "Not right now", most **599.95**. 600 gives **"Not right now", most 599.95**. 500 gives "Yes, if you go easier" (436.36 → 25). 382 gives "Yes, if you go easier" (436.36 → 54.50).
- Dec 15 with Pay B ticked: Today 700 ✓, 900 gives "Yes, if you go easier" ✓, most 2,299.83.

**Status.** ⚠️ Can I afford it is 0.05 low, so it says "Not right now" to exactly 600, which the user does have (BUG-AFFORD-CENTS / COR-17 (MR-40)). README §6 says most = max(0, min(L, A)) exactly. Plain bug fix. Everything else ✅.

---

### E47. Trying a purchase on the chart (tried spend of 300; graph must equal entering it)
**Setup.** Same as E46, on Dec 10. On Today's chart the user drags today down by **300** (`daysAhead(..., {ahead: 0, amount: 300})`). The same was also tried with 700.

**By hand (target rules).**
| Day | Tried 300 | Tried 700 | How |
|---|---|---|---|
| Today (Dec 10), left | 81.82 | −318.18 | 381.82 − X |
| A after the purchase | 300 | **−100** | 600 − X |
| Short | 0 | **100**, "already overdrawn" | B = 600 − 700 = −100 today, so the run-out day is "already overdrawn" (README §4.2) |
| Dec 11 | 136.36 | **−100 short until Dec 15** | 300: 300 − 3 later days × 54.545… |
| Dec 12 / 13 / 14 | 190.91 / 245.45 / 300.00 | −100 short until Dec 15 | Unspent days roll over |
| Dec 15 (payday) | 400.00 | 94.12 | 300: 300 carried in whole + (2,000 − 300) ÷ 17 = 300 + 100. 700: the −100 leftover is taken from the new run first (README §5.2 rule 6): (2,000 − 300 − 100) ÷ 17 = 1,600 ÷ 17 = 94.117… |
| Dec 31 | 2,000.00 | 1,600.00 | = L after the purchase |
| Can I afford it, most (before trying) | 600.00 | 600.00 | min(L, A) |

If entered on Dec 10:
- Tried 300 gives B 300, L 2,000, A 300. M: 300 + 2,000 = 2,300, and 2,000 + 300 + 0 + 0 + 0 = 2,300 ✓. H: 300 = 300 + 0 + 0 + 0 + 0 + 0 ✓. L − A = 1,700 = 2,000 − (300 − 0 − 0) ✓.
- Tried 700 gives B −100, L 1,600, A −100. M: −100 + 2,000 = 1,900, and 1,600 + 300 + 0 + 0 + 0 = 1,900 ✓. H: −100 = −100 + 0 + 0 + 0 + 0 + 0 ✓. L − A = 1,700 = 2,000 − (300 − 0 − 0) ✓.

**App today (ran).** File: `e46_47.test.mts`.
- Tried 300: every one of the 22 chart values (Dec 10 to Dec 31) equals the chart after really entering 300, and equals `monthFigures` on that morning (with Pay B ticked on the 15th). For example 136.36, 190.91, 245.45, 300, 400 … 2,000 ✓.
- Tried 700: today −318.18 ✓, and Dec 15 onward 94.12 … 1,600 ✓. **But Dec 11–14 show 0**, while entering it makes Today show **"short 100 until Dec 15"** on each of those days.
- Tried 600: Dec 11–14 show 0 with the internal `short` flag set, though nothing is short (exactly 0 in hand).
- Afford most: 599.95.

**Status.** ✅ for a spend that fits. ⚠️ When the tried spend goes past the money in hand, the chart shows 0 instead of the 100 shortfall (BUG-GRAPH-SHORT (MR-21)), and Can I afford it is 0.05 low (MR-40). README §5.5 says the graph must equal entering the purchase, short days included. Plain bug fixes, no decision needed.

---

### E48. THE USER'S CASE: balance 279, two 1,400 paychecks, 4,800 arrives on payday
**Setup.**
- Dec 10: the budget is set up with Pay A 1,400 a month on the **16th** and Pay B 1,400 a month on the **30th** (pay waits for a tick). There are no bills and no saving goal.
- Dec 10, 9:05: Update balance, typed **279**.
- Dec 16: **4,800** lands in the bank. Nothing is spent.
- Four entry paths:
  - (i) Tick Pay A and change its amount to 4,800.
  - (ii) Add a hand-entered income of 4,800 and leave Pay A unticked.
  - (iii) Type the balance 5,079 without ticking anything.
  - (iv) Tick Pay A at 1,400, then type the balance 5,079.

**By hand (target rules: what is really true on Dec 16).** The 4,800 *is* Pay A, and it came in bigger than planned. Pay B (1,400, Dec 30) is still to come.
| Number | Value | How |
|---|---|---|
| In your bank (B) | **5,079** | 279 + 4,800 |
| Received | 4,800 | Pay A, at its real amount |
| Expected | **1,400** | Pay B, Dec 30 |
| Bills still to pay / Saving / Savings / Card | 0 / 0 / 0 / 0 | |
| Left to spend this month (L) | **6,479** | 4,800 + 1,400 + 279 |
| P / H | Dec 30 / Jan 16 | H is the later of next month's first payday (Jan 16) and the first payday after P (Jan 16) |
| Safe to spend until payday (A) | **5,079** | 5,079 − DueBeforeP 0 − Ahead 0 − SaveNow 0 − 0 − 0. Ahead: one period from P to before H, Dec 30 – Jan 15: 0 + 1,400 pay, no bills, never below 0 |
| Dec 16 morning, before Pay A is ticked | **19.93** | D1: pay due today and unticked does not set P, so P is Dec 30. The run gets longer, so the 279 in hand is re-spread over Dec 16–29: 279 ÷ 14 = 19.928… (README §5.2 rule 7) |
| Safe to spend today, Dec 16, after the tick | **621.86** | A received paycheck ends the run. Ticked on its due day, it ends the Dec 10–15 run at the end of Dec 15 (README §5.2 rule 6). That run's 279 (offered as 46.50 a day, unspent) carries in whole, plus s = 4,800 ÷ 14 days (Dec 16–29) = 342.857…: 5,079 − 13 × 342.857… = 279 + 342.857… = 621.857… → 621.86 |
| Dec 17 / Dec 20, if nothing is spent | 964.71 / 1,993.29 | 5,079 − 12 × 342.857… = 964.71; 5,079 − 9 × 342.857… = 1,993.29 |
| Dec 29, if nothing is spent | 5,079 | Full rollover on the last day of the run (README §5.2 rule 2). Correct under the rules. D13, if accepted, limits only the base share, not rollover: on Dec 16 its horizon share is (5,079 − 0 − 0 − 0 + 1,400 Pay B − 0) ÷ 31 days (Dec 16 – Jan 15) = 6,479 ÷ 31 = 209.00, so less would build up |
| Can I afford it, most | **5,079.00** | min(6,479, 5,079) |

M: 5,079 + 1,400 = 6,479, and L 6,479 + 0 + 0 + 0 + 0 = 6,479 ✓.
H: 5,079 = A 5,079 + 0 + 0 + 0 + 0 + 0 ✓.
L − A = 6,479 − 5,079 = 1,400 = Exp 1,400 − (Due 0 − 0 − 0) − (0 − 0) − Bridge 0 + 0 = 1,400 ✓.

Path (ii) under the target rules: **D10** takes income near an open payday as that pay ("Is this Pay A?" only when unclear). The 4,800 settles Pay A at 4,800, so (ii) becomes (i): L 6,479, A 5,079, Today 621.86. If the user answers "No, it's something else", it is one-off income typed on its date, so it counts as received; Pay A stays expected: L 7,879 (Exp 2,800), A 5,079, and L − A = 2,800 = Exp 2,800 ✓. Today = 19.93 (the re-spread 279) + 4,800 ÷ 14 as new money from its own day (README §5.2 rule 5) = 5,079 − 13 × (19.928… + 342.857…) = 362.79. That is then true to what the user said.

Path (iii) under the target rules: **D6** makes Update balance ask "Pay A, due today: has it arrived?" A yes turns it into (i) or (iv). If Pay A is ticked later anyway, **D7** treats it as already inside the typed balance (for ticks the due day, Dec 16, counts), so B stays 5,079.

In path (iv), "Received" is 1,400 and the other 3,400 arrives as a balance correction. The totals are the same: L = 1,400 + 1,400 + 279 + 3,400 = 6,479, and Today = 279 + (1,400 + 3,400) ÷ 14 = 621.86. But a correction is not income (D9), so Year and export show 2,800 of December income instead of 6,200 (D12), and with a saving goal the saving would be based on 2,800. Path (i) is the honest record.

Dec 30, if Pay B is not ticked (any path, nothing spent since Dec 16): Pay B does not set P (D1), so P moves to Jan 16 and H to Jan 30. A is still 5,079 (Ahead 0: period Jan 16–29 is 0 + 1,400, no bills). The run is now Dec 30 – Jan 15, 17 days, so the 5,079 in hand is re-spread evenly: 5,079 ÷ 17 = 298.76 a day (README §5.2 rule 7).

**App today (ran).** Files: `e48_user.test.mts` and `e48b.test.mts`. Dec 16, 15:00, from `monthFigures`, `spendableToday`, `planCorrection`, `explainToday` and `affordCheck`.
| Number | (i) tick 4,800 | (ii) hand 4,800, Pay A open | (iii) retype 5,079 | (iv) tick 1,400 + retype |
|---|---|---|---|---|
| Correction saved | none (the 279 stays) | none | **+5,079** (replaces the 279; +4,800 new on Dec 16) | +3,679 (279 + 3,400) |
| B | 5,079 | 5,079 | 5,079 | 5,079 |
| Expected | 1,400 | **2,800** | **2,800** | 1,400 |
| L (`monthFigures.left`) | 6,479 | **7,879** | **7,879** | 6,479 |
| Until payday | 5,079 to Dec 30 | 5,079 to **Dec 17 (Pay A "late")** | same as (ii) | 5,079 to Dec 30 |
| **Today, Dec 16** | **621.86** | **1,279.68** (month basis; **1,833.93** if the budget's day count began Dec 1) | same as (ii) | 621.86 |
| Today, Dec 17 | 964.71 | 1,719.64 (**2,236.93** if counted from Dec 1) | same | 964.71 |
| Today, Dec 20 | 1,993.29 | 3,039.50 | same | 1,993.29 |
| Today, Dec 25 | 3,707.57 | **5,079 (the whole bank)** | same | 3,707.57 |
| How Today total | 5,079 | 7,879 (bank 5,079 + "to come" 2,800) | same | 5,079 |
| Afford most | 5,078.87 | 5,078.99 | 5,078.99 | 5,078.87 |

More from the same runs:
- Dec 16, 10:00, before anything is entered: Today **279** (the whole leftover, until "Dec 17", Pay A late). Target: 19.93 (D1).
- Update balance on Dec 16 asks about nothing (`overdueOf` → `[]`), even though Pay A is due that day.
- In (iii), if Pay A is ticked on Dec 17 the app's bank becomes **6,479 against a real 5,079**, and Today becomes 1,679.63.
- In every path, Dec 29 (nothing spent) offers 5,079, and Dec 30–31 with Pay B unticked still offer all **5,079** as today's amount (until "Dec 31", then "Jan 1", late).
- An extra path (v), ticking both 1,400s and then typing 5,079, saves a correction of +2,279 (279 + **2,000** new). It gives L 5,079 and Today 317.44.

**Which path shows about 2,000.** Paths **(ii) and (iii)**: on payday Today said **1,833.93 (about $1,834)**, and the next day **2,236.93 (about $2,237)**, for a budget whose day count starts on Dec 1. That is the user's real budget, which was in use before December (README §5.2 rule 1); the Dec 10 set-up used in the table gives 1,279.68 and 1,719.64 by the same mechanism. The correct figure is **621.86**. In plain words (the same four points as README §7):
1. The app never learned that the 4,800 *was* Pay A. So it still waited for Pay A's 1,400, and the month plan counted 7,879, which is 1,400 too much (INC-7 (MR-08)). Update balance did not ask about the pay due that day (COR-1 (MR-01) and COR-5 (MR-06)).
2. Because Pay A was unticked on its own day, the app treated it as late and assumed it would arrive "tomorrow", every day (INC-1 / BUG-LATE / COR-11 (MR-03)). So the "until payday" limit was one day long and never held Today down.
3. Today therefore came from the month plan. That plan had been rolling over each early-December day's plan share, money that cash never let the user spend (they were offered 46.50 or less a day). All of that was released at once: 1,833.93, which the breakdown splits as 403.00 share + 1,430.92 "rolled over" (B13 (MR-41)). Those two parts are rounded separately and add to 1,833.92 (40,300 + 143,092 = 183,392 cents), one cent under the 183,393 shown. README §5.3 asks for the "rolled over" line to be the total minus the share line, 1,430.93.
4. The figure then keeps climbing (3,039.50 by Dec 20 in the table's set-up), and from Dec 25 the whole bank is offered as one day's spending.

Paths (i) and (iv) give the right 621.86. Path (v)'s "+2,000 Balance adjustment" is another place a 2,000 could have been seen.

**Status.**
- ⚠️ (ii) and (iii) differ: L is +1,400 too high, and Today is +1,212.07 too high on Dec 16 (1,833.93 − 621.86; +657.82 when counted from Dec 10, 1,279.68 − 621.86) and +1,272.22 on Dec 17 (2,236.93 − 964.71). This is MR-08, MR-03, MR-41, MR-01 and MR-06. How Today's total, 7,879, is also more than Can I afford it allows (5,078.99), because the month-basis total shows L while the money until payday is lower (MR-65; D4). Fixes, the same as README §7 ("D1, D6, D7 and D10 together"):
  - **D1** (late or due-today pay is not counted until ticked, and is not "arriving tomorrow") brings Today back to 621.86 once the pay is ticked, and 19.93 before.
  - **D6** (Update balance asks about pay due today) fixes (iii).
  - **D7** stops the later tick from double-counting in (iii).
  - **D10** (income near an open payday is taken as that pay) fixes L in (ii).
- ⚠️ (i) and (iv): Dec 16 before the tick shows 279 instead of 19.93 (MR-03, **D1**). After the tick they match, except Can I afford it is 0.13 low (MR-40; README §6 quotes this 5,078.87).
- ⚠️ In every path, if Pay B is not ticked on Dec 30, Dec 30–31 offer all 5,079 as today's amount (MR-03 with MR-04). Target: 5,079 ÷ 17 = 298.76 a day until Jan 15 (**D1 + D2**, README §5.2 rule 7).
- (i) and (iv) also show 1,993.29 on Dec 20 and 5,079 on Dec 29 if nothing was spent from Dec 16. That is correct rollover, not a bug. Only D13 would lower it, through a smaller base share; it does not limit rollover itself.


---

### E60. Month-end rollover: November's result moves into December

**Setup.**
- Budget kept since Nov 1, 2026. Pay $4,300 on the 1st of each month (direct deposit). Rent $1,000 on the 2nd (autopay). Monthly saving goal $200. No card, no jar moves.
- November: pay $4,300 and rent $1,000 went through. Everyday spending in November was either (a) $3,000 or (b) $3,610.
- We read the numbers twice: Nov 30 at 9 pm (the last evening of November) and Dec 1 at 9 am (December pay is in, December rent is due tomorrow, nothing spent yet).

**By hand (target rules).** Nov 30, 9 pm

| Number | Value | How |
|---|---|---|
| Left to spend this month (L), November | (a) $100 · (b) −$510 | 4,300 − 1,000 − spending − 200 saving |
| How (b) is shown | "over by $310" | the $200 saving is used up first, and the $310 left over is the overspend (README §4.1) |
| Saving this month (SaveM) | $200 | min(goal 200, pay 4,300) |
| In your bank (B) | (a) $300 · (b) −$310 | 4,300 − 1,000 − spending |
| Saved so far (SaveNow) | (a) $200 · (b) $0 | The Nov 1 pay's share = 200 × 4,300 ÷ (4,300 received + 0 expected repeating pay) = 200; it is below what the pay has left after its own period's bills (4,300 − 1,000). Caps: SaveM + min(L, 0) = (a) 200 + 0 = 200 · (b) 200 − 510 = −310; max(0, B − 0 − 0 − 0 − 0) = (a) 300 · (b) 0. (a) min(200, 200, 300) = 200. (b) min(200, −310, 0) = −310, taken as 0 (see the note) |
| Next payday P / horizon H | Dec 1 / Jan 1 | no later November pay, so P is December's first payday (D2). H = the later of Dec 1 and the first payday after P (Jan 1) |
| Reserved for bills before payday / Ahead | $0 / $0 | nothing is due before Dec 1. Running total from P: the Dec 1 period +4,300 − Dec 2 rent 1,000 = 3,300; it never goes below 0 |
| Safe to spend until payday (A) | (a) $100 · (b) −$310 | B − 0 − 0 − SaveNow − 0 − 0: (a) 300 − 200 · (b) −310 − 0 |
| Short | (a) $0 · (b) $310 | −A, cash only: in (b) the bank really is $310 overdrawn. The month is also over by $310, so the deeper of the two is $310 either way (MR-10) |
| Savings screen total (D9) | (a) $200 · (b) $0 | S 0 + SaveNow |

Check M: (a) 300 + 0 = 100 + 0 + 200 + 0 + 0 = 300 ✓ · (b) −310 + 0 = −510 + 0 + 200 + 0 + 0 = −310 ✓
Check H: (a) 300 = 100 + 0 + 0 + 200 + 0 + 0 = 300 ✓ · (b) −310 = −310 + 0 + 0 + 0 + 0 + 0 = −310 ✓

Note on (b). The second cap, SaveM + min(L, 0), is −$310 here, and README §3 puts no floor under SaveNow. Read word for word, SaveNow = −$310, so A = −310 + 310 = $0 and Short = $0 while the bank is $310 overdrawn, and the Savings total S + SaveNow reads −$310 (the MR-26 kind of number). Saved so far can't be below zero, so the table takes it as 0: A = −$310, which matches "over by $310", and the Savings screen shows $0. This is raised as a README problem (SaveNow needs a floor at 0).

**By hand (target rules).** Dec 1, 9 am

| Number | Value | How |
|---|---|---|
| Carry (November's result) | (a) +$300 · (b) −$310 | November income 4,300 − expenses (1,000 + spending). The saving stays in, because it goes to savings |
| Savings (jar) S | (a) $300 · (b) $0 | max(carry, 0) + Moved, and Moved = 0 (no moves in, no take-outs) |
| Behind | (a) $0 · (b) −$310 | min(carry, 0). December has to make it up |
| Received | $4,300 | Dec 1 pay |
| Expected | $0 | no more pay in December |
| Bills still to pay | $1,000 | rent Dec 2 |
| Saving this month (SaveM) / saved so far (SaveNow) | $200 / $200 | The Dec 1 pay's share = 200 × 4,300 ÷ (4,300 + 0) = 200: no repeating pay is still expected, so the shares sum to SaveM. The pay has 4,300 − 1,000 rent = 3,300 left after its own period's bills, more than 200. Caps: 200 + min(L, 0) = 200; max(0, B − 1,000 − 0 − 0 − 0) = (a) 3,600 · (b) 2,990 |
| In your bank (B) | (a) $4,600 · (b) $3,990 | carry + 4,300 |
| Left to spend this month (L) | (a) $3,100 · (b) $2,790 | 4,300 − 1,000 − 200 + Behind |
| Next payday P / horizon H | Jan 1 / Feb 1 | no later December pay, so P is January's first payday (D2). H = the later of Jan 1 and the first payday after P (Feb 1) |
| Reserved for bills before payday (DueBeforeP) | $1,000 | the Dec 2 rent comes before Jan 1 |
| Ahead | $0 | running total from P: the Jan 1 period (Jan 1–31) +4,300 − Jan 2 rent 1,000 = 3,300; it never goes below 0 |
| Bridge | (a) $300 · (b) $0 | max(carry, 0) + min(Moved, 0) = max(carry, 0) + 0 |
| Safe to spend until payday (A) | (a) $3,400 · (b) $2,790 | B − 1,000 − 0 − 200 − 0 − max(Moved, 0): (a) 4,600 − 1,200 = 3,400 · (b) 3,990 − 1,200 = 2,790. In (a) the $300 of savings is lent until payday (the bridge) |
| Safe to spend today | (a) $100 · (b) $90 | month share (a) 3,100 ÷ 31 = 100 · (b) 2,790 ÷ 31 = 90. The hand run is also Dec 1–31: (a) 3,400 ÷ 31 = 109.677… → $109.68, higher, so the month share is used · (b) 2,790 ÷ 31 = 90, the same. D13 would not lower it: horizon share = (B − SaveNow − 0 − 0 + Jan 1 pay 4,300 − unpaid bills before Feb 1, the Dec 2 and Jan 2 rent 2,000) ÷ 62 days (Dec 1–Jan 31): (a) (4,600 − 200 + 4,300 − 2,000) ÷ 62 = 6,700 ÷ 62 = $108.06 · (b) (3,990 − 200 + 4,300 − 2,000) ÷ 62 = 6,090 ÷ 62 = $98.23 |
| Can I afford it, most | (a) $3,100 · (b) $2,790 | max(0, min(L, A)) |
| Savings screen total (D9) | (a) $500 · (b) $200 | S + SaveNow: (a) 300 + 200 · (b) 0 + 200. The −$310 shows only as Behind, inside L (README §3) |

Check M: (a) 4,600 + 0 = 3,100 + 1,000 + 200 + 300 + 0 = 4,600 ✓ · (b) 3,990 + 0 = 2,790 + 1,000 + 200 + 0 + 0 = 3,990 ✓
Check H (P = Jan 1 under D2): (a) 4,600 = 3,400 + 1,000 + 0 + 200 + 0 + 0 = 4,600 ✓ · (b) 3,990 = 2,790 + 1,000 + 0 + 200 + 0 + 0 = 3,990 ✓

**App today (ran).** Scratch file: `e60.test.mts` (rerun 2026-12-16, same results)
- Nov 30, 9 pm: `monthFigures().left` was (a) 100 and (b) −510. `saving` was 200. `planCorrection().appBalance` was (a) 300 and (b) −310. Today was (a) $100; in (b) there is no Today number (the month is over). `savingsJar().total` was (a) 200 and (b) 0. `cashInHand` returned null in both, so there is no until-payday figure.
- Dec 1, 9 am: `carryInto` was (a) 300 and (b) −310. `left` was (a) 3,100 and (b) 2,790. `billsStillDue` was 1,000. `appBalance` was (a) 4,600 and (b) 3,990. `today.perDay` was (a) 100 and (b) 90, on the month basis. `cashInHand` returned null, so there is no until-payday figure because no December pay is left. `affordCheck().most` was **(a) 3,099.70 and (b) 2,789.70**. `savingsJar().total` was **(a) 500 and (b) −110**.

**Status.** ⚠️ Two numbers differ on Dec 1. Everything else matches.
1. Can I afford it is $0.30 too low (30 days left × $0.01). This is BUG-AFFORD-CENTS (MR-40), a plain bug fix: most = max(0, min(L, A)) exactly (README §6).
2. Savings screen. In (a) it shows $500 = S $300 + SaveNow $200, which is exactly the D9 total. In (b) it shows −$110 = −$310 + $200. The $310 November overspend appears in the jar and also as Behind inside Left: a double count of $310. The target is $200 (S $0 + SaveNow $200). This is core-B9 and SB4 (MR-26), a plain bug fix: a negative carry shows only as Behind (README §3), and the total is S + SaveNow (D9).
3. No until-payday figure. Under D2 there is always a next payday, so A exists ((a) $3,400, (b) $2,790 on Dec 1). No number on screen changes here, because A ≥ L both days.
4. Nov 30 (b). The app shows "over by $310" and a jar of $0. That is the target once SaveNow is floored at 0 (short $310 = over by $310, Savings $0). Read word for word, the README's SaveNow is −$310, which would hide the $310 shortfall (A = $0) and give a Savings total of −$310; see the note above.

### E61. Rent on the 1st, pay on the 15th and the last day (principle 9 across month end, D2)

**Setup.**
- The app is first used on Dec 15, 2026. Nothing is carried from before.
- Pay $2,000 on the 15th and on the last day of every month (direct deposit): Dec 15, Dec 31, Jan 15, Jan 31, and so on.
- Rent $2,400 on the 1st (autopay). The first one the app knows about is Jan 1, 2027 (December's was paid before the app was used).
- No saving goal, no card. Every day the user spends exactly the Today amount.
- The key fact: the Dec 31 paycheck ($2,000) is the only money that comes before the Jan 1 rent ($2,400), and the next pay is on Jan 15. Principle 9 says the $400 gap must be held back from the Dec 15 paycheck.

**By hand (target rules).** Dec 15, morning (Dec 15 pay is in)

| Number | Value | How |
|---|---|---|
| In your bank (B) | $2,000 | Dec 15 pay |
| Received | $2,000 | |
| Expected | $2,000 | Dec 31 |
| Bills still to pay (December) | $0 | the rent belongs to January |
| Next payday P / horizon H | Dec 31 / Jan 15 | H = the later of January's first payday (Jan 15) and the first payday after P (Jan 15) |
| Reserved for bills before payday | $0 | no bill is due before Dec 31, and none is on Dec 31 |
| Ahead (principle 9, D2) | $400 | running total from P to before H: the Dec 31 period (Dec 31–Jan 14) +2,000 − Jan 1 rent 2,400 = −400. The deepest dip is 400 |
| Left to spend this month (L) | $4,000 | 2,000 + 2,000 − 0 |
| Safe to spend until payday (A) | $1,600 | 2,000 − 0 − 400 − 0 − 0 − 0 |
| Safe to spend today | $100 | hand share 1,600 ÷ 16 days (Dec 15–30). The month share 4,000 ÷ 17 = $235.29 is higher |
| Safe to spend today, if D13 is accepted | $51.61 | horizon share = (B 2,000 − 0 − 0 − 0 + repeating pay dated Dec 31..Jan 14, 2,000 − unpaid bills before Jan 15, the Jan 1 rent 2,400) ÷ 31 days (Dec 15–Jan 14) = 1,600 ÷ 31 = 51.612… |
| Can I afford it, most | $1,600 | max(0, min(4,000, 1,600)) |
| Short | $0 | |

Check M: 2,000 + 2,000 = 4,000 + 0 + 0 + 0 + 0 = 4,000 ✓ · Check H: 2,000 = 1,600 + 0 + 400 + 0 + 0 + 0 = 2,000 ✓

**By hand (target rules).** Dec 31, morning (spent 16 × $100 = $1,600; Dec 31 pay is in)

| Number | Value | How |
|---|---|---|
| In your bank (B) | $2,400 | 2,000 − 1,600 + 2,000 |
| Received / Expected | $4,000 / $0 | |
| Left to spend this month (L) | $2,400 | 4,000 − 1,600 |
| Next payday P / horizon H | Jan 15 / Jan 31 | no later December pay, so P is January's first payday (D2). H = the later of Jan 15 and the first payday after P (Jan 31) |
| Reserved for bills before payday | $2,400 | the Jan 1 rent comes before Jan 15 |
| Ahead | $0 | running total from P to before H: the Jan 15 period (Jan 15–30) +2,000, no bills. The Jan 1 rent is already in DueBeforeP, so it is not counted again |
| Safe to spend until payday (A) | $0 | 2,400 − 2,400 − 0 − 0 − 0 − 0 |
| Safe to spend today | $0 | hand share 0 ÷ 15 days (Dec 31–Jan 14). The month share is 2,400 (the last day). D13 only adds a third limit, so it cannot raise this |
| Can I afford it, most | $0 | max(0, min(2,400, 0)) |
| Short | $0 | rent is fully covered |

Check M: 2,400 + 0 = 2,400 + 0 + 0 + 0 + 0 = 2,400 ✓ · Check H: 2,400 = 0 + 2,400 + 0 + 0 + 0 + 0 = 2,400 ✓

Dec 31 is a payday, and Today drops from $100 (Dec 30) to $0. This is the one exception README §5.2 rule 6 allows: the whole new paycheck is held for the Jan 1 rent before the next payday (D2). With D13 the drop goes away: about $51.61 every day from Dec 15 to Jan 14.

**By hand (target rules).** Jan 1, after the rent goes out (nothing spent on Dec 31)

| Number | Value | How |
|---|---|---|
| In your bank (B) | $0 | 2,400 − 2,400 rent |
| Held / Savings S / Bridge | $2,400 / $0 / $0 | December's unspent $2,400 was held on Dec 31 for the Jan 1 rent (it was DueBeforeP), so with D2 it is not December's result: it rolls into January's plan as Held and paid the rent. Carry 0, Moved 0, so S = 0 and Bridge = 0. Savings show nothing, and nothing is "lent" |
| Received / Expected | $0 / $4,000 | Jan 15 + Jan 31 |
| Left to spend this month (L) | $4,000 | 4,000 expected − 2,400 rent + 2,400 Held |
| Next payday P / horizon H | Jan 15 / Feb 15 | H = the later of February's first payday (Feb 15) and the first payday after P (Jan 31) |
| Reserved for bills before payday | $0 | the Jan 1 rent is paid |
| Ahead | $0 | running total from P to before H: the Jan 15 period +2,000 (no bills) → 2,000; the Jan 31 period +2,000 − Feb 1 rent 2,400 → 1,600. It never goes below 0: the Jan 15 pay's spare money covers the Feb 1 gap |
| Safe to spend until payday (A) | $0, nothing short | 0 − 0 − 0 − 0 − 0 − 0 |
| Safe to spend today | $0 | hand share: A 0 over the rest of the run, Jan 1–14 (README §5.2 rule 8) |

Check M: 0 + 4,000 = 4,000 + 0 + 0 + 0 + 0 = 4,000 ✓ · Check H: 0 = 0 + 0 + 0 + 0 + 0 + 0 = 0 ✓ · L − A = 4,000 = Exp 4,000 − (0 − 0 − 0) − (0 − 0) − 0 + 0 ✓

(Before the Held rule, the same $2,400 showed as Savings, all "lent until Jan 15", while the bank held $0. A planner would object to calling money already promised to rent "savings", so README §3 now keeps it in the plan.)

Nothing is short on Jan 1, and nothing changes overnight: on Dec 31 H was Jan 31, on Jan 1 it moves to Feb 15 and picks up the Jan 31 period, but the running total carries the Jan 15 pay's spare $2,000 into it.

**App today (ran).** Scratch files: `e61.test.mts` (the user follows the app's numbers) and `e61b.test.mts` (the same state as the by-hand Dec 31 above). Rerun 2026-12-16, same results.
- Dec 15: `today.waiting.inHand` was **$2,000** (no Ahead). Today was **$125**. `affordCheck().most` was **$1,999.85**. L was $4,000 and B was $2,000.
- When the user follows the app: Today is $125 every day from Dec 15 to Dec 30. On **Dec 31 Today is $2,000**, the whole paycheck in one day; there is no until-payday figure because no December pay is left. From Jan 1 to Jan 14: B is **−$2,400**, `waiting.short` is **$2,400**, and Today is $0 for 14 days.
- At the by-hand Dec 31 state (e61b): Today was **$2,400** and most was **$2,400** (target $0). On Jan 1, if that money was not spent: `carryInto` 2,400, jar 2,400, B 0, inHand 0, short 0.

**Status.** ⚠️ This differs. On Dec 15 the app's A is $400 too high, Today is $25 a day too high, and most is $399.85 too high. On Dec 31 Today is $2,400 (or $2,000 on the app's own path) instead of $0. The result is that the $2,400 rent is not funded on Jan 1 and stays short for 14 days. These are core-B3, INC-5 and BUG-XMONTH (all MR-04), and D2 fixes them. The $0.15 is BUG-AFFORD-CENTS (MR-40). Even the target gives $100 a day and then $0 a day for 15 days; D13 spreads this evenly at $51.61 a day. ✅ On Jan 1 (by-hand state) the app matches: B $0, carry and jar $2,400, in hand $0, nothing short.

### E62. Year-end rollover (Dec 31, 2026 → Jan 1, 2027) with pay every two weeks

**Setup.**
- Budget kept since Nov 1, 2026. Pay $1,500 every other Friday (direct deposit): Nov 6, Nov 20, Dec 4, Dec 18, **Jan 1**, Jan 15, Jan 29, Feb 12. Rent $1,200 on the 1st (autopay). No saving goal, no card.
- November: $300 spent, so November left 3,000 − 1,200 − 300 = $1,500, which carries into December.
- December: $1,500 spent by Dec 30. On Dec 31 the user spends $100.

**By hand (target rules).** Dec 31, 9 am

| Number | Value | How |
|---|---|---|
| In your bank (B) | $1,800 | 1,500 + 3,000 − 1,200 − 1,500 |
| Received / Expected | $3,000 / $0 | Dec 4 + Dec 18 |
| Bills still to pay | $0 | |
| Savings (jar) S | $1,500 | November |
| Left to spend this month (L) | $300 | 3,000 − 1,200 − 1,500 |
| Next payday P / horizon H | Jan 1 / Jan 15 | no later December pay, so P is January's first payday (D2). H = the later of Jan 1 and the first payday after P (Jan 15) |
| Reserved for bills before payday | $0 | the Jan 1 rent is dated on payday P, so it belongs to the Jan 1 pay period, not to DueBeforeP (README §4.2) |
| Ahead | $0 | running total from P to before H: the Jan 1 period (Jan 1–14) +1,500 − Jan 1 rent 1,200 = 300; it never goes below 0 |
| Bridge | $1,500 | max(carry 1,500, 0) + min(Moved 0, 0) |
| Safe to spend until payday (A) | $1,800 | 1,800 − 0 − 0 − 0 − 0 − 0. The $1,500 of savings is lent until payday (the bridge) |
| Safe to spend today | $300 | the month share: the last day of the month gets what is left. The hand share, 1,800 on the run's last day (Dec 31), is higher |
| Can I afford it, most | $300 | max(0, min(300, 1,800)) |

Check M: 1,800 + 0 = 300 + 0 + 0 + 1,500 + 0 = 1,800 ✓ · Check H: 1,800 = 1,800 + 0 + 0 + 0 + 0 + 0 = 1,800 ✓
At midnight: $100 was spent, so December's $200 that is left goes to savings, and S = 1,500 + 200 = $1,700. Nothing resets because the year changes (README §2.2).

**By hand (target rules).** Jan 1, 2027, 9 am

| Number | Value | How |
|---|---|---|
| Received | $1,500 | Jan 1 pay |
| Expected | $3,000 | Jan 15 + Jan 29 (January has three paydays; every pay counts, README §4.1) |
| Bills still to pay | $0 | rent paid by autopay today |
| In your bank (B) | $2,000 | 1,800 − 100 + 1,500 − 1,200 |
| Savings (jar) S / Bridge | $1,700 / $1,700 | carry 1,500 (Nov) + 200 (Dec); Moved = 0 |
| Left to spend this month (L) | $3,300 | 4,500 − 1,200 |
| Next payday P / horizon H | Jan 15 / Feb 12 | H = the later of February's first payday (Feb 12) and the first payday after P (Jan 29) |
| Reserved for bills before payday | $0 | |
| Ahead | $0 | running total from P to before H: Jan 15 period +1,500, no bills → 1,500; Jan 29 period +1,500 − Feb 1 rent 1,200 → 1,800. It never goes below 0 |
| Safe to spend until payday (A) | $2,000 | 2,000 − 0 − 0 − 0 − 0 − 0 |
| Safe to spend today | $106.45 | month share 3,300 ÷ 31 = 106.4516…. The hand share 2,000 ÷ 14 = $142.86 is higher, so the month share is used |
| Can I afford it, most | $2,000 | max(0, min(3,300, 2,000)) |

Check M: 2,000 + 3,000 = 3,300 + 0 + 0 + 1,700 + 0 = 5,000 ✓ · Check H: 2,000 = 2,000 + 0 + 0 + 0 + 0 + 0 = 2,000 ✓

**App today (ran).** Scratch file: `e62.test.mts` (rerun 2026-12-16, same results)
- `summarizeMonth` paydays: Nov 6, 20; Dec 4, 18; Jan 1, 15, 29; Feb 12, 26. These are exact across the year change.
- Dec 31, 9 am: B 1,800, L 300, Today $300, most $300, jar 1,500. `cashInHand` returned null (no December pay left). At 10 pm: L 200.
- Jan 1, 9 am: `carryInto` 1,700, jar 1,700, B 2,000, L 3,300, expected 3,000, `waiting.inHand` 2,000, Today $106.45 (month basis). `affordCheck().most` was **$1,999.87**.

**Status.** ✅ This matches, with one exception: most is $0.13 too low on Jan 1 (13 days × $0.01). That is BUG-AFFORD-CENTS (MR-40), a plain bug fix (README §6). On Dec 31 the app has no until-payday figure, while the README gives A = $1,800 (D2; the Jan 1 rent is covered by the Jan 1 pay). No number on screen changes, because Today and most are on the month basis that day. README §4.2's horizon (H = Jan 15 on Dec 31) means the Jan 1 → Jan 14 period is checked even though P is next month's first payday; here the Jan 1 pay covers it.

### E63. Leap year: February 2028 (29 days)

**Setup.**
- Pay $3,490 on the 1st (direct deposit).
- Bills not on autopay: phone $100 on the 29th, internet $100 on the 30th, gym $100 on the 31st, every month. Insurance $290 once a year, first due Feb 29, 2024.
- Budget kept since January 2028. Nothing is carried into February. No saving goal.
- The user spends exactly Today's amount from Feb 1 to Feb 27 (27 × $100 = $2,700) and $100 on Feb 28.
- Rule for due dates (README §2.2): when a month does not have the item's day, the item falls on that month's last day. A yearly Feb 29 item falls on Feb 28 in common years.
  - Feb 2028: phone, internet, gym and insurance are all due Feb 29.
  - Feb 2027 (28 days): all due Feb 28, including the insurance, because 2027 has no Feb 29.
  - Mar 2028: phone on the 29th, internet on the 30th, gym on the 31st. Feb 2029: all on Feb 28.

**By hand (target rules).**

| Number | Value | How |
|---|---|---|
| L on Feb 1, 2028 | $2,900 | 3,490 − (3 × 100 + 290) |
| A on Feb 1, 2028 | $2,900 | P = Mar 1 (D2); 3,490 − 590 bills before P; Ahead 0 (the Mar 1 pay covers March's 300) |
| Safe to spend today, Feb 1, 2028 | $100.00 | 2,900 ÷ 29 days, on both the month and the hand basis (the run is Feb 1–29 either way) |
| Same budget, Feb 1, 2027 | $103.57 | 2,900 ÷ 28 = 103.571… |
| In your bank (B), Feb 28, 2028 | $790 | 3,490 − 2,700 |
| Received / Expected | $3,490 / $0 | |
| Bills still to pay | $590 | all four on Feb 29 |
| Left to spend this month (L) | $200 | 2,900 − 2,700 |
| Next payday P / horizon H | Mar 1 / Apr 1 | no later February pay (D2). H = the later of Mar 1 and the first payday after P (Apr 1) |
| Reserved for bills before payday | $590 | all four are dated before Mar 1 |
| Ahead | $0 | running total from P to before H: the Mar 1 period (Mar 1–31) +3,490 − its bills 300 = 3,190; it never goes below 0 |
| Safe to spend until payday (A) | $200 | 790 − 590 − 0 − 0 − 0 − 0 |
| Safe to spend today, Feb 28 | $100 | 200 ÷ 2 days (Feb 28, Feb 29), on both bases |
| Can I afford it, most | $200 | max(0, min(200, 200)) |
| Feb 29, 10 pm (bills ticked, $60 spent) | L $40, B $40 | 200 − 100 − 60; 790 − 100 − 590 − 60 |
| Mar 1 | S $40, L $3,190, Today $102.90 | 3,490 − 300; 3,190 ÷ 31 = 102.903…. The hand share (40 + 3,490 − 300) ÷ 31 = 3,230 ÷ 31 = $104.19 is higher |

Check M (Feb 28): 790 + 0 = 200 + 590 + 0 + 0 + 0 = 790 ✓ · Check H: 790 = 200 + 590 + 0 + 0 + 0 + 0 = 790 ✓

**App today (ran).** Scratch file: `e63.test.mts` (rerun 2026-12-16, same results)
- `occurrencesForMonth` due days match the setup in all five months (Feb 2027, Mar 2027, Feb 2028, Mar 2028, Feb 2029), the yearly insurance included.
- Today on Feb 1, 2028 was $100. Today on Feb 1, 2027 was $103.57.
- Feb 28: B 790, `billsStillDue` 590, L 200, Today $100. `affordCheck().most` was **$199.99**.
- Feb 29: Today $100. At 10 pm: L 40, B 40.
- Mar 1: `carryInto` 40, L 3,190, Today $102.90.
- Side check: a twice-monthly item on the 29th and 31st appears **only once** in Feb 2027 and Feb 2028.

**Status.** ✅ The leap-day dates, daily shares and month end all match. ⚠️ Can I afford it is $0.01 too low (BUG-AFFORD-CENTS (MR-40), README §6). ⚠️ Side issue: a twice-monthly pair whose two days both fall past the end of February merges into one payment (INC-11 (MR-47)). README §2.2 now settles it: when both land on the same day, the earlier one moves to the day before. So the 29th/31st item is due Feb 28 and Feb 29 in 2028, and Feb 27 and Feb 28 in 2027. Plain bug fix, no D number.

### E64. Currency precision: the same budget in yen (0 decimals) and Kuwaiti dinar (3 decimals)

**Setup.** Amounts are written in minor units n: ¥n for yen, n fils = n/1000 KD for dinar.
- Pay 250,000 on the 1st of each month from Dec 1 (direct deposit). Rent 80,000 on the 1st of each month from Dec 1 (autopay). Monthly saving 30,000. One purchase of 130,000 on Dec 24. Budget kept since November, nothing carried.
- In yen: ¥250,000 / ¥80,000 / ¥30,000 / ¥130,000. In dinar: KD 250.000 / 80.000 / 30.000 / 130.000.
- Dec 25 morning: 7 days are left (Dec 25–31). The user then spends exactly Today's amount each day.

**By hand (target rules).** Dec 25, morning

| Number | Value | How |
|---|---|---|
| In your bank (B) | 40,000 (¥40,000 / KD 40.000) | 250,000 − 80,000 − 130,000 |
| Received / Expected | 250,000 / 0 | Dec 1 pay; no more pay in December |
| Bills still to pay | 0 | the December rent went out Dec 1; the Jan 1 rent belongs to January |
| Saving this month (SaveM) / saved so far (SaveNow) | 30,000 / 30,000 | The Dec 1 pay's share = 30,000 × 250,000 ÷ (250,000 + 0) = 30,000: no repeating pay is still expected, so the shares sum to SaveM. The pay has 250,000 − 80,000 = 170,000 left after its own period's bills. Caps: 30,000 + min(L, 0) = 30,000; max(0, 40,000 − 0 − 0 − 0 − 0) = 40,000 |
| Left to spend this month (L) | 10,000 | 250,000 − 80,000 − 130,000 − 30,000 |
| Next payday P / horizon H | Jan 1 / Feb 1 | no later December pay (D2). H = the later of Jan 1 and the first payday after P (Feb 1) |
| Reserved for bills before payday | 0 | the Jan 1 rent is dated on payday P, so it belongs to the Jan 1 pay period, not to DueBeforeP (README §4.2) |
| Ahead | 0 | running total from P to before H: the Jan 1 period +250,000 − Jan 1 rent 80,000 = 170,000; it never goes below 0 |
| Safe to spend until payday (A) | 10,000 | 40,000 − 0 − 0 − 30,000 − 0 − 0 |
| Short | 0 | |
| Safe to spend today, Dec 25 | 1,429 (¥1,429 / KD 1.429) | The Dec 24 purchase overspent, so the run's money, 10,000, is shared again over Dec 25–31: exact share s = 10,000 ÷ 7 = 1,428.571…. Today = round-half-away(10,000 − 6 × s) = round(1,428.571…) = 1,429. Month and hand runs both end Dec 31 |
| The 7 days | 1,429, 1,428, 1,429, 1,428, 1,429, 1,428, 1,429 = 10,000 | README §5.3: today = round(money left in the run − s × days after today), s stays 1,428.571…. Dec 25: 10,000 − 8,571.43 = 1,428.57 → 1,429. Dec 26: 8,571 − 7,142.86 = 1,428.14 → 1,428. Dec 27: 7,143 − 5,714.29 = 1,428.71 → 1,429. Dec 28: 5,714 − 4,285.71 = 1,428.29 → 1,428. Dec 29: 4,286 − 2,857.14 = 1,428.86 → 1,429. Dec 30: 2,857 − 1,428.57 = 1,428.43 → 1,428. Dec 31, the last day, gets the rest: 1,429. Four of 1,429 and three of 1,428: 5,716 + 4,284 = 10,000. Spending 1,429 against an allowance of 1,428.57… is never a whole minor unit over, so nothing is re-spread (README §5.2 rule 3). The same in every currency |
| Can I afford it, most | 10,000 (¥10,000 / KD 10.000) | max(0, min(10,000, 10,000)), exact. Here most = L, as README §6 says: no pay still to come, no next-month bill before P, Ahead 0, no card credit |
| Dec 31, night | L 0, B 30,000 = saving | not one yen or fil is created or lost |

Check M (both currencies, Dec 25): 40,000 + 0 = 10,000 + 0 + 30,000 + 0 + 0 = 40,000 ✓ · Check H: 40,000 = 10,000 + 0 + 0 + 30,000 + 0 + 0 = 40,000 ✓ · Dec 31, night: M 30,000 + 0 = 0 + 0 + 30,000 + 0 + 0 = 30,000 ✓ · H 30,000 = 0 + 0 + 0 + 30,000 + 0 + 0 = 30,000 ✓

Pay and rent are both automatic on Jan 1. If the rent posts a few hours before the pay, the bank dips below 0 for those hours; under README §4.2 a bill on a payday is that payday's to cover, so nothing is held for it in December.

**App today (ran).** Scratch files: `e64.test.mts` and `e64b.test.mts` (rerun 2026-12-16, same results)
- Dec 25: L 10,000 / 10.000, B 40,000 / 40.000, bills still due 0, SaveM 30,000, Today ¥1,429 / KD 1.429 on the month basis. `cashInHand` returned null (no December pay left), so there is no until-payday figure.
- Daily amounts in yen: **1,429, 1,429, 1,428, 1,429, 1,428, 1,429, 1,428**. In dinar (and in US dollars): 1,429, 1,428, 1,429, 1,428, 1,429, 1,428, 1,429. Both add up to exactly 10,000. On Dec 31 at night, L is 0 and B is 30,000, which equals the saving.
- `affordCheck().most`: **¥9,999** and **KD 9.940** (the same budget in USD gives **$99.93**).
- `cleanAmount(30.125)` with KWD active gives **30.13**.

**Status.** ✅ No money is created or lost in any currency. ✅ L, B and A match: the app has no until-payday figure, but A = L = 10,000, so no number on screen changes. ⚠️ Can I afford it is too low by ¥1, 60 fils and 7 cents. The rule keeps $0.01 in major units per remaining day, and in USD a floating-point cent comes on top. This is BUG-AFFORD-CENTS (MR-40), fixed by README §6. ⚠️ Daily order: dinar and US dollars already give the README §5.3 order. Yen gives 1,429, 1,429, 1,428, … (same total, ±1 unit on days 2–7). The cause is that `rolling()` re-spreads when spending passes the allowance by a fixed 0.005 in major units (monthSummary.ts:649 and :660): the 0.43-unit rounding excess counts as overspending in yen (0.43 > ¥0.005) but not in fils or cents, so yen is re-spread every day as money left ÷ days left. Under the README a re-spread needs at least one minor unit (README §2.1, §5.2 rule 3), so all three currencies give the dinar order. This is the same cause as INC-13 (MR-53), a plain bug fix. ⚠️ Side issue: a 3-decimal saving goal is rounded to 2 decimals, so 30.125 becomes 30.130 and creates 5 fils of saving. This is SB9 (MR-54), a plain bug fix under README §2.1 (an amount is rounded once, to the currency's own unit).

### E65. A daylight saving time change does not shift days (US, March 2027)

**Setup.**
- The phone is set to New York time. On Sunday, Mar 14, 2027 the clocks jump from 2:00 to 3:00, so the day has 23 hours. I also checked Sunday, Nov 7, 2027, a 25-hour day.
- Pay A $1,500 on the 1st and Pay B $1,600 on the 16th (direct deposit). No bills, no saving. Budget kept since February, nothing carried.
- The user spends exactly Today's amount every day. On Mar 14 it is split: $50 at 1:30 am (before the jump) and $50 at 3:30 am (after).

**By hand (target rules).**

| Number | Value | How |
|---|---|---|
| Month share | $100 | 3,100 ÷ 31 |
| Hand share, Mar 1–15 | $100 | 1,500 ÷ 15 |
| In your bank (B), at the start of Mar 14 | $200 | 1,500 − 13 × 100 |
| Received / Expected | $1,500 / $1,600 | |
| Left to spend this month (L) | $1,800 | 3,100 − 1,300 |
| Next payday P / horizon H | Mar 16 / Apr 1 | H = the later of April's first payday (Apr 1) and the first payday after P (Apr 1) |
| Reserved for bills before payday / Ahead | $0 / $0 | no bills at all |
| Safe to spend until payday (A) | $200 | 200 − 0 − 0 − 0 − 0 − 0 |
| Safe to spend today | $100 | 1,800 ÷ 18 days left in the month; 200 ÷ 2 days to payday (Mar 14, 15) |
| Can I afford it, most | $200 | max(0, min(1,800, 200)) |
| Whole month | 31 × $100 = $3,100 | the month ends with L 0 and B 0 |

Check M: 200 + 1,600 = 1,800 + 0 + 0 + 0 + 0 = 1,800 ✓ · Check H: 200 = 200 + 0 + 0 + 0 + 0 + 0 = 200 ✓

**App today (ran).** Scratch file: `e65.test.mts`, run with TZ=America/New_York and again with TZ=UTC.
- Today was $100 at 0:30, 1:30, 3:30, noon and 23:30 on Mar 13, 14 and 15. None of the 46 readings in March differed. Days left was 18, and days to payday was 2.
- Mar 14 at 3:30 am: B 200, L 1,800, expected 1,600, inHand 200, short 0. The amounts handed out add up to $3,100, and the month ends with L 0 and B 0.
- November: none of the 45 readings differed from $100, and the amounts handed out add up to $3,000.
- `affordCheck().most` on Mar 14 was **$199.98**.
- Side check (scratch file `e65tz.test.mts`): an entry saved at noon on Dec 31, 2026 in New York is read as **Jan 1, 2027** on a phone set to Auckland time. It moves from December's spending to January's.

**Status.** ✅ The daylight saving change shifts no days or amounts. ⚠️ Can I afford it is $0.02 too low (BUG-AFFORD-CENTS (MR-40), plus a floating-point cent; README §6). ⚠️ Side issue, not daylight saving: changing the phone's time zone moves entries to another day or month, and in a shared budget two partners in different zones see different months. README §2.2 says an entry belongs to the local day it was made for, so the app breaks that rule: the entry should stay on Dec 31. This is MR-59, covered by D11 (MR-52 is only the sync filing).


---

## Worked examples E70–E80: the user's decisions of 2026-12-17 (D19–D24)

Written by the rules stage on 2026-12-17, by hand under README.md (rules version 2, §8.4), and recomputed by the independent rules review the same day. **Every amount is in minor units (cents)**: 230000 means $2,300.00. Nothing here was run against the app; these are the target figures for the reference models and the app. The D23 cash series (E70, E75–E79) were rechecked with a throwaway calculator that only adds the listed amounts on their days. It knows nothing of the app or the models.

Common notes:
- "Today" is the reading day. cash(t) is README §4.2, A = min cash(t) over [today, H − 1], E_min = P ⊕ 1 month, Cap = (today ⊕ 13 months) − 1 day, d* = the latest day up to Cap with the lowest cash(t), H = max(E_min, d*) + 1 day.
- Dec 17, 2026 is a Thursday, so Dec 18 2026 and Jan 1 2027 are Fridays.
- Check M: B + Exp = L + Due + SaveM + S + C + U. Check H: B = A + DueBeforeP + Ahead + SaveHeld + max(C, 0) + max(S, 0) + U − LB, with LB = 0 (D20).

---

### E70. D19: pay due on the balance's own day (Yes, No, and unanswered)

**Setup.**
- Budget set up Wed Dec 2, 2026 at 07:00 with a balance of 100000 (balance K0). The rent of Dec 1 is before the first day of use, so it is history.
- Pay A: 200000 monthly on the 15th, waits for a tick. Rent 120000 on the 1st. Phone 5000 on the 20th. Monthly saving (Goal) 20000. No card, no savings.
- Spending Dec 2–14: 70000 in all, each entered on its day.
- Tue Dec 15 at 08:00: Update balance (K1). Pay A is due that day, so D19 asks "Is Pay A already in this balance?".

**Figures common to every case.** Before K1 the entries give 100000 − 70000 = 30000. SaveM(Dec) = min(20000, Dec pay 200000) = 20000 (pay in question also counts here). P = Jan 15 (Dec 15 is today). DueBeforeP = phone Dec 20 5000 + rent Jan 1 120000 = 125000. Later pay is net of its share: Jan 15 and Feb 15 are each 200000 − 20000 = 180000; the share stands, because 200000 − (5000 + 120000) = 75000 ≥ 20000. E_min = Feb 15, so H ≥ Feb 16.

**Case Y: typed 230000, answered Yes** (the pay came in at 06:00).

| Number | Value | How |
|---|---|---|
| B⁻(K1) | 230000 | 30000 + Pay A 200000 (inside, answered Yes) |
| correction(K1) | 0 | 230000 − 230000 |
| B | 230000 | X_K1 |
| Rcv / Exp | 200000 / 0 | |
| Due | 5000 | phone Dec 20 |
| corrections(Dec) | 100000 | K0 100000 + K1 0 |
| L | 205000 | 200000 + 0 + 100000 − (70000 + 5000) − 20000 + R 0 |
| SaveNow / SaveHeld | 20000 / 20000 | share 20000 × 200000 ÷ 200000; caps: SaveM + min(L, 0) = 20000; B − DueBeforeP − Ahead = 105000 |
| cash(t) | 210000 Dec 15–19 · 205000 Dec 20 · **85000 Jan 1–14** · 265000 Jan 15 · 260000 Jan 20 · 140000 Feb 1 · 320000 Feb 15 · then +55000 a month | B − SaveHeld = 210000, then the bills and the net pay |
| d* / E / H | Jan 14 / Feb 15 / Feb 16 | lowest 85000, last reached Jan 14; E = max(Feb 15, Jan 14) |
| A / Ahead / Short | **85000** / 0 / 0 | cash(P − 1) = 85000; nothing later is lower |

Check M: 230000 + 0 = 205000 + 5000 + 20000 + 0 + 0 + 0 ✓. Check H: 230000 = 85000 + 125000 + 0 + 20000 ✓.

**Case N: typed 30000, answered No** (the pay has not come yet).

| Number | Value | How |
|---|---|---|
| B⁻(K1), correction, B | 30000, 0, 30000 | Pay A is not inside |
| Rcv / Exp | 0 / 200000 | still to come (in the plan only) |
| L | 205000 | 0 + 200000 + 100000 − 75000 − 20000. The same plan as Y |
| SaveNow | 0 | no income received |
| cash(t) | 30000 Dec 15–19 · 25000 Dec 20 · **−95000 Jan 1–14** · 85000 Jan 15 · … | due today and unticked, so not counted (D1) |
| A / Short / run-out | −95000 / 95000 / Jan 1 | "short 950.00 until Jan 15" |

Check M: 30000 + 200000 = 205000 + 5000 + 20000 ✓. Check H: 30000 = −95000 + 125000 + 0 + 0 ✓.

At 12:00 Pay A is ticked for 200000. It was answered No, so this is **new money**: B = 230000 from 12:00, Rcv 200000, Exp 0. Every figure becomes Case Y's (L 205000, SaveHeld 20000, A 85000), and today's amount is re-spread from 12:00 (§5.1).

**Case U1: typed 230000, no answer** (a partner's older phone gave the balance; the pay was in fact inside).

| Number | Value | How |
|---|---|---|
| Pay A | in question | not in Rcv, not in Exp; adds nothing to B |
| B⁻(K1), correction | 30000, **+200000** | in question is not inside B⁻; the money is in X_K1, so the correction holds it |
| B | 230000 | |
| Rcv / Exp | 0 / 0 | |
| corrections(Dec) | 300000 | |
| L | **205000** | 0 + 0 + 300000 − 75000 − 20000. Counting Pay A as expected as well would give 405000: twice |
| SaveNow / SaveHeld | 20000 / 20000 | in-question share 20000 × 200000 ÷ (0 + 0 + 200000); cap B − DueBeforeP = 105000 |
| A | **85000** | as Case Y |

Check M: 230000 + 0 = 205000 + 5000 + 20000 ✓. Check H: 230000 = 85000 + 125000 + 0 + 20000 ✓. L and A equal the true (Yes) figures.

Pay A is ticked at 12:00 with no answer. It has arrived, so Rcv = 200000. It is cautiously inside K1: B⁻ = 230000, correction 0, B 230000, L 205000, A 85000. Nothing moves; the app asks "Was it already in the balance you gave at 8:00?".

**Case U2: typed 30000, no answer** (the pay had not come; the question was never seen).

| Number | Value | How |
|---|---|---|
| B, correction | 30000, 0 | |
| Rcv / Exp | 0 / 0 | in question |
| L | 5000 | 0 + 0 + 100000 − 75000 − 20000. Lower than the truth (205000) by the pay: cautious |
| SaveNow | 0 | in-question share 20000, but cap B − DueBeforeP − Ahead = 30000 − 125000 → 0 |
| A | −95000 | as Case N |

Pay A is ticked at 12:00 with no answer. It is cautiously inside K1: B stays 30000; B⁻ = 230000, so the correction is −200000; Rcv 200000. L = 200000 + (100000 − 200000) − 75000 − 20000 = 5000, A = −95000. Nothing is overstated. The answer "No, it came after" makes B 230000 from 12:00, the correction 0, L 205000 and A 85000: Case Y's figures, with the pay counted once.

**What this shows.** In every case the money is counted once. Unanswered, nothing is ever above the true figure, and no pay is shown as arrived until it is ticked or answered.

---

### E71. D19: bills due on the balance's own day (one by hand, one on autopay)

**Setup.**
- Budget set up Tue Dec 1, 2026 at 07:00 with a balance of 80000 (K0).
- Gym 3000 on the 15th (ticked by hand). Internet 6000 on the 15th (autopay). Pay 100000 monthly on the 28th. Goal 0.
- Spending Dec 1–14: 21000.
- Tue Dec 15 at 09:00: Update balance (K1). Both bills are due that day. Before K1 the entries give 80000 − 21000 = 59000. P = Dec 28; Exp(Dec) = 100000.

| | **Yes, both already out** (typed 50000) | **No, neither yet** (typed 59000) | **No answer** (typed 50000; both were in fact out) |
|---|---|---|---|
| B⁻(K1) | 50000 | 59000 | 59000 (still due: not inside) |
| correction(K1) | 0 | 0 | **−9000** |
| B (Dec 15) | 50000 | 59000 | 50000 |
| bills paid / Due | 9000 / 0 | 0 / 9000 | 0 / 9000 |
| L | 150000 = 100000 + 80000 − 21000 − 9000 | 150000 = 100000 + 80000 − 21000 − 9000 (Due) | **141000** = 100000 + 71000 − 21000 − 9000 |
| cash(Dec 15) = A | 50000 | 59000 − 9000 = 50000 | 50000 − 9000 = **41000** |
| Check M | 50000 + 100000 = 150000 + 0 ✓ | 59000 + 100000 = 150000 + 9000 ✓ | 50000 + 100000 = 141000 + 9000 ✓ |

After Dec 15:
- **No:** the internet autopay is paid at the end of Dec 15, so on Dec 16 B = 53000 and Due = 3000 (the gym, until it is ticked).
- **No answer:** an unanswered autopay is not taken from B (README D19 point 4), so on Dec 16 B = 50000, Due 9000, L 141000 and A = 50000 − 9000 = 41000. Check M: 50000 + 100000 = 141000 + 9000 ✓. The 9000 is held once more than needed, but B is still the typed 50000 and nothing is counted twice. (Taking the autopay out at the end of Dec 15 would make B 44000: the internet payment counted twice, once inside the typed balance and once again.)
- **The user answers Yes on Dec 16:** both bills are inside K1, so B⁻ = 50000 and the correction is 0. The autopay does not come out again: B = 50000, Due 0, L 150000, A 50000. These are the "Yes" column's figures.

---

### E72. D20: a legacy budget migrated, then migrated again

**Setup (the released app, rules version 1).**
- Set up Tue Sep 1, 2026 at 08:00 with a balance of 20000 (K0; the released app stored the difference +20000, `adjustmentTo` 200.00). Carry-over from Sep 2026.
- Pay 300000 monthly on the 5th (waits for a tick). Internet 10000 monthly on the 15th (by hand). From Dec the monthly saving is 20000.
- **Sep:** pay ticked; spending 240000; internet never ticked.
- **Oct:** pay ticked; internet ticked; spending 200000 by Oct 19. Oct 20 at 10:00 the balance is typed 158500 (K1). The entries said 160000, so the released app stored −1500 ("Spending not tracked"). Then spending 120000 more after K1, and a jar move of 5000 on Oct 25 (a pre-release build).
- **Nov:** nothing entered or ticked.
- **Dec:** pay Dec 5 ticked; spending 90000 by Dec 9.
- Thu Dec 10 at 09:00: version 2 opens the budget for the first time.

**Legacy months (§10.3):**

| Month | money in | money out | net moves | v1(m) |
|---|---|---|---|---|
| Sep | pay 300000 + correction 20000 | spending 240000 + internet 10000 (unpaid, counted as spent) | 0 | **70000** |
| Oct | pay 300000 | spending 320000 + internet 10000 + correction 1500 | 5000 | **−36500** |
| Nov | – | – | – | **0** (nothing entered) |

- V = 70000 − 36500 + 0 = **33500**, netted.
- S_legacy = max(33500, 0) + Moved 5000 = **38500**. R_legacy = min(33500, 0) = **0**.
- For comparison, the per-month split this replaces would give S 75000 and R −36500. That is not what the released app showed.
- B at the end of Oct = 158500 − 120000 = 38500 = S_legacy, as it must be: L(Nov) = 0.

**Run 1 (Dec 10, 09:00).**

| Step | Reads | Writes |
|---|---|---|
| M1 | `rolloverFrom` absent | `rolloverFrom` = Dec 10, 2026 09:00 (server time) |
| M2 | Sep–Nov entries, carry Sep 2026 | `legacy` = { net: 335.00, moved: 50.00, carryStart: 24320 (Sep 2026), through: 24322 (Nov 2026), at: Dec 10 09:00 } |
| M3 | K0: B⁻ = 0, stored +20000; nothing entered after it for an earlier moment; nothing due Sep 1 | K0 `balanceAnchor` = 200.00 |
| M3 | K1: B⁻ = 20000 + (300000 − 240000 − 10000) + (300000 − 200000 − 10000) = 160000; stored −1500 | K1 `balanceAnchor` = 160000 − 1500 = 1585.00 (equal to its `adjustmentTo` here) |
| M4 | M1–M3 done | `rulesVersion` = 2 |

**The figures right after run 1** (Dec 10):

| Number | Value | How |
|---|---|---|
| B | 248500 | 38500 + 300000 − 90000 |
| Rcv / Exp / Due | 300000 / 0 / 10000 | internet Dec 15 |
| SaveM / SaveHeld | 20000 / 20000 | Dec 5 share; cap 248500 − 10000 − 0 − 38500 = 200000 |
| S / R | 38500 / 0 | from the legacy months; no month finished since |
| L | 180000 | 300000 − 90000 − 10000 − 20000 |
| P | Jan 5 | |
| cash(t) | 190000 Dec 10–14 · **180000 Dec 15–Jan 4** · 460000 Jan 5 · … rising | 248500 − 20000 − 38500 = 190000; Jan 5 pay net of its share 280000 |
| A | **180000** | LB = 0: the 38500 of savings is never cash. The retired bridge would have shown 218500 until Jan 5 |

Check M: 248500 + 0 = 180000 + 10000 + 20000 + 38500 + 0 + 0 ✓. Check H: 248500 = 180000 + 10000 + 0 + 20000 + 0 + 38500 + 0 − 0 ✓.

**Run 2 (Dec 10, 09:05, the partner's phone).**
- M1: `rolloverFrom` present, so it writes nothing.
- M2: `legacy` present, so it writes nothing. Check: V worked out now = 33500 = `legacy.net` ✓.
- M3: K0 and K1 have anchors, so it writes nothing.
- M4: already 2, so it writes nothing.
- **Nothing is written.** Every figure above is unchanged, at every check moment. This is the idempotency test.

**Later edits (D22 with D20).**
- Dec 12: the user deletes an Oct 8 spend of 4000, entered on Oct 8, so before K1.
  - correction(K1) = 158500 − 164000 = −5500.
  - v1(Oct) = 300000 − (316000 + 10000 + 5500) − 5000 = −36500, unchanged. V, S and B are unchanged.
- Had the user instead deleted an Oct 26 spend of 4000 (after K1):
  - B = 252500 and v1(Oct) = −32500, so V = 37500 and S = 42500.
  - L = 180000 and A = 180000. Check M: 252500 = 180000 + 10000 + 20000 + 42500 ✓.
  - This is a change the user made to a legacy month, so it is not silent.

---

### E73. D21: refund to the card, payment above what is owed, the credit used later

**Setup.**
- Set up Tue Dec 1, 2026 at 07:00 with a balance of 100000. The card question (D17) is answered "nothing owed" (a set of 0).
- No repeating pay and no bills, so only the card moves the numbers (D23: A = B − max(C, 0)). Goal 0.

| When | Event | C | B | L | A | Why |
|---|---|---|---|---|---|---|
| Dec 3 | card purchase 10000 | 10000 | 100000 | 90000 | 90000 | spending; held as owed |
| Dec 5 | refund to the card 3000 | 7000 | 100000 | 93000 | 93000 | refunds reduce the debt first |
| Dec 8 | card payment 10000, not answered | **−3000** | 90000 | 93000 | 90000 | verified debt max(7000, 0) = 7000; extra 3000 is a **credit** (default). L = B − C = 90000 + 3000. A holds max(C, 0) = 0, and the credit is not cash |
| Dec 10 | card purchase 5000 | 2000 | 90000 | 88000 | 88000 | the credit 3000 is used first; 2000 is new debt |

Check M on Dec 10: B 90000 + Exp 0 = L 88000 + Due 0 + SaveM 0 + S 0 + C 2000 + U 0 ✓. On Dec 8: L − A = 3000 = max(−C, 0) (§6) ✓.

**If the user answers on Dec 8 "No, I owed more"** (previously untracked debt):
- The 3000 is Older card balance paid on Dec 8: not spending, but it lowers L. C after = 7000 − (10000 − 3000) = 0.
- Dec 8: B 90000, L 90000, A 90000.
- Dec 10: C 5000, L 85000, A 85000.
- Check M: 90000 = 85000 + 5000 ✓.

**Class C (MR-33).** Income 300000, buy 10000, refund 3000, pay 10000: C = −3000 credit, so typing the real 290000 books nothing and L = 293000. This is MR-33's expectation. The old D15 default (an older balance, L 290000) is withdrawn.

---

### E74. D22: entries dated before a balance are deleted, edited and added

**Setup.**
- Set up Tue Dec 1, 2026 at 07:00 with a balance of 100000 (K0). Rent 50000 monthly on the 5th (by hand). Pay 200000 monthly on the 28th. Goal 0.
- Dec 3: coffee 2000. Dec 5: rent ticked 50000.
- Thu Dec 10 at 09:00: balance typed 45000 (K1).

| Moment | Change | B⁻(K1) | correction(K1) | B | Due | L | A | Old app (stored difference) |
|---|---|---|---|---|---|---|---|---|
| Dec 10 | balance 45000 | 48000 | −3000 | 45000 | 0 | 245000 = 200000 (Exp) + 97000 − 2000 − 50000 | 45000 | B 45000 |
| Dec 12 | delete the coffee (entered Dec 3) | 50000 | −5000 | **45000** | 0 | 245000 = 200000 + 95000 − 50000 | 45000 | **B 47000 ✗** (class E) |
| Dec 13 | edit the rent tick to 48000 (the bank took 48000) | 52000 | −7000 | **45000** | 2000 (the rest of the rent) | 243000 = 200000 + 93000 − 48000 − 2000 | 43000 | B 49000 ✗ |
| Dec 14 | delete the rent tick | 100000 | −55000 | **45000** | 50000 | 195000 = 200000 + 45000 − 50000 | **−5000**: short 50.00 until Dec 28; run-out today | B 97000 ✗ |

Every row: Check M: 45000 + 200000 = L + Due (245000 + 0; 243000 + 2000; 195000 + 50000) ✓.

- **What moved legitimately:** spending history (the coffee leaves Spent, and "Spending not tracked" grows), and an obligation (rent due again).
- **What never moved:** B, which stays the 45000 the bank showed at K1.
- Deleting the rent tick says the rent was not paid. The bank still shows 45000, so that money is gone elsewhere, and the rent is still owed. L falls.

**An entry added after K1 for an earlier day (D7).**
- Dec 15: lunch 1500, dated Dec 8, created after K1.
- Unanswered: it is cautiously not inside K1 (D7). It moves B just after K1, so B at K1 stays 45000 and B from then on is 43500. L = 193500.
- Answered Yes: it is inside K1, so B⁻ = 98500 and the correction is −53500. B = 45000 and L = 200000 + 46500 − 1500 − 50000 = 195000.

---

### E75. D23: weekly pay

**Setup.** Today Thu Dec 17, 2026. B = 60000. Pay 50000 every Friday from Dec 18. Rent 180000 on the 1st. Car insurance 60000 yearly on Feb 10. Goal 0. P = Dec 18; E_min = Jan 18; Cap = Jan 16, 2028.

**cash(t):**
- Dec 17: 60000; Dec 18: 110000; Dec 25: 160000.
- **Jan 1: 30000** (+50000 − 180000); Jan 8, 15, 22 and 29: +50000 each, to 230000.
- Feb 1: 50000; Feb 5: 100000; **Feb 10: 40000**; Feb 12, 19 and 26: +50000 each, to 190000.
- **Mar 1–4: 10000**; Mar 5: 60000 …; Apr 1: 30000; May 1: 100000. Never lower after that.

February has four Fridays after the 1st (200000) against 240000 of obligations, so January's fifth Friday has to carry it.

| | Old horizon (D2) | D23 |
|---|---|---|
| H | Jan 1 (the later of Jan 1 and Dec 25) | E = max(Jan 18, d* Mar 4) = Mar 4 → **H = Mar 5** |
| A | 60000 (min over Dec 17–31) | **10000** |
| Ahead | 0 | cash(P − 1) 60000 − 10000 = 50000 |

Check H: 60000 = 10000 + DueBeforeP 0 + 50000 + 0 ✓. The old horizon let all 600.00 look safe. Spent now, it would leave Mar 1 short by 500.00.

---

### E76. D23: biweekly pay

**Setup.** Today Dec 17, 2026. B = 120000. Pay 100000 every other Friday from Dec 18 (Dec 18, Jan 1, Jan 15, Jan 29, …, Jul 2, Jul 16, Jul 30, …). Rent 200000 on the 1st. Car insurance 90000 yearly on Mar 15. Goal 0. P = Dec 18; E_min = Jan 18.

**cash(t):**
- Dec 18: 220000; Jan 1: 120000; Jan 15: 220000; Jan 29: 320000; Feb 1: 120000; Mar 1: 120000; Mar 12: 220000; Mar 15: 130000; Mar 26: 230000.
- **Apr 1: 30000**; Apr 9: 130000; **May 1: 30000**; **Jun 1: 30000**; **Jul 1: 30000**; Jul 2: 130000; Jul 30: 330000 (July has three paydays); Aug 1: 130000. Never below 130000 after that.

| | Old horizon | D23 |
|---|---|---|
| H | Jan 1 | d* = Jul 1 (the latest day at 30000) → E = Jul 1, **H = Jul 2** |
| A | 120000 | **30000** |
| Ahead | 0 | 120000 − 30000 = 90000 |

Check H: 120000 = 30000 + 0 + 90000 ✓. Two paychecks a month exactly pay the rent. The insurance therefore takes 90000 that no paycheck replaces until July's third payday, and it has to come from today's money.

---

### E77. D23: twice-monthly pay (1st and 15th)

**Setup.** Today Dec 17, 2026 (Dec 15 pay already received). B = 100000. Pay 110000 on the 1st and 15th. Rent 150000 on the 3rd. Utilities 30000 on the 20th. Property tax 100000 yearly on Feb 16. Goal 0. P = Jan 1; E_min = Feb 1.

**cash(t):**
- Dec 17: 100000; Dec 20: 70000.
- Jan 1: 180000; **Jan 3: 30000**; Jan 15: 140000; Jan 20: 110000.
- Feb 1: 220000; Feb 3: 70000; Feb 15: 180000; Feb 16: 80000; Feb 20: 50000.
- Mar 1: 160000; **Mar 3–14: 10000**; Mar 15: 120000; then +40000 a month.

| | Old horizon | D23 |
|---|---|---|
| H | Jan 15 (the later of Jan 1 and Jan 15) | d* = Mar 14 → E = Mar 14, **H = Mar 15** |
| A | 30000 | **10000** |
| DueBeforeP / Ahead | 30000 / 40000 | 30000 / cash(Dec 31) 70000 − 10000 = 60000 |

Check H: 100000 = 10000 + 30000 + 60000 ✓. Every intermediate deadline is checked: Feb 16 (80000) and Feb 20 (50000) are not the lowest, but March's rent after them is.

---

### E78. D23: monthly pay

**Setup.** Today Dec 17, 2026. B = 120000. Pay 300000 on the 25th. Rent 200000 on the 1st. Car 50000 on the 10th. Insurance 120000 yearly on Feb 20. Goal 0. P = Dec 25; E_min = Jan 25.

**cash(t):**
- Dec 17–24: 120000; Dec 25: 420000.
- Jan 1: 220000; Jan 10: 170000; Jan 25: 470000.
- Feb 1: 270000; Feb 10: 220000; **Feb 20–24: 100000**; Feb 25: 400000.
- Mar 1: 200000; Mar 10: 150000; then +50000 a month.

| | Old horizon | D23 |
|---|---|---|
| H | Jan 25 | d* = Feb 24 → **H = Feb 25** |
| A | 120000 | **100000** |
| Ahead | 0 | 120000 − 100000 = 20000 |

Check H: 120000 = 100000 + 0 + 20000 ✓.

---

### E79. D23: irregular income (no repeating pay)

**Setup.** Today Dec 17, 2026. B = 200000 (a one-off 250000 received Dec 5). Rent 150000 on the 1st. Phone 5000 on the 20th. No repeating pay. Goal 0. P = Jan 1 (the 1st of next month); E_min = Feb 1; Cap = Jan 16, 2028.

**cash(t):**
- Dec 17: 200000; Dec 20: 195000.
- Jan 1: 45000; Jan 20: 40000.
- **Feb 1: −110000** (the first day below 0); then −155000 every month.
- Jan 1–16, 2028: **−1815000**. That is 200000 − 13 × 150000 − 13 × 5000.

| | Old horizon | D23 (strict, the rule until P-5 is decided) | A window of E_min only (not a rule and not proposed; for comparison) |
|---|---|---|---|
| H | Jan 1 | d* = Jan 16, 2028 → H = Jan 17, 2028 | Feb 2 |
| A | 195000 | **−1815000**: short 18,150.00; money runs out Feb 1 | −110000 |
| DueBeforeP / Ahead | 5000 / 0 | 5000 / 195000 + 1815000 = 2010000 | 5000 / 305000 |

Check H (strict): 200000 = −1815000 + 5000 + 2010000 ✓.
- With no income known, every known obligation in the year is held against today's money. Nothing is shown as safe to spend.
- This is the literal reading of D23, and the reason PROPOSED P-5 asks the user how irregular income should be planned.

---

### E80. D24: dragging a later day never moves earlier days

**Setup** (the regression test "a spend tried on a coming day …").
- Dec 1: 310000 received for December. 10000 spent on each of Dec 1–9. Today Thu Dec 10; nothing spent yet today.
- Month money left 220000 over 22 days (Dec 10–31), so the share is 10000 a day. A does not bind.
- Graph before any drag (nothing more spent, each day's amount rolls over): Dec 10 **10000**, Dec 11 **20000**, Dec 12 **30000**, Dec 13 40000, …, Dec 31 220000.

| Drag | Dec 10 (today) | Dec 11 | Dec 12 | Dec 13 | … Dec 31 | How |
|---|---|---|---|---|---|---|
| none | 10000 | 20000 | 30000 | 40000 | 220000 | |
| 5000 on Dec 12 | **10000** | **20000** | 25000 | 35000 | 215000 | days before Dec 12 unchanged; Dec 12 = 30000 − 5000; within the day's amount, so the rest simply carries less |
| 30000 on Dec 11 | **10000** | −10000 ("over today by 100.00") | 9500 | 19000 | 190000 | Dec 11: 20000 − 30000. Overspend: (220000 − 30000) ÷ 20 days (Dec 12–31) = 9500 a day, from Dec 12 |
| 5000 on Dec 10 (today) | 5000 | 15000 | 25000 | 35000 | 215000 | dragging today = entering it today (E47) |

**The withdrawn reading** (stage E4, "a tried spend counts as entering it now"): 5000 tried on Dec 12 made today 10000 − 5000 ÷ 22 = 9773 and Dec 11 20000 − 2 × 5000 ÷ 22 = 19545. Under D24, Dec 10 and Dec 11 stay **10000 and 20000**. The older test's expectation "tomorrow 200" is correct again, and 195.45 is not.

**Entering it for real** (D13, unchanged): a 5000 purchase entered today **for** Dec 12 is in L and Due at once. Today's reading then is 9773, as above. Only a drag is read as "made on that day".
