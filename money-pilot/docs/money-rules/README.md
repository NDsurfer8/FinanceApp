# Budget Geek money rules

**Status:** rules as approved on 2026-12-16 (§8). Implementation status and test results: [validation-report.md](validation-report.md).
- Code references are to the working tree of branch `calculation-running-fixes` on this date. That tree includes the not-yet-committed Update balance and How Today screen changes.

**Audience:** the team, and anyone who checks how Budget Geek calculates, for example a financial planner. Customers never see this.

The aim: the customer sees a few simple numbers, and every one of them follows exact rules that a professional can check line by line.

| File | What it holds |
|---|---|
| This page | The principles, the definitions, the two balance checks, the rules for each number, and the decisions to make |
| [numbers.md](numbers.md) | The number dictionary: every number, field by field |
| [examples.md](examples.md) | 34 worked examples, each calculated by hand and compared with what the app does today |
| [bugs.md](bugs.md) | Every confirmed calculation bug, ranked, with its fix |
| [surfaces.md](surfaces.md) | Which function feeds each screen, widget, notification and export, and when "Can I afford it?" may differ from Left to spend |

---

## How this guide was checked

The rules below were not taken from the code or from the existing tests. Three rounds of independent checks went into them.

1. **Audit of the code.**
   - Six reviewers each took one part of the app:
     - the month ledger;
     - the daily number;
     - income and repeating items;
     - card and savings;
     - Update balance;
     - every other screen, plus money rounding.
   - Each reviewer wrote down every number's formula as built.
   - They ran experiments against the real code, comparing its answers with independent hand calculations, over hundreds of thousands of generated dates and budgets.
   - A second reviewer for each part tried to disprove every reported bug by reproducing it.
   - Of 90 suspected bugs, 81 were confirmed, 2 stayed uncertain and 7 were refuted.
   - Together with issues found in the later rounds, they make **72 distinct bugs** ([bugs.md](bugs.md)).
2. **Worked examples.**
   - Four reviewers worked 34 real-life cases by hand under these rules, in whole cents.
   - They ran the same cases through the app.
   - Where the rules gave an answer a careful planner would disagree with, they said so.
3. **Reconciliation and review.**
   - Every example and definition was rechecked against this page, and every balance line re-added.
   - A final reviewer read all five files against the brief.
   - The rules on this page are the result. Where an earlier draft disagreed, this page wins.

---

## 1. The ten principles and the methods behind them

| # | Principle | Recognised method it follows | Where it lives |
|---|---|---|---|
| 1 | Every dollar is accounted for exactly once | Zero-based budgeting ("give every dollar a job", YNAB); double-entry bookkeeping (every movement has two sides that balance) | §3, the two balance checks |
| 2 | The different kinds of money are kept apart | Envelope budgeting (each envelope has one job) | §3, [numbers.md](numbers.md) |
| 3 | Money that hasn't arrived is never available | YNAB's "budget only the money you have"; safe-to-spend apps that count only income received | §4.2, D1 |
| 4 | Nothing is counted twice | Double-entry: a transfer is one movement, not spending | §2.3 |
| 5 | Positions can go negative; a shortfall is never hidden | Reconciliation: the ledger shows what is true | §4.2 Short |
| 6 | The daily number, rollover and payday protection are kept | Daily allowance with envelope rollover (Weekly, Spend Control); per-paycheck planning (Pluto, Simplifi) | §5 |
| 7 | Every screen, widget, notification and export uses the same logic | One source of truth | [surfaces.md](surfaces.md) |
| 8 | It is defined exactly when "Can I afford it?" may differ from Left to spend | Safe to spend = money in hand − bills and goals before the next paycheck | §6 |
| 9 | Bills that later paychecks can't cover are reserved early | Paycheck budgeting; true expenses (YNAB rule 2) for the coming month | §4.2 Ahead |
| 10 | Exact amounts in the currency's smallest unit; rounding never makes or loses money | ISO 4217 minor units; integer ledgers | §2.1, §5.3 |

**Scope of principle 9.**
- Bills are reserved as far ahead as the horizon H: about one pay cycle past the next payday, across month end.
- Yearly or irregular bills beyond that are not saved for gradually. The method for that would be sinking funds, and it is not part of the app today.

