# Check these by hand

Every number below comes from the app's own code, the locked version under test (c15c3d77…). Both test calculators gave the same numbers in every case. For each one, check two things: is the arithmetic right, and is it the number you would want a customer to see?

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
- **Safe until payday** = bank − bills due before payday − saving set aside so far − card owed − savings jar.

| # | What happens | Bank | Left this month | Safe until payday | Check |
|---|---|---|---|---|---|
| 1 | Nothing else (the starting budget) | **$1,940** | **$1,660** | **$1,660** | Bank 500 + 3,000 − 1,200 − 60 − 300. Left 1,940 − 80 (internet) − 200 (saving). |
| 3 | $200 shoes on the credit card (Dec 12) | $1,940 | $1,460 | $1,460 | Bank doesn't move; the card owes $200, and that is held back |
| 4 | …then the card is paid off (Dec 14) | $1,740 | $1,460 | $1,460 | Bank −200, card owes 0; Left doesn't change (the shoes were already counted) |
| 5 | $300 moved into the savings jar (Dec 12) | $1,940 | $1,360 | $1,360 | The money is still in the bank, but locked away: 1,660 − 300 |
| 6 | Internet paid partly: $50 of $80 (Dec 15) | $1,890 | $1,660 | $1,660 | $30 still owed. Left doesn't change, because the bill was already counted |
| 8 | $2,500 laptop (Dec 8): overspending | **−$560** | **−$840** | **−$640, short $640** | Bank 1,940 − 2,500. Left −560 − 80 − 200. Safe −560 − 80, and the saving drops to $0 because there is no money for it |
| 9a | Salary typed again on Dec 1 as $3,010, question not answered | $1,940 | $1,660 | $1,660 | The second entry is held: it doesn't count until you answer |
| 9b | …answered "No, it's a second pay" | $4,950 | $4,670 | $4,670 | Now it counts: 1,940 + 3,010 |
| 10 | You type your real bank balance, **$1,840** (Dec 15): $100 you forgot to enter | $1,840 | $1,560 | $1,560 | Your typed balance wins. The missing $100 counts as spent |

## Two-paycheck budget (cases 2 and 7)

Set up Nov 30 with **$100**. Salary is $2,000 on the 1st and the 15th, and Dec 1 is ticked. Rent is $1,500.

| # | What happens | Bank | Pay still coming | Left this month | Safe until payday | Check |
|---|---|---|---|---|---|---|
| 2 | Rent due **Dec 10**, before the next pay. Today is Dec 5 | $2,100 | $2,000 | $2,600 | **$600** | Rent is held back from today's money, because it's due before the Dec 15 pay: 2,100 − 1,500 |
| 7 | Rent due Dec 20. Today is **Dec 17**, and the Dec 15 pay hasn't been ticked | $2,100 | $2,000 | $2,600 | **$600** | The late pay is **not** treated as arrived: safe = 2,100 − 1,500. The next payday becomes Jan 1 |

## Questions for you

1. **Case 7:** "Left this month" ($2,600) still counts the late $2,000 pay as coming this month, while "Safe until payday" ($600) doesn't count it until you tick it. Is that what you want, or should "Left this month" also drop late pay?
2. **Case 8:** when you overspend, the $200 saving is still in "Left this month" (−$840) but dropped from "Safe until payday" (−$640). Is that what you want?
3. **Case 10:** a balance lower than the app expected is treated as spending you forgot to enter. Is that what you want?

**Found while making this sheet:** set up a budget **on payday**, then type the pay twice and answer "No, it's a second pay". The second pay isn't counted in some cases. This is being fixed now, with a permanent test.
