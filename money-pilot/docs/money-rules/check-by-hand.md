# Check these by hand

Every number below comes from the app's own code under the round-4 rules (2026-12-24, your answers to the three questions at the end). Both test calculators gave the same numbers in every case. Cases 7, 8 and 10 changed; the old figures are shown struck out. For each one, check two things: is the arithmetic right, and is it the number you would want a customer to see?

## The starting budget (cases 1, 3–6, 8–10)

- **Nov 30:** set up with **$500** in the bank.
- **Salary:** $3,000 on the 1st. Dec 1 is ticked as received.
- **Rent:** $1,200 on the 3rd (ticked as paid). **Phone:** $60 on autopay, the 10th. **Internet:** $80, due the 20th.
- **Monthly saving:** $200.
- **Groceries:** $300 on Dec 5.
- **Today is Dec 16.** The next payday is Jan 1.

The three main figures:

- **Bank:** what is in your bank account.
- **Left this month** = bank + pay still coming this month − bills still to pay − this month's saving − savings jar − card owed.
- **Safe until payday** = bank − bills due before payday − this month's saving so far (all of it, covered by money or not) − card owed − savings jar.
- **Pay not received yet**: pay due before today that hasn't been ticked. It is in neither figure and is shown on its own.

| # | What happens | Bank | Left this month | Safe until payday | Check |
|---|---|---|---|---|---|
| 1 | Nothing else (the starting budget) | **$1,940** | **$1,660** | **$1,660** | Bank 500 + 3,000 − 1,200 − 60 − 300. Left 1,940 − 80 (internet) − 200 (saving). |
| 3 | $200 shoes on the credit card (Dec 12) | $1,940 | $1,460 | $1,460 | Bank doesn't move; the card owes $200, and that is held back |
| 4 | …then the card is paid off (Dec 14) | $1,740 | $1,460 | $1,460 | Bank −200, card owes 0; Left doesn't change (the shoes were already counted) |
| 5 | $300 moved into the savings jar (Dec 12) | $1,940 | $1,360 | $1,360 | The money is still in the bank, but locked away: 1,660 − 300 |
| 6 | Internet paid partly: $50 of $80 (Dec 15) | $1,890 | $1,660 | $1,660 | $30 still owed. Left doesn't change, because the bill was already counted |
| 8 | $2,500 laptop (Dec 8): overspending | **−$560** | **−$840** | **−$840, short $840** (was ~~−$640~~) | Bank 1,940 − 2,500. Left −560 − 80 − 200. Safe −560 − 80 − 200: the saving stays held although no money covers it, so the shortfall includes it ("includes $200 of this month's saving"); none of it can be taken out, and at month end it lapses |
| 9a | Salary typed again on Dec 1 as $3,010, question not answered | $1,940 | $1,660 | $1,660 | The second entry is held: it doesn't count until you answer |
| 9b | …answered "No, it's a second pay" | $4,950 | $4,670 | $4,670 | Now it counts: 1,940 + 3,010 |
| 10 | You type your real bank balance, **$1,840** (Dec 15): $100 you forgot to enter | $1,840 | $1,560 | $1,560 | Your typed balance wins. The missing $100 is a **balance adjustment**: it lowers your money, but it is not spending (Spent and the categories don't count it). A higher balance works the same way in reverse |

## Two-paycheck budget (cases 2 and 7)

Set up Nov 30 with **$100**. Salary is $2,000 on the 1st and the 15th, and Dec 1 is ticked. Rent is $1,500.

| # | What happens | Bank | Pay still coming | Left this month | Safe until payday | Check |
|---|---|---|---|---|---|---|
| 2 | Rent due **Dec 10**, before the next pay. Today is Dec 5 | $2,100 | $2,000 | $2,600 | **$600** | Rent is held back from today's money, because it's due before the Dec 15 pay: 2,100 − 1,500 |
| 7 | Rent due Dec 20. Today is **Dec 17**, and the Dec 15 pay hasn't been ticked | $2,100 | $0 (was ~~$2,000~~) | **$600** (was ~~$2,600~~) | **$600** | The late pay is **not** treated as arrived anywhere: left = safe = 2,100 − 1,500. Plan shows "Pay not received yet: $2,000". The next payday becomes Jan 1. On Dec 15 itself (due today) it still counts: left $2,600 |

## Your answers (2026-12-24)

1. **Case 7:** late pay is dropped from "Left this month" too (decision 2). Pay due today still counts until the day ends; pay you said at a balance was not in it yet still counts as coming.
2. **Case 8:** the saving stays in both figures (decision 3), shown as part of the shortfall, never taken out by overspending.
3. **Case 10:** a lower (or higher) balance is a balance adjustment, not spending (decision 4).

**Found while making this sheet:** setting up a budget **on payday**, then typing the pay twice and answering "No, it's a second pay", left the second pay out in some cases. It was fixed (r3-46/r3-47) and has a permanent test (R3-PAY-4).

## Case 11: a pay goes overdue at midnight (E8, the audit of 2026-12-24)

Pay of $2,000 every two weeks: Dec 1 (ticked), Dec 15 (not ticked), Dec 29. Phone $60 on autopay Dec 10, rent $1,200 Dec 20, internet $80 Dec 26. $160 spent on Dec 5 and Dec 12. Monthly saving $300. Bank: 2,000 − 60 − 320 = **$1,620**.

| Day | The Dec 15 pay | Saving share of the Dec 1 pay | Safe until payday | Left this month |
|---|---|---|---|---|
| Dec 15 (due today) | still counts in the month's pay | 300 × 2,000 / 6,000 = **100** | 1,620 − 1,280 − 100 = **$240** | **$4,040** |
| Dec 16 (overdue) | out of every total | 300 × 2,000 / 4,000 = **150** | 1,620 − 1,280 − 150 = **$190** | **$2,040** |

Safe until payday falls by $50 at midnight, though the Dec 15 pay was never money in hand. Once that pay is no longer counted, the $300 saving is shared over the Dec 1 and Dec 29 pay only, so the pay already received carries more of it. Ticking the Dec 15 pay puts the share back. Is that what you want?