**Sources:**
- [YNAB method](https://ynab.com/method)
- [YNAB: credit cards](https://www.ynab.com/how-to-manage-credit-cards-in-ynab)
- [YNAB: true expenses](https://www.ynab.com/blog/why-embracing-your-true-expenses-is-everything)
- [Ramsey Solutions: budgeting methods](https://www.ramseysolutions.com/budgeting/budgeting-methods)
- [Kiplinger: types of budgeting methods](https://www.kiplinger.com/personal-finance/family-savings/types-of-budgeting-methods)
- [Quicken Simplifi: spending plan](https://www.quicken.com/goals/see-where-my-money-is-going/)
- [PocketGuard: Leftover](https://pocketguard.com/leftover/)
- [Weekly: safe-to-spend allowance](https://medium.com/weekly-budgeting/finding-your-allowance-9d03830e7100)
- [Beancount: property testing](https://beancount-ex.hexdocs.pm/0.6.0/property_testing.html)
- [Property-based testing in practice (UPenn)](https://cis.upenn.edu/~bcpierce/papers/icse24-pbt-in-practice)

---

## 2. Money, entries and dates

### 2.1 Amounts are whole minor units

**Units.** Every amount is an integer in the budget currency's smallest unit:
- **2 decimals** (USD, EUR and most others): cents.
- **0 decimals** (JPY, KRW and others): whole yen.
- **3 decimals** (KWD, BHD, OMR, JOD, TND, LYD): thousandths.

The list is `minorDigitsOf` in [src/utils/money.ts](../../src/utils/money.ts).

**Rounding.**
- A typed amount is rounded **once**, when it is entered, half away from zero. After that, sums are exact.
- Divisions happen in three places:
  - the run share `s` (§5.3): kept exact; only today's amount is rounded, and the last day gets whatever is left;
  - the saving share (SaveNow, §3): rounded half away from zero to the minor unit;
  - the D13 horizon share: an exact limit on `s`.
- Every "at least one unit" check uses **one minor unit** of the active currency, never a fixed 0.01 or 0.005.

**In the code (status 2026-12-16).**
- The code stores major units as floats and rounds each typed amount once, with `roundMoney`; month totals add the rows in whole minor units (MR-37), and every threshold is one minor unit of the active currency (MR-40, MR-46, MR-53, MR-54, MR-55 fixed).
- The automatic checks compare the app against two independent integer models ([validation-report.md](validation-report.md)).

**Currency belongs to the budget, not the phone.**
- Partners always see the same unit (D11).
- Changing the currency relabels amounts; it never converts them.

**One account.**
- Savings are a label inside the same account, so a move into savings does not change the bank figure.
- Someone who keeps savings in a separate bank account should give the main account's balance on Update balance.

### 2.2 Dates

- `today` is the phone's local calendar day. An entry belongs to the local calendar date it was made for. New entries store that day (`localDate`, MR-59 fixed); repeating items still store their start as a moment (see [validation-report.md](validation-report.md), remaining risks).
- A day the month doesn't have (the 29th–31st) falls on the month's last day. A yearly Feb 29 item falls on Feb 28 in common years.
- Weekly and every-two-weeks items count whole calendar days, so daylight-saving changes never move them.
- A twice-monthly item always gives two dates a month. If both land on the same day, the earlier one moves to the day before (MR-47).
- Savings and carried money run on across year ends. The Year screen reports only each calendar year's months.

### 2.3 Every entry is exactly one kind

| Kind | Changes the bank? | Spending? | Income in the month plan? |
|---|---|---|---|
| Pay, **received**: ticked, or direct deposit on or after its day | + | no | yes |
| Pay, **expected**: dated later, or due today or late and not ticked | no | no | yes (plan only) |
| Pay that **arrives early** (ticked before its date) | + from the day it arrives; that occurrence is settled | no | yes, in the month it arrived |
| One-off income typed on or after its date (this counts as confirming it) | + | no | yes |
| One-off income entered ahead of its date; stays expected until ticked, also after its date | no | no | yes (plan only) |
| Refund (cash) | + | lowers spending | no |
| Spending (cash or debit) | − | yes | – |
| Bill, **paid**: ticked, or autopay on or after its day | − | yes | – |
| Bill, **still due**: not ticked, not autopaid yet, overdue included | no | yes (plan) | – |
| Card purchase | no; adds to card owed | yes | – |
| Card payment | −; lowers card owed | **no**, it is a transfer | – |
| Card refund | no; lowers card owed | lowers spending | – |
| Move into savings | no | no; comes out of that day's amount, labelled "Moved to savings", never "Spent" | – |
| Take out of savings | no | no; returns to spendable money | no |
| Balance correction (Update balance) | ± so that the bank figure equals the typed balance | no | no |

Refunds, take-outs and spending dated later count nowhere until their day. The one exception: later-dated spending is in Due.

---

## 3. The base numbers and the two balance checks

Symbols are used only in this guide. On screen each meaning has one name everywhere (D5).

**Every dollar in the bank has exactly one of these jobs** (principle 1):

| Job | Symbol | Can it be spent? |
|---|---|---|
| Unallocated rollover (leftover from earlier months) | R (positive part) | **Yes**, within the deadline checks (D3) |
| Money held for future obligations: bills before payday, later bills later pay can't cover, the card | DueBeforeP, Ahead, max(C, 0) | No: it is held for the obligation |
| This month's saving, held so far | SaveHeld | No: committed |
| Protected savings | S | **Only after an explicit "Take out"** (D3) |
| Safe to spend until payday | A | Yes. Shared over the days by §5 |

| Symbol | Name | Definition |
|---|---|---|
| **B** | In your bank | Corrections + received income + refunds to the bank − cash and debit spending − bills paid − card payments, over all tracked time. Moves into savings and card purchases do not change it. May be negative. It equals the real bank whenever every real event has been entered; Update balance makes it equal to the real figure at the balance's moment (D7) |
| **Rcv** | Received | Pay + one-off income received this month |
| **Exp** | Still to come | Income in this month not yet received: pay dated later, pay due today or late and unticked, one-off income still waiting. Never in B, never available |
| **Due** | Still to pay | Bills of this month not paid (overdue included) + spending entered for a later day + unpaid bills of ended months (D8) |
| **C** | Card owed | Card purchases − card refunds − card payments since card tracking began (`CARD_TRACKING_START`, Dec 1 2026) or the last "set". Below 0 is a **credit** on the card, which only arises from a refund to the card or a payment the user confirms was an overpayment (D15) |
| **Goal** | Save a little every month | The user's monthly saving |
| **SaveM** | This month's saving | min(Goal, pay + one-off income of the month). Corrections, refunds and take-outs never count (D9) |
| **SaveNow / SaveHeld** | Saved so far | Formula below the table |
| **result(m)** | A finished month's result | income received in m − (spending + bills paid + card purchases + older card balance paid) in m. Moves and take-outs are not part of it (they go straight to S). Pay that never came is not income. An unpaid bill is not an expense of m; it stays Due (D8) |
| **kept(m)** | Saving kept in m | min(SaveM(m), max(result(m), 0)): the monthly saving actually achieved. It becomes protected savings when m ends |
| **R** | Rollover | Σ (result(m) + corrections(m) − net moves(m) − kept(m)) over finished, counted months since the last savings reset (D18), where net moves = moves in − take-outs. It can be negative: then it is an earlier overspend that this month must make up (**Behind**). Months before the migration month follow the legacy rule (§10) |
| **Moved** | Moved to savings | Σ moves in − Σ take-outs since the last savings reset |
| **S** | Protected savings | Σ kept(m) + Moved (all net moves since the reset) (+ the legacy savings of §10, + a confirmed savings reset amount, D18). Take-outs come from S first, then from this month's SaveHeld. So S < 0 only while this month's saving is being taken out |
| **SaveHeld** | Saving held now | max(0, SaveNow + min(S, 0)) |
| **L** | Left to spend this month | The month plan (§4.1) |
| **A** | Left to spend until payday | Money in hand after every obligation up to the horizon (§4.2) |
| **Short** | Short | max(0, −A): cash only |

A month is **counted** when it has at least one entry the user made or confirmed, or when its only entries are automatic (direct deposit, autopay) **and** a later Update balance reconciled them (D14). An automatic-only month that no balance has confirmed is **unconfirmed**: a negative result still counts in R (cautious), but a positive result is held as **U** ("waiting for your next balance"). U is in the bank figure but is neither spendable nor savings, so no savings are ever made from pay that may not have arrived. The next Update balance confirms or corrects it.

**Rulings from the first framework run (2026-12-16):**
- **Card purchases before card tracking began** (Dec 1 2026) are treated as paid from the bank on their day, as the app treated cards then: they lower B and are not in C. Card payments before tracking do not exist.
- **Pay and bills dated before the first day of use** are history: the opening balance already holds them. They are not received income, not expected, not bills paid, and they fund no saving.
- **A card "set"** that raises C above what the app knew is older card debt: it lowers L and the month's result, and is not spending. A set that lowers C is new money, shared from that day on.
- **An entry dated before a card "set" but entered after it** follows D7: until answered it is cautiously treated as not included in the set.
- **An occurrence received early** (ticked before its date) no longer sets P.
- **Saving shares** of the paychecks in a month are rounded cumulatively (share k = round(cumulative k) − round(cumulative k−1)), so they always add up to SaveM exactly.
- **Several payments toward one bill occurrence add up** (paying the rest). A second "paid" tick of an occurrence already fully paid (two partners ticking it) is a duplicate and counts once; ticks with different full amounts ask which is right (D11).
- **D7 for ticks:** a tick entered after a balance, for an occurrence due before the balance's moment, is ambiguous; the cautious default for pay is "already in the balance", for bills "not yet"; the question settles it.
- **Second round of rulings (framework review 2):**
  - **Several ticks of one bill occurrence:** ticks by the same person are separate payments and add up (paying in parts). Ticks of the same occurrence by different people (partners) are the same payment and count once (D11); if their amounts differ, the app asks, and until then the cautious amount counts (for a bill the larger, for pay the smaller).
  - **A negative S at month end** (this month's saving taken out but not kept) moves into R: it was spent like any other money that month.
  - **Legacy months** (§10): v = result + corrections − net moves, as the app counted them before; a positive v is protected savings, a negative one is Behind.
  - **One-off income entered ahead and never confirmed** is dropped at month end, like pay that never came; a later confirmation still counts it on the day it arrived.
  - **Each income's saving share is never more than that income.** Shares are ordered by money date (pay by its occurrence day, one-off income by arrival; pay first on the same day) for cumulative rounding.
  - **Savings total** = max(S, 0) + SaveHeld.
  - **D18 and overspending:** money released by setting savings lower moves into R, where it first makes up any earlier overspending; the overspend is never erased from history.
  - **Editing a template** changes only occurrences not yet settled, from the chosen month on.
  - **A take-out larger than the savings total** is refused.
  - **Repeating occurrences dated before the first day of use** are history (above). **Entries the user makes that are dated before the opening balance** follow D7.

**SaveNow (saved so far).** Each income received this month carries a share of the saving:

```
share(x) = SaveM × x ÷ (Rcv + expected repeating pay)
```

- **Bills come before saving:** a repeating paycheck's share is never more than what is left of it after the bills of its own pay period (its day → the day before the next scheduled repeating payday, across month end).
- Expected one-off income funds no saving until it arrives.

```
SaveNow = max(0, round( min( Σ shares of income received,
                             SaveM + min(L, 0),
                             max(0, B − DueBeforeP − Ahead − max(C, 0) − max(S, 0)) ) ))
```

- When nothing more is expected and no cap bites, the shares add up to SaveM. No income: SaveNow = 0.
- The caps mean the saving is never counted after it was spent, never makes anyone short, and never hides a shortfall.
- **Saving behind** = the shares of income already received that the caps could not hold. It shows on the Savings screen ("This month: X of Goal"), never as Short.

### Balance check M (the month)

```
B + Exp = L + Due + SaveM + S + C + U
```

The money in the bank plus what is still to come this month is left to spend (which includes rollover), still to pay, this month's saving, protected savings, or owed on the card.

### Balance check H (now)

```
B = A + DueBeforeP + Ahead + SaveHeld + max(C, 0) + max(S, 0) + U − LB
```

U is money from unconfirmed automatic-only months (usually 0). LB is the update-month legacy bridge of §10 (0 for every new budget, and 0 for existing ones after their first payday following the update).

The money in the bank right now is safe to spend until payday (rollover included), held for bills before payday, held for later bills, this month's saving, owed on the card, or protected savings. A may be negative: that is the shortfall.

Neither check uses a balancing figure: every term is computed on its own, and the checks must hold without adjustment (requirement 8).

---

## 4. The two money views

### 4.1 Left to spend this month (L): the plan

```
L = Rcv + Exp + refunds + take-outs + corrections(M)
    − (spending + bills paid + Due + card purchases + moves into savings + older card balance paid)
    − SaveM + R
```

Refunds, take-outs and spending count only from their own day.

- L is a **plan**: it counts pay still to come, so it is never shown as available money while that pay hasn't arrived (principle 3). The available numbers are A, today's amount and "Can I afford it?".
- When L < 0 it first eats this month's saving ("into your savings by …"), then reads "over by …" (`shortfallOf`).
- Every pay dated in the month counts (a third every-two-weeks paycheck makes L larger).
- Late or missing pay stays in L until the month ends; at month end pay that never came is dropped from R, S, Year and exports (D12).

### 4.2 Left to spend until payday (A): money in hand

**P, the next payday:** the first day after today with repeating pay that is neither late nor due today and unticked (D1). If this month has none, next month's first payday (D2). With no repeating pay at all, the 1st of next month. Only repeating pay sets P. Every "until \<date\>" on every screen is P, from one function.

**H, the horizon:** with repeating pay, the later of next month's first payday and the first payday after P; with none, H = P.

**Cash at each deadline.** For every day t from today to H − 1:

```
cash(t) = B − SaveHeld − max(C, 0) − max(S, 0) − U + LB
        + Σ expected repeating pay dated in (today, t], each net of its saving share
        − Σ unpaid bills and later-dated spending dated ≤ t (overdue included)
```

Late pay and pay due today but unticked are not in the sum (D1). Bills dated on a payday are in the same cash(t) as that pay.

```
A = min over t in [today, H − 1] of cash(t)
```

This is the same number as the earlier formula A = B − DueBeforeP − Ahead − SaveHeld − max(C, 0) − max(S, 0), where DueBeforeP = bills dated before P and Ahead = how far the later deadlines dip below cash(P − 1) (later pay counted net of its saving share, which bills always come before). Written as a minimum over deadlines, it checks **every intermediate deadline**, not just the end (D13).

- The whole card balance is held now (cautious).
- A card credit is not cash for bank bills.
- Protected savings are never counted as cash (D3).
- **Short** = −A when A < 0 (cash only). Today, the widget, reminders, check-ins, the calendar cell and the Quick add toast all show "short X until \<P\>", never "$0" or "over by".
- **Run-out day:** the first t with cash(t) < 0, or "already overdrawn" when B < 0. How Today shows it.
- When the month is also over, the deeper shortfall is shown.

---

## 5. Today's number

### 5.1 The allowance engine (D13, with your conditions)

Each run has an exact daily share `s` (not rounded) and a start day. The engine keeps every deadline funded:

```
today's amount = round( min( min over t in [today, H − 1] of ( cash(t) − s × (t − today) ),
                             month money left − s_month × (days after today in the month) ) )
```

- The first term checks every deadline up to the horizon: after today's amount, every later day can still have `s` and every bill is still funded on its day (sustainability).
- The second term is the month plan from L, with its own share `s_month`.
- Future pay is never spendable early: cash(t) only counts pay dated on or before t.
- Rollover stays available: an unspent day raises cash(t) for every t, so tomorrow's amount rises by exactly what was left, as long as no deadline binds.
- A negative result is shown as short; it is never hidden.

**When `s` is set (a re-spread):**

```
s = min over t in [today, H − 1] of ( cash(t) − ρ ) ÷ (t − today + 1)
```

where ρ = the rollover kept whole for today (0 after an overspend). A re-spread happens:
- when a run starts: a paycheck is received; the previous run's leftover is ρ, so it still carries in whole;
- when new money arrives (one-off income, take-out, higher balance, refund beyond what it resolves, a bill settled lower): it is shared from its own day on;
- when spending passes the allowance by at least one minor unit, or money is lowered beyond the rollover (overspend): ρ = 0 and what is left is shared over the remaining days;
- when pay goes late and P moves later (D1).

### 5.2 Kept from today's philosophy

1. Equal shares; the count starts on the 1st for a budget used before, or on the first day of use.
2. Rollover in full to the next day.
3. Overspend is shared kindly over the remaining days; the breakdown keeps the planned share so the dip shows.
4. Less money comes off rollover first.
5. New money is shared from its own day on; never handed to past days.
6. On payday the previous run's leftover carries in whole; a negative leftover is taken from the new money first; a pay ticked on its due day starts the new run that day.
7. A move into savings comes out of the day it is made and is labelled "Moved to savings".
8. No number when the month is over ("over by" / "into your savings by"); "short until \<P\>" before payday.

### 5.3 Rounding

`s` is exact. Today's amount is rounded half away from zero to the minor unit; the last day gets exactly what is left. Spending exactly the shown amount every day uses the run exactly. The breakdown's share line is the planned `s` rounded; the rolled-over line is the total minus it.

### 5.4 Invariants (all tested, §9)

- Today's left ≤ min(L, A).
- Spending exactly the shown amount every day, with scheduled pay arriving on its day, keeps every bill, the card and the committed saving fundable on its day (sustainability).
- When a budget cannot fund its deadlines, A < 0 and no positive amount is shown beyond money that is genuinely free today.
- The days of a run, each spent exactly, add up to the run's money exactly.

### 5.5 Calendar and graph

Past days are frozen as shown. The graph's future days and a tried spend show exactly what Today would show if the purchase were entered (short days as short). The graph assumes scheduled pay arrives on its day; the widget shows only what is known now.

---

## 6. Can I afford it?

```
most = max(0, min(L, A))      exactly, in minor units
```

- **"Yes"** ("You'd still have X left today"): price ≤ today's left (never above most).
- **"Yes, if you go easier"**: price ≤ most.
- **"Not right now"**: otherwise, showing most, or "Nothing more fits until more money comes in".

**When it differs from Left to spend (principle 8):** only when A < L. From checks M and H:

```
L − A = Exp − (Due − DueBeforeP − Ahead) − (SaveM − SaveHeld) − min(S, 0) + max(−C, 0)
```

Pay still to come, minus the bills it is for, minus the saving it will fund, plus any card credit (which can't pay bank bills); the min(S, 0) term only appears while this month's saving is being taken out. With nothing still to come, no later bills beyond what pay covers and no card credit, most = L exactly.

---

## 7. Your $279 + $4,800 case, in plain words

Full working in [examples.md](examples.md), E48.

**The real position on Dec 16.**
- **Bank:** $279 + $4,800 = **$5,079**.
- **Still to come:** Pay B, $1,400 on Dec 30.
- **Left to spend this month:** **$6,479**.
- **Safe until Dec 30:** **$5,079**.
- **Today:** **$621.86**. That is the $279 left over from Dec 10–15, plus $4,800 ÷ 14 days.

The app gets this right when the $4,800 is **ticked on Pay A**. It goes wrong when the $4,800 is **typed as a new income**, or when the balance is **retyped as $5,079**, with Pay A left unticked:

1. The app never learns that the $4,800 *was* Pay A, so it keeps expecting Pay A's $1,400. The plan says $7,879, which is $1,400 too much.
2. Update balance doesn't ask about pay due that day.
3. Pay A, unticked on its own day, is treated as "arriving tomorrow", every day. The payday protection limit is then one day long and does nothing.
4. So Today falls back on the month plan, which had been piling up early-December rollover that the cash never allowed. For a budget counted from Dec 1 (in use before December), it released **$1,833.93** on payday and **$2,236.93** the next day. That is the "about $2,000" you saw.

D1, D6, D7 and D10 fix this together:
- Update balance asks "Pay A, due today: has it arrived?".
- A typed $4,800 is taken as Pay A.
- Until it is ticked, nothing pretends it has arrived.

---

---

## 8. Decisions (as approved 2026-12-16)

### 8.1 Approved as proposed

| # | Rule |
|---|---|
| D1 | Pay that is late, or due today and not ticked (and one-off income entered ahead of its date), is not counted until ticked. P becomes the next on-time payday; money in hand is re-spread over the longer run |
| D2 | Protection crosses month end, up to the horizon H |
| D4 | How Today's total and the first-number slide show the smaller of "until payday" (A) and the month figure (L), so they match "Can I afford it?" |
| D6 | Update balance and Setup ask about pay and bills due today, including autopay and direct deposit |
| D8 | Unpaid bills of ended months stay owed (Due) and appear as overdue on Update balance |
| D9 | Saving counts pay and one-off income only, never corrections. Savings total = max(S, 0) + SaveHeld; only that can be taken out. "This month: X of Goal" shows a saving behind |
| D11 | Shared budgets: one record per bill or pay occurrence; partners ticking the same occurrence count it once (if amounts differ, ask). Currency stored with the budget. Partner entries count on their own date |
| D12 | Year and export follow the app's rules: In = received, Out = spent, Left = each ended month's result; this month shows L labelled "planned". Untracked months and pay that never came are left out. Moves to savings and card payments are transfers |
| D17 | On first card use, or the first balance after tracking began, ask for the card's current balance so earlier card debt is held |

### 8.2 Approved with your modifications

**D3: no automatic borrowing from protected savings.** Money is kept in three separate kinds:
- **Unallocated rollover (R):** what a month leaves beyond its kept saving. It stays available across months, inside L and A, and is still subject to every deadline check.
- **Money held for future obligations:** DueBeforeP, Ahead and the card. Not spendable.
- **Protected savings (S):** the monthly saving kept, plus explicit moves. It is never counted as cash, and only an explicit "Take out" releases it.

The existing data can tell these apart without changing any stored entry: each month's goal is in the saving plan history, and moves are their own entries. Existing users' balances need a migration (§10).

**D5: one name per number.** Spent shows the same "Left to spend" as How Today: the smaller of A and L, labelled "until \<P\>" or "this month". It replaces the cash figure that was also labelled "Left this month". A customer sees one "Left to spend" everywhere. "Net cash flow" is not shown, since nothing on Spent needs it.

**D7: a reconciled balance is authoritative at its effective moment.** The typed balance fixes B at the moment it was typed (its effective timestamp). An entry created later but dated before that moment is **ambiguous**: the app cannot know whether the bank had already counted it. The rules:
- Until answered, it is treated the cautious way:
  - spending and bills are treated as not yet in the balance, so they lower B;
  - income is treated as already in, so it does not raise B.
- The app asks once: "Was this already in the balance you gave on \<date\>?"
  - "Yes" marks it `inBalance`, and the correction absorbs it.
  - "No" leaves it counting.
- Pending card or debit payments: Update balance asks for the available balance (what the bank lets you spend), so pending payments are already inside it.
- Delayed Apple Pay imports and partner entries that arrive later carry their own purchase time. The same question applies, with the cautious answer as the default.
- A tick of an occurrence due before the balance's moment uses the occurrence's due day as the money-moved date.
- The pins (carriedAt, heldPastAt) stay valid across month end (MR-13).

**D10: no matching by name alone.** Entries link to bills and pay by stable occurrence identifiers (template id + occurrence day). Every tick, Apple Pay import, Quick add and partner entry made against a bill carries one. A typed entry with no identifier is matched only on evidence:
- name or merchant;
- amount;
- date within the occurrence's window;
- recurrence.

The app links automatically only when exactly one open occurrence fits on name **and** amount (within the bill's tolerance) **and** date. When more than one fits, or only some evidence fits (a partial payment, or a different amount), it asks: "Is this Rent for December?". Partial payments leave the rest due, unless the bill is marked "amount varies".

**D13: an even spread that checks every deadline.** This is §5.1. Your conditions are met as follows:
- Every intervening bill is a constraint at its own day.
- Future pay counts only from its day.
- Rollover is kept within the constraints.
- The minimum runs over every deadline, not just the horizon.
- Negatives show as short.

**D14: automatic months count only when accounted for.** A month whose only entries are automatic counts once a later Update balance has reconciled it (§3). Pay that never arrived is never savings.

**D15: excess card payments are never silently treated as spending.** When a payment exceeds what the app knows is owed, the extra is one of four things:
- **existing debt**: card debt from before tracking, or not entered;
- **an overpayment**, which leaves a credit on the card;
- **a refund already on the card**;
- **a positive credit**.

The app asks once: "You paid $X more than Budget Geek knew you owed. Was it an older balance, or is it a credit on your card?"
- Older balance → the extra is booked as "Older card balance paid". It is not spending in Spent, Year or export, but the money has left the bank, so it lowers L.
- Credit → C goes below 0. That credit pays future card purchases and is never cash for bank bills.
- Until answered, the cautious reading applies: the money has left the bank, it is not credit, and it is not spending.

**D16: refunds follow the original payment method.**
- A refund to the card lowers C, not B.
- A refund to the bank raises B.
- A refund linked to a purchase reverses that purchase's category spending.
- Its money first resolves any shortfall (Short, then a negative L or Behind). Only what is left is new money, shared from today over the days left.

**D18: Reset savings, defined.** "Reset savings" becomes **"Set savings to an amount"**:
- The user types what their savings really are (0 or more): the Savings total S + SaveHeld. If it is less than this month's saving held, the held saving is reduced too.
- The difference between the old S and the new amount moves to or from rollover R.
- Earlier overspending (Behind) is kept.
- The bank figure B does not change.
- Before confirming, the screen shows the result: "Savings: $X → $Y. Left to spend this month: $A → $B." Nothing changes until the user confirms.
- An existing reset (the stored `carryStart`) keeps meaning what it meant when it was made (§10).

### 8.3 Noted, not proposed now

These are left for later because each adds screens or text:
- statement balance and minimum payment for people who carry a card balance;
- saving for yearly bills (sinking funds);
- a "your bills are more than your pay" notice;
- a "Yes, but it uses everything until \<date\>" note;
- flagging possible duplicate entries between partners.

---

## 9. Validation framework and status

The framework, the test results and the final report are in [validation-report.md](validation-report.md).

---

## 10. Data model and migration (backward compatibility)

Existing data stays as it is: no entry is rewritten. Every new rule reads the same stored entries.

**What existing data already records:**
- each month's saving goal (in the saving plan history);
- moves into and out of savings (their own entries);
- corrections, with their steps and pins;
- the changeover moments `incomeFrom` and `carryStart`.

**The one change in meaning is D3**, which splits a month's leftover into kept saving and rollover. Applying it to past months would change what existing users see today. Their Savings total would drop, and Left to spend would rise, by the same amount.

**Proposed migration: freeze the past, apply the rule from now on.**
- A budget-level moment `rolloverFrom` is set once, by server time, the first time the new version runs. It works the same way as `incomeFrom`.
- Finished months **before** `rolloverFrom` keep the legacy rule:
  - a positive result is protected savings;
  - a negative result is Behind.
  - So every existing Savings figure stays exactly as the user sees it now.
- Months from `rolloverFrom` on use the D3 split (kept saving → S, the rest → R).
- Existing `carryStart` resets keep their meaning: months before them are not counted. New resets use D18.
- New budgets get `rolloverFrom` = their first month, so they use D3 from the start.
- In the month of the update only, until the first payday received after `rolloverFrom`, the legacy savings (S from months before `rolloverFrom`) count as cash, as they did before: this is the term **LB** in check H and cash(t). From that payday on LB = 0 and protected savings are never counted as cash.
- Effect for an existing user: no figure changes on the day of the update. From the next month end, leftovers beyond the monthly saving stay available as rollover instead of becoming savings.

**Needs your confirmation before release.** This migration changes no existing balances, but it does change what happens at future month ends.
