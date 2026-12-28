# Budget Geek money rules

**Status:** rules as approved on 2026-12-16 (§8.1–8.2), extended by the user's decisions of 2026-12-17 (D19–D24, §8.4). This page is **rules version 2** (§10).

**Final implementation status (report stage, 2026-12-21).**
- **D1–D24 are built** in the code of freeze `008f20c6da16963ecb1fecf26e2166caca88beb44e98dec547e2a0ffaa501780`. The user's commit `e6de588257d1eda8af6ee3b93cef4b2e8ce17195` records exactly that tree.
- Every audited bug (MR-01 to MR-72) and every bug found this round (MR-73 to MR-83) has an active regression test that passes.
- What is **not** built: the PROPOSED rules P-1 to P-14 (§8.5) and the readings of Appendix A. They await the user.
- Per-decision status: §8.6. Results: [validation-report.md](validation-report.md), [runs-r2.md](runs-r2.md) and [release-readiness.md](release-readiness.md). Nothing is committed by this work or deployed.
- Code references are to the working tree of branch `calculation-running-fixes` on this date. That tree includes the not-yet-committed Update balance and How Today screen changes.
- Where an older paragraph of this page and §8.4 disagree, §8.4 wins. Every such paragraph has been rewritten or carries a "(revised by Dxx)" note.
- Rulings made by reviewers, not by the user, are listed for the user's review in [Appendix A](#appendix-a-readings-awaiting-the-users-review). Rules marked **PROPOSED** (§8.5) are not approved and must not be built until the user confirms them.

**Audience:** the team, and anyone who checks how Budget Geek calculates, for example a financial planner. Customers never see this.

The aim: the customer sees a few simple numbers, and every one of them follows exact rules that a professional can check line by line.

| File | What it holds |
|---|---|
| This page | The principles, the definitions, the two balance checks, the rules for each number, the decisions (D1–D24), the migration (§10), the storage contract (§11) and the readings awaiting review (Appendix A) |
| [numbers.md](numbers.md) | The number dictionary: every number, field by field |
| [examples.md](examples.md) | 34 worked examples, each calculated by hand and compared with what the app does today, plus E70–E80 for the decisions D19–D24 |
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
| 8 | It is defined exactly when "Can I afford it?" may differ from the month plan (L, Left to spend this month) | Safe to spend = money in hand − bills and goals before the next paycheck | §6 |
| 9 | Bills that later paychecks can't cover are reserved early | Paycheck budgeting; true expenses (YNAB rule 2) for the coming month | §4.2 Ahead |
| 10 | Exact amounts in the currency's smallest unit; rounding never makes or loses money | ISO 4217 minor units; integer ledgers | §2.1, §5.3 |

**Scope of principle 9 (revised by D23).**
- Every known obligation is checked at its own day, from today to at least one calendar month past the next payday, and further (up to 13 months) whenever a later obligation needs money that exists before it (§4.2, D23).
- Yearly bills are therefore reserved early only when the pay before them cannot cover them. They are not smoothed into equal monthly amounts (sinking funds), which is not part of the app today.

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
| Pay, **received**: ticked, or direct deposit on or after its day (a direct deposit answered "No, not yet in this balance" at a balance on its own day is received only when ticked, D19) | + | no | yes |
| Pay, **expected**: dated later, or due today or late and not ticked | no | no | yes (plan only) |
| Pay due on a balance's own day, **in question** (no answer yet, D19) | no (the typed balance is used as it is) | no | no (neither received nor expected); it counts in the month's pay for SaveM |
| Pay that **arrives early** (ticked before its date) | + from the day it arrives; that occurrence is settled | no | yes, in the month it arrived |
| One-off income typed on or after its date (this counts as confirming it) | + | no | yes |
| One-off income entered ahead of its date; stays expected until ticked, also after its date | no | no | yes (plan only) |
| Refund (cash) | + | lowers spending | no |
| Spending (cash or debit) | − | yes | – |
| Bill, **paid**: ticked, or autopay on or after its day | − | yes | – |
| Bill, **still due**: not ticked, not autopaid yet, overdue included | no | yes (plan) | – |
| Card purchase | no; adds to card owed | yes | – |
| Card payment | −; lowers card owed (any part above what is owed is a card credit unless the user confirms older debt, D21) | **no**, it is a transfer | – |
| Card refund | no; lowers card owed first, then makes a card credit (D21) | lowers spending | – |
| Move into savings | no | no; comes out of that day's amount, labelled "Moved to savings", never "Spent" | – |
| Take out of savings | no | no; returns to spendable money, into that day's amount in full (§5.2 rule 7) | no |
| Balance correction (Setup, Update balance, Catch up) | ± so that the bank figure equals the typed balance at the balance's moment; worked out each time it is read, never a fixed difference (D22) | no | no |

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
| **B** | In your bank | B(t) = X_K + the bank effect (§2.3) of every entry counted after K up to t, where K is the latest balance at or before t and X_K its typed figure (D22). An entry counted after K but dated at or before K's moment moves B just after that moment. Before any balance: the same sum from 0. So B equals each typed balance at that balance's moment, whatever earlier entries are later added, edited or deleted. Moves into savings and card purchases do not change it. May be negative |
| **corrections(m)** | Balance corrections of month m | Σ correction(K) over the balances K whose moment is in m, with correction(K) = X_K − B⁻(K) worked out when read (D22) |
| **Rcv** | Received | Pay + one-off income received this month. Pay **in question** (D19) is not received |
| **Exp** | Still to come | Income in this month not yet received: pay dated later, pay due today and unticked, one-off income still waiting for its day. Never in B, never available. Pay **in question** (D19) is not in Exp: it may already be inside the typed balance. **Overdue income** (round 4, the user's decision 2 of 2026-12-24; replaces "pay … late and unticked"): income of this month due **before today**, not received and not in question (pay answered "No, not in this balance" at a balance included, once its day has passed: the user's answer of 2026-12-24), is in no total (not Exp, not L, not SaveM, no saving share); it is shown on its own ("Pay not received yet") until ticked or skipped, and at month end D12 applies |
| **Due** | Still to pay | Bills of this month not paid (overdue included) + spending entered for a later day + unpaid bills of ended months (D8) |
| **C** | Card owed | Card purchases − card refunds − card payments + older card debt the user confirmed (D21), each at its own moment, since card tracking began (`CARD_TRACKING_START`, Dec 1 2026) or the last "set". Below 0 is a **credit** on the card: from a refund to the card beyond what was owed, or a payment above what was owed that the user did not confirm as older debt (D21). A credit is never bank cash |
| **Goal** | Save a little every month | The user's monthly saving |
| **SaveM** | This month's saving | min(Goal, pay + one-off income of the month), where pay counts every pay occurrence of the month: received, expected or in question (D19), but not overdue (round 4 decision 2). Corrections, refunds and take-outs never count (D9) |
| **SaveNow / SaveHeld** | Saved so far | Formula below the table |
| **result(m)** | A finished month's result | income received in m − (spending + bills paid + card purchases + older card balance paid) in m. Moves and take-outs are not part of it (they go straight to S). Pay that never came is not income. Pay still **in question** when m ends (D19) is not income of m either; if it did arrive, its money is already inside a correction of m. A later answer "Yes" makes it income of m (and the correction gives back the same amount, D22). An unpaid bill is not an expense of m; it stays Due (D8) |
| **kept(m)** | Saving kept in m | min(SaveM(m), max(result(m), 0)): the monthly saving actually achieved. It becomes protected savings when m ends |
| **R** | Rollover | R_legacy + Σ (result(m) + corrections(m) − net moves(m) − kept(m)) over finished, counted months from the rolloverFrom month on, since the last savings reset (D18), where net moves = moves in − take-outs. It can be negative: then it is an earlier overspend that this month must make up (**Behind**). R_legacy = min(V, 0) from the months before the migration (D20, §10) |
| **Moved** | Moved to savings | Σ moves in − Σ take-outs since the last savings reset |
| **S** | Protected savings | Σ kept(m) + Moved (all net moves since the reset) + max(V, 0) from the months before the migration (D20, §10) (+ a confirmed savings reset amount, D18). Take-outs come from S first, then from this month's SaveHeld. So S < 0 only while this month's saving is being taken out |
| **SaveHeld** | Saving held now | max(0, SaveNow + min(S, 0)): the **funded** part |
| **SaveBehind** | Saving not funded yet | max(0, Σ shares of income received and of pay in question − SaveNow): the **unfunded** part (round 4, the user's decision 3 of 2026-12-24). Held in A all the same (never let go because of overspending), never in the Savings total (it can't be taken out), and it lapses at month end (kept(m) is unchanged) |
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
- **D7 for ticks:** a tick entered after a balance, for an occurrence due before the balance's moment, is ambiguous; the cautious default for pay is "already in the balance", for bills "not yet"; the question settles it. *(Revised by D19: an occurrence due on the balance's own day is asked about when the balance is given, and its stored answer decides a later tick; only an unanswered one follows this default.)*
- **Second round of rulings (framework review 2):**
  - **Several ticks of one bill occurrence:** ticks by the same person are separate payments and add up (paying in parts). Ticks of the same occurrence by different people (partners) are the same payment and count once (D11); if their amounts differ, the app asks, and until then the cautious amount counts (for a bill the larger, for pay the smaller).
  - **A negative S at month end** (this month's saving taken out but not kept) moves into R: it was spent like any other money that month.
  - **Legacy months** (§10): v = result + corrections − net moves, as the app counted them before. *(Revised by D20: the months are **netted** as the released app netted them, V = Σ v; a positive V is protected savings, a negative V is Behind. A month is no longer split on its own.)*
  - **One-off income entered ahead and never confirmed** is dropped at month end, like pay that never came; a later confirmation still counts it on the day it arrived.
  - **Each income's saving share is never more than that income.** Shares are ordered by money date (pay by its occurrence day, one-off income by arrival; pay first on the same day) for cumulative rounding.
  - **Savings total** = max(S, 0) + SaveHeld.
  - **D18 and overspending:** money released by setting savings lower moves into R, where it first makes up any earlier overspending; the overspend is never erased from history.
  - **Editing a template** changes only occurrences not yet settled, from the chosen month on.
  - **A take-out larger than the savings total** is refused.
  - **Repeating occurrences dated before the first day of use** are history (above). **Entries the user makes that are dated before the opening balance** follow D7.

**SaveNow (saved so far).** Each income received this month carries a share of the saving:

```
share(x) = SaveM × x ÷ (Rcv + expected repeating pay + pay in question)
```

- **Bills come before saving:** a repeating paycheck's share is never more than what is left of it after the bills of its own pay period (its day → the day before the next scheduled repeating payday, across month end). *(Q4, the user's ruling of 2026-12-24:)* a bill whose amount varies counts at its real amount once known (the amount paid, or a payment entered for a later day), here and in Due; otherwise at its scheduled amount.
- Expected one-off income funds no saving until it arrives.
- **Pay in question (D19)** has a share worked out exactly like received pay, at its scheduled amount. It is held now, from the bank, so the hold is never smaller than if the pay had arrived. If the answer is "No", the share is released; if "Yes", it simply stays.

```
SaveNow = max(0, round( min( Σ shares of income received and of pay in question,
                             SaveM + min(L, 0),
                             max(0, B − DueBeforeP − Ahead − max(C, 0) − max(S, 0)) ) ))
```

- When nothing more is expected and no cap bites, the shares add up to SaveM. No income: SaveNow = 0.
- The caps mean SaveNow (the funded saving) is never counted after it was spent and never hides a shortfall.
- **Saving behind** (SaveBehind) = the shares of income already received that the caps could not fund. *(Round 4, the user's decision 3 of 2026-12-24, replaces "the caps … never make anyone short" and "never as Short":)* it stays held in A, so overspending shows as a shortfall that includes it ("Short until <date> · includes $X of this month's saving"); the Savings screen shows "This month: X of Goal" (funded) and "$Y of it isn't covered by money in the bank yet" (unfunded).
- **Same-day order** (the user's ruling of 2026-12-24 on gap #6328): on one day, pay before one-off income; then money already in the bank or held, in the order it got there (a direct deposit, pay in question and pay answered "Yes, already in this balance" count from the start of their day; a pay ticked or typed, from when it was entered), before pay still expected; then by when it was entered.

### Balance check M (the month)

```
B + Exp = L + Due + SaveM + S + C + U
```

The money in the bank plus what is still to come this month is left to spend (which includes rollover), still to pay, this month's saving, protected savings, or owed on the card.

### Balance check H (now)

```
B = A + DueBeforeP + Ahead + SaveHeld + SaveBehind + max(C, 0) + max(S, 0) + U − LB
```

*(Round 4 decision 3: SaveBehind, the unfunded saving, is held in A as SaveM is in L.)*

U is money from unconfirmed automatic-only months (usually 0). LB was the update-month legacy bridge of the first §10 proposal. **D20 retires it: LB = 0 for every budget, always**, because it counted protected savings as cash. The symbol stays in the formulas and in the framework's `Numbers` so that older notes still read; any implementation must give 0.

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
- *(Replaced by round 4, the user's decision 2 of 2026-12-24: "Late or missing pay stays in L until the month ends".)* Overdue income (due before today, not received) is not in L; it is shown on its own. Pay due today still counts. At month end pay that never came is dropped from R, S, Year and exports (D12).

### 4.2 Left to spend until payday (A): money in hand

**P, the next payday:** the first day after today with repeating pay that is neither late nor due today and unticked (D1). If this month has none, next month's first payday (D2). With no repeating pay at all, the end of the planning period (P-5: the expected income day or today ⊕ 1 month, whichever is later); every screen says that day (the user's decision of 2026-12-27). Only repeating pay sets P. Every "until \<date\>" on every screen is P, from one function.

**H, the horizon (D23; replaces the D2 horizon "the later of next month's first payday and the first payday after P").** H is the first day *not* checked; every day from today to H − 1 is checked.

```
E_min = P ⊕ 1 month                         (P's day number in the next month; that month's last day if it is shorter, §2.2)
Cap   = max(E_min, (today ⊕ 13 months) − 1 day)
m*    = min over t in [today, Cap] of cash(t)
d*    = the latest t in [today, Cap] with cash(t) = m*
E     = max(E_min, d*)
H     = E + 1 day
```

- The window always reaches **at least one calendar month past the next payday** (E_min), and **further whenever a later obligation needs money that exists before it**: that is exactly when the lowest point of cash(t) falls after E_min (d* > E_min).
- With no repeating pay, no future pay is counted, so cash(t) only falls; P-5 (§8.5, decided 2026-12-21) replaces the window to Cap with the planning period: P = max(expected income day, today ⊕ 1 month), never past Cap, H = P + 1 day; bills after it are the projected gap G (Plan only).
- Cap is a bound chosen by the reviewers, not by the user (Appendix A.7). It is not a full guarantee: see D23 point 4.

**Cash at each deadline.** For every day t from today to Cap:

```
cash(t) = B − SaveHeld − SaveBehind − max(C, 0) − max(S, 0) − U + LB          (LB = 0, D20; SaveBehind: round 4 decision 3)
        + Σ expected repeating pay dated in (today, t], each net of its saving share
        − Σ unpaid bills and later-dated spending dated ≤ t (overdue included)
```

Late pay and pay due today but unticked are not in the sum (D1); nor is pay in question (D19). Bills dated on a payday are in the same cash(t) as that pay. Future occurrences use the templates as edited for their month (an edit from a month on, a skip), at their scheduled amounts. A later pay's saving share is its share in its own month (§3).

```
A = min over t in [today, H − 1] of cash(t)        (= m*)
```

This is the same number as the earlier formula A = B − DueBeforeP − Ahead − SaveHeld − SaveBehind − max(C, 0) − max(S, 0), where DueBeforeP = bills dated before P and Ahead = max(0, cash(P − 1) − min over t in [P, H − 1] of cash(t)): how far the later deadlines dip below cash(P − 1) (later pay counted net of its saving share, which bills always come before). Written as a minimum over deadlines, it checks **every intermediate deadline**, not just the end (D13, D23).

**Why the window is long enough (D23).** Today's amount is never more than A (§5.4), and A is the lowest cash(t) up to Cap. So spending exactly what the app shows leaves every cash(t) up to Cap at 0 or more, day after day: no obligation inside the window (at least 13 months) can be made unaffordable by following the app. Obligations after Cap are not checked (D23 point 4).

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

- The first term checks every deadline up to the horizon H of §4.2 (D23: at least a calendar month past P, longer when a later obligation needs today's money): after today's amount, every later day can still have `s` and every bill is still funded on its day (sustainability).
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
- when new money arrives (one-off income, higher balance, refund beyond what it resolves, a bill settled lower): it is shared from its own day on. **A take-out is not shared** (the user's decision of 2026-12-26): it comes into its own day in full, the mirror of a move in (rule 7), and is not a re-spread;
- when spending passes the allowance by at least one minor unit, or money is lowered beyond the rollover (overspend): ρ = 0 and what is left is shared over the remaining days;
- when pay goes late and P moves later (D1).

### 5.2 Kept from today's philosophy

1. Equal shares; the count starts on the 1st for a budget used before, or on the first day of use.
2. Rollover in full to the next day.
3. Overspend is shared kindly over the remaining days; the breakdown keeps the planned share so the dip shows.
4. Less money comes off rollover first.
5. New money is shared from its own day on; never handed to past days. (A take-out is not new money here: rule 7.)
6. On payday the previous run's leftover carries in whole; a negative leftover is taken from the new money first; a pay ticked on its due day starts the new run that day.
7. A move into savings comes out of the day it is made and is labelled "Moved to savings". **Money taken out of savings comes into the day it is made in full** (the user's decision of 2026-12-26: "adding and removing from savings should always work and show in or out everywhere"); unspent, it rolls into the next day like any leftover (rule 2), first making up a day that ran behind. So moving money in and taking it back out leaves today exactly as it was.
8. No number when the month is over ("over by" / "into your savings by"); "short until \<P\>" before payday.

### 5.3 Rounding

`s` is exact. Today's amount is rounded half away from zero to the minor unit; the last day gets exactly what is left. Spending exactly the shown amount every day uses the run exactly. The breakdown's share line is the planned `s` rounded; the rolled-over line is the total minus it.

### 5.4 Invariants (all tested, §9)

- Today's left ≤ min(L, A).
- Spending exactly the shown amount every day, with scheduled pay arriving on its day, keeps every bill, the card and the committed saving fundable on its day (sustainability).
- When a budget cannot fund its deadlines, A < 0 and no positive amount is shown beyond money that is genuinely free today.
- The days of a run, each spent exactly, add up to the run's money exactly.

### 5.5 Calendar and graph
- **Round 3 D4 (2026-12-22), the chart equals Today on every day.** Each coming day on the graph is what Today will show on it if nothing more is entered: pay due by that day counted as arrived, and an entry dated ahead (a refund, money taken out of savings) counted from its own day, the month read again as of that day (monthSummary.monthOnDays, MR-92). With no repeating pay a day short over the planning period shows the shortfall as Today does (MR-93). A spend dragged onto a day previews exactly what recording that purchase on that day gives (P7 `recorded:`); with no repeating pay later days may lose less than the spend (the P-5 spread redistributes it, decision of 2026-12-21), never more, and never gain. See [graph-verification.md](graph-verification.md).

**Past days are frozen as shown** (MR-42).

**The coming days.** For each coming day t, the graph shows what Today would show on t if nothing more were spent from now on: what each earlier day leaves rolls over (§5.2 rule 2), short days are drawn below zero by the shortfall and "over" days by the month's shortfall (§4.2). **The graph assumes that a pay still to come arrives, and is ticked, on its own day**; an assumed tick counts from the start of its day, after that day's direct deposit (§3 same-day order; fixed after the it10 runs, 2026-12-25). So on the graph a coming pay is never overdue; only pay due today or earlier and still unticked is overdue from tomorrow on (round 4 decision 2). **One-off income entered ahead is never assumed** (the user's decision of 2026-12-26): the graph counts it only once it is received, so on its day it is still to come and, unconfirmed, overdue from the next day on, as Today will have it. The widget assumes nothing more is entered or ticked: each later widget day is Today read on that day (§8.7 #9), so on the widget a pay still unticked after its day is overdue from the next day on. Spending already **entered** for a coming day is a real entry: it counts as D13 says (it is in L and in Due from the moment it is entered, so it can lower today and the days before its own day), and it is taken off its own day.

**A spend tried by dragging a day (D24).** Dragging day d down by x tries a purchase of x **made on day d itself** (as if typed on d, for d). It is *not* a purchase entered today for a later day. So:
- **today and every day before d keep exactly the figures they showed before the drag**; a day before d never moves while d is dragged;
- day d shows what Today would show on d after spending x that day: the day's amount − x, or "short X until \<P\>" / "over by" when x goes past what is in hand or past the month (§4.2);
- each day after d shows what Today would show then, with x spent on d and nothing else spent: when x was more than day d's amount, the overspend is shared kindly over the remaining days from d + 1 (§5.1, ρ = 0); when it was not, the next days simply carry less over.
- Dragging today (d = today) is the same as entering the purchase today: today and the later days change (E47).
- Entering a future-dated spend **for real** is unchanged (D13): it is in L and Due at once and may lower today. Only the drag is read as "on that day".

Worked: [examples.md](examples.md) E80.

---

## 6. Can I afford it?

```
most = max(0, min(L, A))      exactly, in minor units
```

- **"Yes"** ("You'd still have X left today"): price ≤ today's left (never above most).
- **"Yes, if you go easier"**: price ≤ most.
- **"Not right now"**: otherwise, showing most, or "Nothing more fits until more money comes in".

**Against Left to spend as shown (D5).** Spent and How Today show the smaller of A and L, so whenever that is $0 or more, most equals it exactly; below zero they say "short" or "over by" and most is 0 (the user's question of 2026-12-27; test J-4).

**When it differs from the month plan L (principle 8):** only when A < L. From checks M and H:

```
L − A = Exp − (Due − DueBeforeP − Ahead) − (SaveM − SaveHeld − SaveBehind) − min(S, 0) + max(−C, 0)
```

*(Round 4 decision 3: SaveBehind, the unfunded saving, is held in A as SaveM is in L.)*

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

## 8. Decisions (as approved 2026-12-16, extended 2026-12-17)

### 8.1 Approved as proposed

| # | Rule |
|---|---|
| D1 | Pay that is late, or due today and not ticked (and one-off income entered ahead of its date), is not counted until ticked. P becomes the next on-time payday; money in hand is re-spread over the longer run |
| D2 | Protection crosses month end, up to the horizon H. *(H as defined by D23, §4.2. The earlier horizon, "the later of next month's first payday and the first payday after P", is replaced.)* |
| D4 | How Today's total and the first-number slide show the smaller of "until payday" (A) and the month figure (L), so they match "Can I afford it?" |
| D6 | Update balance and Setup ask about pay and bills due today, including autopay and direct deposit. *(Made exact by D19: which items, what each answer means, the stored answer, and the default when there is none. Catch up asks too.)* |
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
- A tick of an occurrence due before the balance's moment uses the occurrence's due day as the money-moved date. *(For an occurrence due on the balance's own day, D19 decides. For the month such a tick counts in, see §8.5 class F.)*
- The pins (carriedAt, heldPastAt) stay valid across month end (MR-13). *(Under D22 the bank figure no longer depends on them: every balance anchors B at its own moment in every later month, which is what MR-13 asked for. The pins remain as the history of how an older correction was worked out.)*
- *(Extended by D22: the correction is worked out from the stored typed balance each time it is read, so adding, editing or deleting an earlier entry never moves B at or after the balance.)*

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

**D15: excess card payments are never silently treated as spending.** *(Revised by D21, §8.4: refunds reduce what is owed first; the extra above what is owed is a **card credit unless the user confirms older debt**. The "cautious reading" at the end of this entry, which booked an unanswered extra as an older balance, is withdrawn.)* When a payment exceeds what the app knows is owed, the extra is one of four things:
- **existing debt**: card debt from before tracking, or not entered;
- **an overpayment**, which leaves a credit on the card;
- **a refund already on the card**;
- **a positive credit**.

The app asks once: "You paid $X more than Budget Geek knew you owed. Was it an older balance, or is it a credit on your card?"
- Older balance → the extra is booked as "Older card balance paid". It is not spending in Spent, Year or export, but the money has left the bank, so it lowers L.
- Credit → C goes below 0. That credit pays future card purchases and is never cash for bank bills.
- ~~Until answered, the cautious reading applies: the money has left the bank, it is not credit, and it is not spending.~~ *Withdrawn by D21: until answered, the extra is a card credit.*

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

### 8.4 The user's decisions of 2026-12-17 (D19–D24)

Each decision is quoted in the user's words, then written as a rule. Notation: a balance K has a typed figure X_K and a moment τ_K (when it was typed; for ordering against entries from other phones, its arrival time `savedAt`, as in D7). Its local day is day(K). An item's amount a is its scheduled amount, or the amount of a tick of it when one exists. Hand-worked examples are in [examples.md](examples.md) E70–E80.

#### D19: pay and bills due on the balance's own day

> "An entered bank balance is authoritative. Ask whether scheduled pay or bills due that day are already reflected in the entered balance. Persist the user's answer. Never count the same transaction twice or assume that a scheduled paycheck has arrived."

**1. Which items are asked about.** Every screen that saves a balance (Setup, Update balance, Catch up) asks about each item **due on day(K)** that no entry created before K has settled:
- every repeating pay occurrence, direct deposit included;
- every repeating bill occurrence, autopay included (the card's autopay bill too);
- one-off income entered ahead, and spending entered ahead, dated day(K).

Not asked: items ticked, paid in full or skipped by an entry created before K (they are inside X_K, D7); items answered Yes at an earlier balance (they are inside it, so inside every later one); items due on other days (late pay and overdue bills follow D7 and D8; see PROPOSED P-4).

Reading of "scheduled pay or bills" (Appendix A.7): repeating occurrences, and entries the user made ahead for that day. Both are money the app expects on that day, and both could otherwise be counted twice.

The question is one per item, one per screen: "Is \<Pay A\> already in this balance?" **Yes / No**. An item left without an answer follows point 4 and is asked again. (**PROPOSED P-9:** no "skip", so the balance is saved only with an answer for every item. Not approved; until it is, the screen may be left and point 4 applies.)

**2. What each answer means.**

| | **Yes**: already in X_K | **No**: not yet |
|---|---|---|
| Pay (direct deposit too) | Received, inside the balance: in Rcv (a), not in Exp, funds its saving share. B gets nothing more (X_K already holds it) | Still to come: in Exp (a), not in Rcv; not in cash(t), since it is due today and unticked (D1). When ticked later it is **new money**: B + a at the tick's moment, Rcv a, re-spread (§5.1). A direct deposit answered No is treated the same way: it is **not** assumed to arrive later that day, and counts only when ticked ("never assume that a scheduled paycheck has arrived") |
| Bill (autopay too) | Paid, inside the balance: in bills paid (a), not in Due. B loses nothing more | Still due: in Due, DueBeforeP and cash(day(K)). When ticked later, B − a at the tick's moment. An autopay answered No is paid at the end of day(K), as autopay always is (money out, so this is the cautious side) |
| Entered-ahead income / spending dated day(K) | Moved inside the balance (income received / spending done) | As pay / spending dated later: income waits for its tick (§2.3); spending lowers B at the end of day(K) |

In correction terms (D22): B⁻(K) counts the item's money when the answer is Yes and not when it is No, so correction(K) never counts it a second time.

**3. The persisted answer.** Stored on the balance entry, `sameDayIn[occurrenceId] = true | false` (§11). It belongs to the budget: partners read the same answer, and it is never asked again for that balance. A newer balance given the same day asks again only about the items still open (answered No, or not answered), with the earlier answer as the starting choice; the newest balance's answer counts. An item answered Yes is settled and is not asked again (point 1).

**4. Before an answer (the default).** This arises where no answer was given: an item left without an answer (point 1), a balance saved by an older app's phone after the migration (a partner's phone not yet updated, §10.2), or an item that became due on day(K) after K was saved (a template added or edited). Balances saved before the migration are not in this list: step M3 records the released app's reading for them (§10.2). These defaults are the reviewers' readings, not the user's words (Appendix A.7). The readings below are the ones that never count a transaction twice, never assume pay arrived, and never overstate spendable money (worked in E70 and E71):
- **Pay (direct deposit too): "in question".**
  - Not in Rcv: it is not assumed to have arrived, and it is not shown as received.
  - Not in Exp: it may already be inside X_K, and counting it as still to come could count it twice.
  - It adds nothing to B, now or at a later tick, until answered.
  - It is in the month's pay for SaveM, so the goal does not shrink because an answer is missing (which would raise L).
  - Its saving share is held from the bank now (§3, SaveNow), so A is never higher than it would be if the pay had arrived.
  - Result: L and A are never higher than the figures the true answer would give, whichever it is (E70).
- **Bill (autopay too): "still due".** It is in Due, DueBeforeP and cash(t), so its money is held. It is **not** taken from B until it is answered or ticked: an unanswered autopay is not paid automatically at the end of day(K). Paying it automatically would take the same payment out of B a second time whenever it was already inside X_K. If it was in fact already paid, its amount is held once more than needed until the answer comes, but B stays X_K and the payment is counted once. If it was in fact not yet paid, B is above the bank by the bill until the answer, while A and L already hold it.
- **Entered-ahead items dated day(K)**: income as pay in question; spending as a bill still due.
- The question shows again each time the app opens until it is answered.

**5. A later tick of an item due on day(K).**
- Answered **Yes**: the tick is the same money. It counts once; its amount replaces the scheduled amount; B does not change.
- Answered **No**: the tick moves money at its own moment (pay +a, bill −a).
- Pay **in question**: the tick says it has arrived, so from the tick on it is in Rcv. Whether it was inside X_K is still asked ("Was it already in the balance you gave at \<time\>?"); until answered, it is cautiously inside (B unchanged, the D7 reading for money in). Answer No: B + a at the tick's moment.
- Bill **unanswered**: cautiously not inside (B − a at the tick's moment, the D7 reading for money out).
- The later answer is stored the same way (the tick's `inBalance`, §11).

**6. Partners, Apple Pay and the three balance screens.**
- **Partners:** one answer per balance and item. A partner's tick follows it; two ticks of one occurrence count once (D11).
- **Apple Pay:** an import linked to a bill due on day(K) is that bill's payment. Answered Yes: it is the payment already inside X_K (counted once, B unchanged). Answered No: it lowers B at its purchase time, or at its arrival when it was bought before τ_K (the explicit answer wins over the purchase time). Unanswered: D7's cautious reading for money out.
- **Setup, Update balance, Catch up** all give a balance and all follow this rule. At Setup, items due before the first day of use are history (§3 rulings); items due on the setup day itself are asked about.
- Days are local calendar days (§2.2).

#### D20: historical months and a versioned migration

> "Preserve historical financial data, existing protected savings and legitimate rollover. Use a versioned, backward-compatible migration. Never silently change historical financial records or convert protected savings into discretionary spending. Test migration idempotency."

1. **Rules version.** A budget-level `rulesVersion` (§11). Absent = **1** = the rules of the released app (branch `main`, commit 53c6481, where earlier months are carried as one netted figure by `carryInto`). **2** = this page. A phone never lowers it.
2. **Ordered, idempotent steps** (§10). Each runs every time a version-2 app opens the budget, and each checks before it writes, so a second run writes nothing and an interrupted run is finished by the next one.
3. **Legacy months** (from the carry start to the month before rolloverFrom's month) keep the released app's rule **exactly**: each month's value v1(m) (§10), **netted** into one figure V = Σ v1(m), as the released app showed it. A positive V is protected savings, a negative V is Behind. Savings-jar moves made in those months stay protected savings (Moved). Nothing in those months is re-read under D3, D8, D14 or the first-day-of-use ruling.
4. **Never converting protected savings into spending.** The update-month bridge LB of the first §10 proposal counted legacy savings as cash until the first payday. It is **retired: LB = 0**. Protected savings, legacy ones included, are never in A or in today's amount; only an explicit Take out releases them (D3).
5. **Legitimate rollover** from the months from rolloverFrom on follows D3 (R).
6. **Older corrections** are anchored at the figure the app showed when the migration first ran (§10, step M3), so B does not change at the update. (Other figures can change at the update, each for a stated reason and never silently: §10.5.) After that, D22 applies to every correction.
7. **Class B resolved:** (1) LB counts nothing (so the jar-move question disappears); (2) legacy months are netted (the app's reading), not split month by month (the models' reading). Both models must follow; see Appendix A.
8. **Idempotency test:** running the steps twice gives the same stored plan and entries, byte for byte, and the same value for every number of §3, at every moment. Running them on a budget already at version 2 writes nothing. Worked: E72.

#### D21: card refunds, payments above what is owed, card credits

> "Refunds reduce outstanding credit card debt first. A payment exceeding the verified outstanding debt creates a card credit unless the user confirms previously untracked debt. Never discard card credits, create fictional expenses or treat card credits as bank cash."

1. **Refund to the card:** C − r at its moment. It comes off what is owed first; whatever is beyond what was owed makes a credit (C < 0). It is never dropped and never clamped at 0.
2. **Verified outstanding debt** at a payment's moment = max(C, 0), with C as in §3 at that moment: every purchase, refund, payment, "set" and earlier D21 answer before it, in moment order.
3. **A payment p above it:** extra e = p − max(C, 0).
   - **Default (no answer) and "credit":** e is a card credit: C after the payment = C − p < 0. The payment stays a transfer: L does not change. B falls by p; A falls by e only, since the debt part was already held as max(C, 0), and a credit is not cash.
   - **The user confirms previously untracked debt** ("I owed more than Budget Geek knew"): e is booked as **Older card balance paid** on the payment's day. It is not spending (Spent, Year, export) but it lowers L and the month's result; C after the payment = C − (p − e) = min(C, 0) (0 when the card had debt; an earlier credit is kept, never discarded).
   - Asked once, when the payment is saved: "You paid \<e\> more than Budget Geek knew you owed. Is it a credit on your card?" **Yes, a credit / No, I owed more**. Stored as `cardExcess` on the payment (§11). Absent means credit.
   - A "set" (D17) above C is also a confirmation of older debt (§3 ruling), and is the verified figure from then on.
4. **How a credit is used later:**
   - a card purchase uses it first: C rises toward 0, and only the part above 0 is debt that A holds;
   - a refund to the card adds to it;
   - a payment while C ≤ 0 is all extra (point 3);
   - a "set" replaces C with the card app's own figure (the user's verified figure; the set says what is owed now, including any credit, `cardCredit`);
   - it carries across month ends with C.
5. **Never bank cash, never an expense:** cash(t) and A hold only max(C, 0), so a credit never pays bank bills and never raises A, Short or the run-out day. It does raise L, by max(−C, 0) (§6), because it can pay for card purchases. The extra is never spending and never income. A credit becomes Older card balance paid only by the user's confirmation.
6. **Class C resolved.** The extra is measured after refunds (point 1), and the default is credit. MR-33's example: buy 100, refund 30 → C 70; pay 100 → extra 30 → credit, C = −30. Typing the real 2,900 then books nothing: L 2,930. That is MR-33's test. The models' D15 "older balance" default is replaced by credit (E73).

#### D22: changing entries dated before a reconciled balance

> "The most recent reconciled bank balance remains authoritative at its effective timestamp. Adding, editing or deleting earlier transactions must recalculate the reconciliation adjustment without incorrectly changing the reconciled bank balance. Preserve legitimate changes to outstanding obligations, card balances, savings and spending history."

1. **The correction is worked out when read, never stored as a fixed difference:**

   ```
   correction(K) = X_K − B⁻(K)
   B⁻(K)         = X_K′ + Σ bank effect of the entries inside K that are not inside K′
                   (K′ = the balance before K; with none, X_K′ = 0)
   B(t)          = X_K + Σ bank effect of the entries counted after K with money moment ≤ t
                   (K = the latest balance with τ_K ≤ t)
   ```

   An entry is **inside** K when its money moment is at or before τ_K and either it was created before K, or it was created after K and is answered "in the balance" (`inBalance` true), or it is unanswered money in (D7), a tick of pay in question included (D19). The items D19 asks about at K (an occurrence due on day(K) that nothing before K settled, or an entry made ahead for day(K)) are the exception: each is inside K exactly when its answer is Yes (`sameDayIn` true), with its amount even when no tick exists; with no answer it follows the D19 defaults. An entry counted after K whose money moment is at or before τ_K moves B just after τ_K, so B(τ_K) = X_K always. Pay in question with no tick is no entry and adds nothing to B⁻(K) (so correction(K) holds its money if X_K does, E70). Every other entry is **counted after** K. X_K is the anchor of §10/§11: the typed figure for balances given in version 2, the migration anchor for older ones.
2. **Consequences.**
   - Adding, editing or deleting an entry inside K changes correction(K) by the opposite amount. B at and after τ_K does not move.
   - Every typed balance is authoritative at its own moment, the most recent one included. An entry between two balances changes only the later one's correction.
   - An entry counted after K (dated later, or created later and answered "not in the balance", or cautiously not inside) changes B after τ_K, as it should. B at τ_K itself stays X_K. An entry added later for an earlier day is cautiously counted after K until answered: this is D7's approved default, which D22 does not change (Appendix A.7).
3. **What changes legitimately**, by the ordinary rules of this page:
   - spending history: the month result and category totals of the entry's month (Spent, Year, export);
   - outstanding obligations: deleting or lowering a tick makes the bill (or pay) due (or expected) again. The bank figure still says X_K, so the money that tick explained is now unexplained, and L falls by it (E74);
   - card balances: C for card entries (they have no bank effect);
   - savings: S and Moved for moves and take-outs; kept(m) and R for finished months.
   - correction(K) is in τ_K's month (corrections(m)).
4. **Several balances in one month** (`balanceSteps`): each step is a balance with its own anchor and the same rule. Two phones saving a balance at almost the same time (MR-38): both are anchors, and B equals the later one after its moment; nothing adds up.
5. **Older difference-only corrections** are converted by migration step M3 (§10): anchor = B just after the correction, as the app showed it when the migration ran. From then on they follow this rule.
6. **Class E and MR-25 resolved:** deleting or editing an entry dated before a balance no longer moves B.

#### D23: future bill protection (the horizon)

> "Check at least one calendar month beyond the next payday, extending further when known obligations require earlier funding. Evaluate every intermediate cash-flow deadline. Ensure weekly, biweekly, twice-monthly, monthly and irregular income schedules are supported. Never allow a short calculation horizon to make unaffordable spending appear safe."

1. **The rule** is §4.2: H = E + 1 with E = max(P ⊕ 1 month, d*), where d* is the latest day up to Cap at which cash(t) reaches its lowest value. A = min of cash(t) over every day of the window. §5.1 uses the same window.
2. **Extension, exactly.** A known obligation "requires earlier funding" when the pay that arrives before it (net of saving shares) cannot cover it together with the obligations before it, so that cash(t) dips at or after it lower than anywhere earlier. The window is extended to the latest such dip. Ties go to the later day.
3. **Every intermediate deadline:** the minimum runs over every day, not only paydays or the end.
4. **Hard cap: 13 calendar months after today** (Cap = (today ⊕ 13 months) − 1 day), or P ⊕ 1 month when that is later (pay every quarter or year). The user's decision sets no upper limit; the cap is the reviewers' bound, listed for the user's review in Appendix A.7.
   - The longest repeating rhythm in the app is yearly, so 13 months contains at least one occurrence of every repeating obligation after the minimum window.
   - Beyond a full year the schedule repeats. A dip later than the cap can only come from obligations that are larger than pay over the year (a yearly deficit). The 13 months hold one year of that deficit, not every later year's. **Limitation:** with a yearly deficit, spending what the app shows can still leave a shortfall in a later year. The "your bills are more than your pay" notice (§8.3) is the place to warn about it; it is not proposed now.
   - A bound keeps every reading computable: at most about 400 days per reading.
   - Spending entered for a day beyond the cap is in Due (L) but not yet in cash(t). It enters the window when the cap reaches it.
5. **Income schedules.** P is always the first day after today with an on-time repeating pay occurrence (D1). The schedules generate their occurrence days as follows:
   - **weekly:** every 7 calendar days from the template's first day;
   - **biweekly:** every 14 calendar days from the template's first day (a month can have three paydays);
   - **twice-monthly:** two days each month, each clamped to the month's last day; if both land on one day, the earlier moves to the day before (MR-47);
   - **monthly:** day n, clamped to the month's last day;
   - quarterly, yearly and every-N-days templates: their own step, the same way;
   - **irregular:** income with no repeating template (one-off income only). No future income is ever counted (D1: one-off income counts once received). P is the 1st of next month; cash(t) only falls, so the window runs to Cap and A holds every known obligation up to Cap. This is the strict reading of "never allow a short horizon to make unaffordable spending appear safe". Its effect on people with irregular income is large: see PROPOSED P-5, which needs the user's decision.
   - Several pay templates: P is the earliest; every template's occurrences are in cash(t).
   - Worked for each schedule: E75 weekly, E76 biweekly, E77 twice-monthly, E78 monthly, E79 irregular.
6. **Class H resolved** (weekly or biweekly pay with a monthly bill larger than the pay before the old H): the window now always reaches the next month's bills after P, and further when they dip lower.

#### D24: the graph — a dragged day never moves earlier days

> "one bug that was introduced is that when the next day in thegraph is pulled down in pulls down the previous day thats impossible because the day is in the past... this was fixed before make sure it stays fixed"

(Verbatim. In plain words: pulling a day down on the graph must not pull down the day before it.)

- A spend tried by dragging day d changes day d and the days after it only. Today and every day before d keep the figures they showed. The rule is §5.5.
- It replaces stage E4's reading (MR-21 fix, 2026-12-16), "a tried spend counts exactly as entering it, which also lowers the days before it". That reading is withdrawn for **tried** spends.
- Entering a future-dated spend for real is unchanged (D13).
- The older test expectation "a later spend does not change an earlier day" (tomorrow 200 when 50 is tried on the day after) is the correct one again; the E4 value 195.45 is not (E80).
- P7 ("graph = entering the spend") must compare days ≥ d with the purchase **made on day d**, and days < d with the graph before the drag.

### 8.5 What the rules already say about the remaining failure classes, MR-28, and proposals

> **Round 3 Part C (2026-12-21, [fixlog-round3C.md](fixlog-round3C.md)).** Built: **Q-A, P-3, P-7** as one duplicate experience (a payment typed again for a settled occurrence, or a typed purchase with an Apple Pay purchase's amount and day, is marked "Possible duplicate" when saved and asked "Is this the same one?" only when opened; pending spending counts in full, pending income never raises B, L or A; never merged on merchant, amount and day alone); **Q-B** (D7's question at "Received" for income entered ahead, default inside); **P-6** ("Part of it", an exact older-debt part); **P-8** (entries carry `rv`; a weekly notice when a partner writes without it); **P-13** "Change answer" on Update balance. **P-4 is approved but not built yet.**
>
> **Round 3 Part D1 (2026-12-21, [fixlog-round3D1.md](fixlog-round3D1.md)).** Built: **P-4**. On Update balance, pay past its day and not received (not a direct deposit) joins the "Already in this balance?" Yes/No list and starts unanswered; a late bill keeps its tick (ticked = Yes; untouched = not answered). Only items of the balance's own month are asked (late pay leaves L at month end, §4.1), and no row is added: late pay was already listed, as a tick. Reading (D19 points 2, 4, 5 unchanged): pay Yes, received on its due day inside the balance; No, still to come; **not answered, in question** (never counted again on top of the balance; also late pay whose tick, made before the balance, is deleted after it, as P-11 reads an item of the balance's own day); as D19 point 3, a Yes at any asking balance settles the item, otherwise the newest asking balance's answer counts (a late answer replaces the own day's No); a bill Yes, paid on its due day inside the balance; No or not answered, still due. A late item is **not** asked again each time the app opens (only today's items are, D19 point 4); it is listed again at the next balance. Not built: late items of an earlier month (within 31 days) — a bill of an ended month stays owed (D8) and late pay of an ended month is already out of L, so both defaults are cautious. Also built: the permanent P-8 line on Share budget; "Older debt: X · Change" / "Credit on the card: X · Change" under each answered card payment (P-6; dismissing the question again changes nothing); How Today's "Held: X may be a duplicate" line per pending duplicate income.
>
> **Round 3 decisions (the user, 2026-12-21; [decisions-needed.md](decisions-needed.md)).** Built in round 3 Part A ([fixlog-round3A.md](fixlog-round3A.md)), in the app and both reference calculators:
> - **P-1 approved.** The day-level card order below is the rule. With it, the card's D7 ruling still holds for a set made that day: a refund or payment typed on another day for the set's own day and entered after it is cautiously in the set (MR-82).
> - **P-2 approved with a change.** A tick keeps its scheduled day (`scheduledFor`), the day the money really moved (`actualDay`, optional: "Paid on" / "Received on"), and when it was confirmed (`createdAt`) apart. (1) `actualDay` decides when given. (2) Otherwise, a tick a later balance holds (answered Yes, or pay read cautiously inside) counts on its due day: for a tick made with the circle (which knows only its confirmation), and for a payment typed with the item's name whose typed date is after that balance (its money moved before it, triage-2 R2). A typed date on or before the holding balance is its actual day and stands. (3) Otherwise a tick counts when it was confirmed (the circle) or on its typed date. B is unchanged (D7, D22). A payment typed after a balance the released app saved, before the migration, was counted on top of it (§10.2 M3 (a)) and keeps its own date. The calculators use only what the app is told. *(Round 3 D3c, the user's decision of 2026-12-22, MR-89: a tick the released app made, which it dated on its occurrence's due day in an earlier month (`date` = `scheduledFor`), is read as version 2 dates a circle tick, on the day it was confirmed, and (2)-(3) apply to it: it counts in the month the money moved unless a balance between its due day and the tick holds it. MR-90: one-off income the released app saved ahead of its day and dated on a day before the update's day counts as received on its date, as that app counted it, so a released-app balance after it holds it; dated on the update's day or later it waits to be confirmed. A released-app entry is one made before `rolloverFrom`; before the server's stamp, any entry not saved by this version (no `rv`). services/releasedAppEntries.ts.)*
> - **P-11 and P-14 approved as proposed** (no change; pinned by tests).
> - **P-12 approved with a change.** The rest r of a bill paid by hand, due on the day of a version-1 balance in a legacy month and paid in part before it, is an outstanding obligation from the migration: owed (Due) and reserved at once, and B stays the typed balance until it is paid. The legacy month keeps the released app's total (the whole bill: protected savings kept, D20), and r, still in the bank, is rollover that its Due reserves (L unchanged). Example #749: B 146.867, Due r 52.352, S 94.515, R 52.352; after paying, B 94.515, Due 0, S 94.515.
> - **P-13 approved with a change.** Dismissing is not reversing. Closing a question or skipping an unanswered item stores nothing (cautious defaults). Skipping an item answered "Yes, already in this balance" asks "Skip it anyway?": **Skip it** is the explicit reversal (`sameDayIn[id] = false`, `sameDayChanged[id]` = when; no answer deleted); **Keep it** skips nothing. A skip that reaches the data without that step (an older phone) leaves the Yes standing: its occurrence is read as not skipped.
> - P-3, P-4, P-5, P-6, P-7, P-8, Q-A and Q-B are approved (some with changes) and built in Parts B and C. P-9: keep Skip.

Classes A, B, C, E and H of [validation-report.md](validation-report.md) §5 are settled by D19, D20, D21, D22 and D23 above; class I follows from them. The rest:

**Class D: card order within a day, for entries typed for another day.**
- **What the README requires.**
  - §2.2: an entry belongs to the local calendar day it was made for; it has no time of day.
  - D7: entries are ordered against a balance or a set by when they were made or arrived.
  - §3: C applies each card entry at its own moment.
  - Under D21 the order of purchases, refunds and payments within a day no longer changes C when no answer was given: credit by default makes C = purchases − refunds − payments, in any order. Order changes C only when an extra was answered "older debt", or around a "set".
- **Where the README is silent:** the moment within its day of an entry typed on another day.
- **PROPOSED P-1 (needs the user's confirmation).** The rules use only what the app is told: an entry typed for another day has no time. Within that day, a card purchase counts at the start of the day, and a refund to the card and then a card payment count at the end of the day, in that order. This is the cautious order: a payment is measured after all of its day's purchases and refunds, so the least is called "extra".
  - Against a balance or a set made that day, D7 decides by when each was made.
  - The reference models must use the same day-level order, never the scenario's hidden real minute.

**Class F: the money date of a late tick after a balance.**
- **What the README requires.** D7: "A tick of an occurrence due before the balance's moment uses the occurrence's due day as the money-moved date." So the money moved on the due day, and the tick counts in the due day's month. This is the models' reading, not the app's.
- **Where it is ambiguous:**
  - The sentence is about B. It does not say which month's result it changes when that month has ended.
  - For a bill answered (or cautiously read) "not in the balance", the money in fact moved **after** τ_K. The due day would then put a later outflow into an earlier, possibly finished, month. That lowers that month's kept saving, which is protected savings.
- **PROPOSED P-2 (needs the user's confirmation).**
  - A late tick that is **inside** the balance (answered Yes, or pay cautiously inside) counts on the occurrence's due day, as D7 says.
  - A late tick **not inside** the balance counts on the later of its due day and the day it was entered, because its money moved after the balance.
  - Either way B is as D7/D22 say. Only the month split (R against this month's L) is affected.

**Class G: D10 linking of typed duplicates.**
- **What the README requires.**
  - D10 links a typed entry automatically only when exactly one **open** occurrence fits on name, amount (within tolerance) and date; with partial evidence it asks.
  - A settled occurrence is not open, so a typed entry that repeats a tick is not linked: it counts as a new entry (spending, or one-off income).
  - Apple Pay delivered twice is one purchase (same purchase time; counted once).
  - A typed entry and an Apple Pay import of the same purchase are two entries. Flagging duplicates is "noted, not proposed" (§8.3), so both count until the user deletes one.
  - A card purchase entered by Quick add for a later day is spending dated later: it is in Due and in cash(t) from its day (§2.3), and joins C on its day.
- **PROPOSED P-3 (needs the user's confirmation).** A typed entry that fits an already **settled** occurrence on name, amount and date asks "Is this the \<Rent\> you already ticked?". Until answered: spending counts (money out, cautious), and income does not raise B (treated as the same pay, cautious).
- **PROPOSED P-7 (needs the user's confirmation).** A typed purchase with the same amount and day as an Apple Pay import asks "Same as the Apple Pay \<merchant\> purchase?". Until answered both count, which is the cautious reading.

**MR-28: the right figure under D3, and its test.**
- **Inputs.** November: pay 1,000 received; shoes 200 on the card on Nov 5, before card tracking began, still unpaid. December 1: pay 3,000. Dec 10, 14:00: the card question (D17) is answered "200 owed", a set of 200. Dec 10, 15:00: balance typed 4,000. Goal 0. The budget's rules start in November (rolloverFrom = Nov 2026, D3 from its first month).
- **Hand calculation** (minor units):

| Step | Value | How |
|---|---|---|
| Nov B effect | 100000 − 20000 = 80000 | the pre-tracking card purchase is paid from the bank on its day (§3 ruling) |
| result(Nov) | 80000 | 100000 − 20000 |
| kept(Nov) | 0 | min(SaveM 0, 80000) |
| R | 80000 | result − kept (D3: rollover, not savings) |
| Dec B before the balance | 380000 | 80000 + 300000 |
| correction(Dec 10) | +20000 | 400000 − 380000 (the shoes had not left the bank) |
| set of 200 at 14:00 | C 20000 | above the 0 the app knew: older card debt, lowers L (§3 ruling) |
| L (Dec) | **380000** | Rcv 300000 + corrections 20000 − older card debt 20000 − SaveM 0 + R 80000 |
| Check M | ✓ | B 400000 + Exp 0 = L 380000 + Due 0 + SaveM 0 + S 0 + C 20000 + U 0 |

- **So L = 3,800.00 when November is under these rules** (rolloverFrom = November, D3).
- **And L = 3,000.00 when November is a legacy month** (rolloverFrom = December or later, D20): V = v1(Nov) = 100000 − 20000 = 80000, so S = 80000 (protected savings, kept as the released app showed it) and L = 300000 + 20000 − 20000 − 0 + R 0 = 300000. Check M: B 400000 = L 300000 + S 80000 + C 20000 ✓.
- **Which applies to the MR-28 test (reviewer's correction, 2026-12-17).** Every existing customer is migrated when version 2 first opens the budget, on or after Dec 17, 2026 (M1), so for every real budget November is a legacy month and **3,000 is the figure D20 requires** ("preserve existing protected savings"). The test passes `carried = carryInto(…)`, which is exactly the released app's netted figure for November: the legacy premise. Its 3,000 is therefore **not** a rule from before D3, and its expectation must **not** be changed to 3,800.
  - The 3,800 figure belongs to the other premise (rules from November). It is already asserted by the found test "MR-28 under D3" in tests/regressionsFound.test.mts.
  - What the MR-28 test lacks is a stated premise. Its comment should say "legacy November (rolloverFrom = December), D20". No expected value changes, so no test-changes.md row is needed. The rules stage's earlier row (3,000 → 3,800, in fixlog-R2-rules.md) is withdrawn.

**Further proposals (not approved):**
- **PROPOSED P-4 (D19 extension).** At a balance, also ask about pay that is late and bills that are overdue (due before day(K), not yet ticked).
  - Until answered, late pay is not in Exp after a balance, because it may already be inside X_K and L could count it twice. Overdue bills stay Due.
  - Today, late pay stays in L until month end (§4.1). If it had in fact arrived and been included in the typed balance, L counts it twice until it is ticked.
- **P-5 (D23, irregular income): approved with changes by the user on 2026-12-21, built in round 3 Part B.** The user: "I do not want irregular-income customers presented with an unexplained 13-month cumulative shortfall. Support an optional expected next income date. When no reliable payday exists, distinguish between current available funds, the remaining monthly budget and projected future funding gaps. Use a clearly explained planning period. Never count estimated income as received or release funds needed for known obligations." The rule as built:
  - **When it applies:** no repeating pay waiting at all (none to come up to the D23 cap, none late this month). With repeating pay, D23 is unchanged.
  - **Expected next income** (optional, Plan, shared in the plan as `expectedIncomeOn`, §11): a day only, never an amount, never received. It can only lengthen the planning period.
  - **Planning period Π** = today .. P, with **P = max(expected day, today ⊕ 1 month)**, never past the D23 cap; H = P + 1 day. cash(t), DueBeforeP, Ahead and **A = the lowest cash(t) in Π** follow D23's own definitions with this P. A real shortfall inside Π is Short (never clamped); Today then says "Short by \<the run-out day\>".
  - **Remaining monthly budget**: L, unchanged.
  - **Projected gap G** = max(0, max(0, −lowest cash(t) in (P, P ⊕ 2 months]) − Short), never past the D23 cap. Plan only ("Bills to \<date\> need \<G\> more. Add income when you know it."); never taken off A.
  - **Today's amount** (§5.1): the money no bill needs is shared over the month as before (E80 unchanged); each bill of Π after the month is a deadline of the even spread (D13), so the days before it can each keep the share and the bill is funded on its day, with no cliff; Today ≤ A as always. How Today adds: "No regular payday is set, so Budget Geek plans until \<P\>: one month ahead, or your expected income date if later. Every bill in that time is covered first."
  - **E79** under P-5: A 450.00 (Jan 1 rent covered), G 2,650.00 to Mar 17, Today 28.13 a day (450.00 over the 16 days to the rent); with an expected day of Feb 15: short 1,100.00 by Feb 1, G 3,100.00. Was −18,150.00 (the 13-month strict reading).
  - **Known consequence (open, saved as `P7_after_planningPeriodSlide-r3b.json`):** each graph day plans from itself, so a later day can see a bill the reading of a drag did not; a drag within the day's amount then can be past it at that later reading and is shared out kindly, so that later day differs from "untried − x" (npm test's 330-budget sample: 1). Today and earlier days never move (D24 itself holds).
  - Storage needs the database rule for `expectedIncomeOn` (deployed by the user); until then the date cannot be saved and the app plans one month ahead.
- **PROPOSED P-6 (D21, partial confirmation).** Allow "part of it was older debt" with an amount. Today the answer is all or nothing.
- **PROPOSED P-8 (D20, mixed versions in a shared budget).** While any partner's phone still runs version 1, show that phone a notice to update.
  - That phone writes corrections as differences and reads legacy savings as cash (MR-11).
  - Step M3 anchors each balance that phone saves at its typed figure (`adjustmentTo`) the next time a version-2 phone opens the budget (§10.2). Until both phones run version 2, the two phones can show different numbers.
- **PROPOSED P-9 (D19, no skip).** The D19 question cannot be skipped: a balance is saved only with an answer for every item. Until approved, an item may be left unanswered; it follows the D19 defaults and is asked again.
- **APPROVED P-10 (D22 with a direct deposit, found by the 110,000-budget rerun, 2026-12-18; approved 2026-12-21, when the user answered "keep going" to the recommendation to fix it; built in fix-3).** An early tick of a direct deposit (pay ticked before its day, Appendix A.1.5) is inside a balance typed after it, and is deleted on or after the pay's day.
  - What the rules say today: deleting the tick makes the pay expected again (D22 point 3), and a direct deposit counts as received on its own day (§2.3). So B rises by the pay just after its day, which D22 point 2 allows for money counted after the balance. The app and model 1 do this; the property check of D22 (P10) expects B to stay at the typed balance.
  - Smallest example (JPY, seed 20261216 #15742, found `P10_modelB_d22-ddReexpectedAfterEarlyTickDeleted.json`): Wages 436,061 every two weeks from Oct 2, 2027, direct deposit. Sep 30 23:35: the Oct 2 pay ticked as received early. 23:37: balance typed 766,901 (it holds the pay). Oct 2 00:15: the early tick is deleted. Today: B = 766,901 + 436,061 = 1,202,962 from Oct 2. Cautious reading: B = 766,901 until the pay is ticked again or a later balance includes it.
  - APPROVED: the cautious reading. A direct deposit whose early tick was deleted is "in question" (as D19 point 4 reads unanswered pay at a balance: neither received nor still to come, its saving share held) until it is ticked, skipped or a later balance is given. Reason: decision 1, "never assume that a scheduled paycheck has arrived"; the tick was the only evidence and the user withdrew it. 13 of the 22,568 budgets the rerun's D22 check evaluated (seed 20261216, 110,000 budgets).
  - As built (fix-3): it applies from the pay's own day, when the newest balance given before the delete held the tick (`aheadIn`, §11), that balance is of an earlier day than the pay's, and no balance was given since the delete. Before the pay's day the deposit is still to come (§2.3), as before. A balance saved before this version has no `aheadIn`, so the old reading (B rises on the day) stays for it. Plan shows the deposit open, so it can be ticked or skipped; no text was added. Model changes f3-1 and f3-2 (model-changes.md); tests regressionsFix3 "P-10 (fix-3)".
- **PROPOSED P-11 (D19 with D22, found by the six-checks suite, 2026-12-18; needs the user's confirmation).** A pay occurrence due on a balance's own day, ticked before that balance (so it was not asked about, D19 point 1), whose tick is deleted after the balance.
  - What the rules say: D22 point 3, "deleting or lowering a tick makes the bill (or pay) due (or expected) again" (in Exp); D19 point 4, an item due on day(K) that nothing before K settles and that has no answer is "in question" (neither received nor expected). Once the tick is gone, both describe it.
  - What the app does: in question (not in Rcv, not in Exp, its saving share held), the cautious reading of decision 1 ("never assume that a scheduled paycheck has arrived"); B stays the typed balance either way. Model 1 agrees with the app. Example: seed 762764649 #20 (USD): Side job 327.84 ticked by the partner on Jul 5, balance that evening, the tick deleted on Jul 18: Exp does not move.
  - PROPOSED: keep the app's reading (in question until ticked, skipped or answered at a later balance). Not a code change.
- **PROPOSED P-12 (D20 with D19, a part-paid bill on a version-1 balance's day; found by the final validation's oracle comparison, 2026-12-18; needs the user's confirmation).** In a legacy month, a bill paid by hand is due on the day of a balance saved before the migration (version 1), and is ticked **below** its scheduled amount before that balance.
  - What the rules say: §10.3 "for B as well, a bill of a legacy month left unpaid is treated as paid on its day"; §10.2 M3 (b) records "false" for an item due on day(K) that the released app counted when ticked; Appendix A.4.4 "a partly paid bill is not settled". These take the unpaid rest out of B after the balance. D19 point 1 says items "ticked ... by an entry created before K" are not asked: read literally, the part tick settles the occurrence and nothing more leaves B.
  - The two reference models take the two readings (model-changes.md R-6); the app follows the first. Smallest example (BHD, seed 762764649 #749, saved as `tests/money/found/oracles/ORA_R6_legacyPartTickV1Day-762764649-749.json`): Streaming 89.643 due Dec 31, 2028, ticked 37.291 at 16:11; version-1 balance 146.867 at 20:11; migration Jan 1, 2029. First reading: B = S = 146.867 − 52.352 = 94.515. Second: B = S = 146.867. L and A are equal either way. 6 of the 20,000 budgets compared; the difference is always the unpaid rest (up to 185.290 KWD).
  - PROPOSED: the first reading (the rest is still owed and leaves B after the balance): it is the cautious one, matches A.4.4 and the released app's month total (which counted the whole bill), and is what the app does. If approved, model2.ts changes this one reading (logged in model-changes.md); no app change.
- **PROPOSED P-13 (D19, an item answered Yes and then skipped; found by triage-2 #4495 and the final validation's Run B #10750; needs the user's confirmation).** An item due on day(K) is answered "Yes, already in this balance", then skipped ("didn't come" / "not this time"), and sometimes ticked after that.
  - What the rules say: D19 point 2, Yes = inside X_K (B gets or loses nothing more); point 5, a later tick of an item answered Yes "is the same money ... B does not change". Nothing says what a skip after a Yes means: it contradicts the answer.
  - What the app does: the skip undoes the Yes. A later tick is then new money (a bill lowers B; pay raises it). Example (KWD, seed 762764649 #10750, found `P11_B_d19-billYesSkipThenTick.json`): Setup 1,946.214 with Water 13.059 due that day answered Yes; skipped 59 minutes later; ticked 13.059 at 23:14. App: B = 1,933.155. Both models: B = 1,946.214 (point 5). For a bill the app's figure is the lower (cautious) one. With pay (#4495, Yes then skip, no tick) the app's "most" answer is lower than the models'.
  - PROPOSED: the newest action wins: a skip after a Yes withdraws the answer, and a later tick follows D19 point 5's readings for an unanswered item until the user answers "Was it already in the balance you gave at \<time\>?" (bill: cautiously not inside, B − a, which is what the app does today; pay: cautiously inside, B unchanged). Until the user decides, the app keeps its reading and the two tests stay todos.
- **PROPOSED P-14 (D21 with D22 and D7, a payment that becomes "extra" later; found by the final validation's Run B #82243; needs the user's confirmation).** D21 asks about a card payment above the debt the app holds when the payment is made. A later change can make an earlier payment extra (or no longer extra): deleting a purchase dated before it (D22), or a refund or purchase dated before it but entered after it (D7).
  - What the rules say: D21 point 2, an extra with no answer is a card credit (never discarded, never bank cash). They do not say whether the question is asked when a later change creates the extra, or what happens to an answer given when the payment was extra and no longer is.
  - What the app does: it asks only when the payment is entered; an extra created later stays a card credit (the D21 default, the cautious side for L). Example (KWD, #82243 with no answer): purchases 398.192, payment 389.617 (not extra, no question); one purchase of 96.879 deleted the next day: C = 301.313 − 389.617 = −88.304, a card credit, in the app and both models.
  - PROPOSED: no new question; an extra created after the payment stays a credit unless the user confirms older debt from the card screen (D21 point 3). Not a code change.


**Round 3, Part D3 (2026-12-21; the user's decisions after D1 and D2; fixlog-round3D3.md).**
- **The rest of a bill after a Yes** is the same money: a bill answered "Yes, already in this balance" stays settled; later part ticks and the rest only record it, and B does not change (D19 point 5, P-13). Models r3-21, r3-22.
- **Q-B for pay ticked early** is decided by when it was marked: a pay ticked with the circle before its day, after a balance of its month given on the day it was marked or the day before, is asked D7's question about the newest such balance ("Was it already in the balance you gave at <time>?"; an older balance cannot hold pay that came early, so it is not asked); until answered it is inside (B does not rise); No: it came after. Models r3-23, r3-24.
- **The update-day question ("Ask once"):** after the update, money in marked (made, or confirmed "Received") after the newest balance the released app saved, for a day on or before it, not answered yet, at most 3, newest first: "Was your <amount> <name> already in the <balance> balance you typed on <date>?". One line under Today's number offers it; nothing is asked on launch. Unanswered or Yes: inside (the legacy-balance decision's reading); No: on top (the released app's figure). Saved as `inBalance` with `inBalanceBy: "update"` (§11), changeable on Update balance.
- **§10.2 M3 (b) under the legacy-balance decision:** from the update on, a version-1 "not in" for pay that is not a direct deposit is read as no answer (MR-87; r3-25).
- **§10.2 M3 (b) for entries made ahead (MR-88, the user's decision of 2026-12-21):** spending entered ahead for a version-1 balance's own day is not inside that balance; it lowers B at the end of that day (D19 point 2). Money in entered ahead stays inside (the legacy-balance decision: unanswered money in is inside).
- **A person's answer over a recorded reading (r3-26, r3-27):** where an item's only answer at a version-1 balance is the reading M3 (b) recorded, the person's own D7 answer on a tick of it decides (the legacy-balance decision; P-13).
- **P-1 for bank entries (r3-28, r3-29):** the reference models place a plain bank entry where the app learns it, never at a hidden minute: made on its own day, at the moment it was made (an Apple Pay purchase at its purchase time), so made after a balance that day it is after it; typed on a later day for an earlier one, by its day only, and on the balance's own day D7 decides by when it was made.
- **Q-B for pay ticked early, the one-day bound, confirmed by the user (2026-12-21):** only a balance given on the day the pay is marked early or the day before is asked about; an older balance is not, and the pay counts after it (regressionsRound3D3b).

### 8.6 Implementation status of D19–D24 (final freeze `008f20c6…ffaa501780`, report stage 2026-12-21)

Each decision is built. "Proof" names the tests that check it on the frozen code. The counts are failures out of checks made ([release-readiness.md](release-readiness.md), first section; [runs-r2.md](runs-r2.md)). "Open" lists the points the user has not ruled on. They are not built beyond the app's current (cautious) reading.

| Decision | Built (stage, fix log) | Proof on the final code | Open |
|---|---|---|---|
| **D19** pay and bills due on the balance's day | fix-balance (one Yes/No row per item on Setup, Update balance and Catch up; `sameDayIn` stored on the balance; the defaults of point 4; a later tick per point 5), with fixes from triage-1/2/3, customer-fix-2, big-runs BR-1, finish-fixes BR-6 and six-checks SC-2 | regressionsDecisions "D19 (E70 cases Y, N, U1, U2)", "D19 (E71)", "D19 at Setup" (all pass); six-checks C-4: 4 / 483,530 (stored, persist, reload, restart, flip, changeLater); P11 B: Run A 8 / 53,726, Run B 6 / 48,730 | P-3 with D11 (#50469; P11 B ×11), G-payTickAhead (#75024; ×2), P-13 (#10750), P-4, P-9, P-11, G-aheadTick, G-heldLater, G-D19NoThenD7; A.7.1–A.7.4 |
| **D20** historical months, versioned migration | fix-migrate (`rulesVersion`, steps M1–M4, legacy months netted, LB = 0), with BR-2 (MR-74) and SC-6 (MR-83, an interrupted M3) | regressionsDecisions "D20 (E72)", "D20 point 8", "D20 / §10.2, §11", "D20 point 5 / D3"; six-checks C-2: 0 / 263,438; P9 rerun, rerunNumbers, idempotent and interrupted: 0 / 100,610 (A), 0 / 91,692 (B) | The §10 migration needs the user's confirmation before release (§10.5 changes, Q5); P-8; P-12 (R-6); G-legacyUnpaid; M3 (b) for entries; A.7.5 |
| **D21** card refunds, payments above the debt, credits | fix-card (credit by default; the `cardExcess` question; refunds off the debt first), with BR-5 (harness) and SC-5 (MR-82) | regressionsDecisions "D21 (E73)" ×2, "D21 point 3", "D21 point 6 (MR-33)"; P3 `cardPayToday` 0 / 90,810 (A), 0 / 82,272 (B); customers C3:C 0 / 803,957 | P-6, P-14, D-older, A.4.10 (P3 `cardPayL` 34,147 / 318,559 in A) |
| **D22** earlier entries vs a reconciled balance | fix-balance (corrections worked out when read; anchors), with BR-4 (MR-76), SC-3 (MR-80), SC-4 (MR-81), SC-5 (MR-82) and BR-3 (MR-75); after the freeze, fix-3 built P-10 (approved 2026-12-21) and the D18 set's anchor (MR-34, `savingsJarBefore`): not yet in a frozen run | regressionsDecisions "D22 (E74)", "D22 with D7 (E74)", "D22 point 5 with D20"; six-checks C-1 0 / 329,875 and C-5 0 / 593,879; P10 B: 14 / 24,964 (A), 12 / 22,500 (B) | class D / P-1 (×1), A.7.6, A.7.7 (P-10, ×25 in the frozen runs, built in fix-3) |
| **D23** future bill protection | fix-horizon (H = E + 1 with E = max(P ⊕ 1 month, d*), the 13-month cap, every day's minimum) | regressionsDecisions "D23 (E75)" to "D23 (E79)" (weekly, biweekly, twice-monthly, monthly, irregular); P4 `B` 0 / 4,419,614 (A), 1 / 4,009,245 (B, a pre-migration moment); time-zone test | P-5 decided 2026-12-21 and built in round 3 Part B (planning period, projected gap; regressionsRound3B 9/9; open: P7_after_planningPeriodSlide-r3b) (Q2); A.7.8 (the cap); A.7.9; quarterly and yearly pay untested |
| **D24** the graph never moves earlier days | fix-horizon (a tried spend changes day d and later only) | regressionsDecisions "D24 (E80)", "D24 with a payday and short days in range"; P7 `before` 0 / 1,065,812 (A), 0 / 964,713 (B); `dragToday` 0 / 2,990,367 and 0 / 2,734,270; customers graphDragD24 0 / 84,470 + 0 / 3,537 | G7 (what the dragged day shows when the overspend is covered by the held saving); A.7.10 |

---

### 8.7 Round 4: the user's decisions of 2026-12-24

The user's text and the readings chosen are in decisions-needed.md ("Round 4"); model changes r4-1 to r4-10; tests regressionsRound4 (R4-1 to R4-6) and regressionsRound4Audit (R4-A1 to R4-A3), four time zones, the app and both calculators.

1. **Pay typed three or more times:** compared with the pay as it counts now; "Same" with no amount chosen counts the smaller; the answer can be changed on the entry ("Possible duplicate: Same one · Change").
2. **Overdue income** (due before today, not received): in neither L nor A nor SaveM (§3 Exp, §4.1); future pay still funds later bills (§4.2 unchanged); Plan shows "Pay not received yet: $X". Not overdue: pay in question. Pay answered "No, not in this balance" at a balance is overdue once its day has passed unticked (the user's answer of 2026-12-24).
3. **This month's saving is never let go by overspending:** SaveBehind is held in A (§3, check H, §4.2). Funded = SaveNow, the only part in the Savings total. Jar moves stay separate from the goal.
4. **A balance lower (or higher) than the entries say** is a balance adjustment (D22, unchanged): named "Balance adjustment", in no spending total, worked out once when read.
5. **Review savings:** a note (Savings, under Today's figure) when max(S, 0) + SaveHeld > max(B, 0); it opens D18's "Set savings to an amount". Nothing is lowered on its own.
6. **Gap rulings:** same-day share order (§3, #6328); a tick and a skip of one occurrence: the newest action wins (#4378, R-4). Not built: ordering a tick and a skip made on two phones before they sync, which needs a stored skip time (a database-rules change).
7. **Q4, amount-varies bills** (the user's ruling of 2026-12-24): once the real amount is known (paid, or a payment entered ahead) it replaces the scheduled amount in Due and in the saving cap (§3).
8. **A consequence to know (the audit of 2026-12-24):** when a pay becomes overdue at midnight, it leaves the month's pay, so the month's saving is shared over the pay received and still to come: the pay already received carries a larger share. A then falls, although the overdue pay was never money in hand: in E8 (check-by-hand.md, case 11) A goes from 240 on the pay's day to 190 the next morning, because the Dec 1 pay's share rises from 100 to 150. Ticking the pay puts it back.
9. **Every screen reads the same figures (the audits of 2026-12-24):** the widget, Quick add's "left today" and Savings goal read the month as of now, as Today does (widgetFigures.ts). Each later day of the widget is Today read on that day with nothing more entered or ticked (monthFigures at that day), so a pay still unticked after its day is overdue from the next day on, whichever day of the month it falls on. Today's widget entry is written at once; the later days are then read one slice per idle moment and the timeline written when they are done (no shortcut: each is Today's own full reading). If the app is suspended before that, the widget keeps today's entry and from tomorrow's midnight asks to open the app. The graph's coming days follow their own written rule (§5.5): pay to come is taken to arrive on its day, so only pay due today or before can be overdue there.

### 8.8 The user's decisions of 2026-12-27

1. **A move into savings can't be deleted when the jar would fall below zero:** the delete is refused ("Can't delete this") when the jar it would leave, S + SaveNow read without the move, is below zero: what was taken out since is more than the rest of the jar and this month's saving hold. A "Set savings to an amount" after the move keeps its typed total (D18 with D22, MR-34), so deleting a move before a set is allowed. The Savings screen used to compare the total with the move, which also refused that allowed case; the screen and the delete itself now use one check (`savings.jarAfterRemoving`, `canDeleteMove`), and both reference calculators and the test adapter follow (test J-1).
2. **One P for every screen with no regular pay:** Spent and Update balance / Catch up said "until" the 1st of next month while Today, How Today, the widget, Quick add, reminders and the calendar said P-5's day. All now say P-5's day (§4.2; test J-2). Display only: A and every amount are unchanged.
3. **The payday party hat shows only once the pay is received:** a regular pay dated today that is not still expected and not in question (D19); a direct deposit counts on its day (`dayExtra.isPaydayToday`; test J-3). Display only.

Also answered: "Can I afford it?" and Left to spend as shown are the same number when not below zero (§6, test J-4); the graph never assumes one-off income entered ahead (§5.5, tests G-1 and J-5).

## 9. Validation framework and status

- The framework, the test results and the final report: [validation-report.md](validation-report.md).
- The final 110,000 + 100,000-budget runs, every category and the smallest example of each root cause: [runs-r2.md](runs-r2.md), [runs-r2-categories.md](runs-r2-categories.md), [runs-r2-examples.md](runs-r2-examples.md).
- What is verified, what is limited, what is undecided and what is untested: [release-readiness.md](release-readiness.md).
- Every bug, finding and found file with its proving test: [reconciliation.md](reconciliation.md).

---

## 10. Data model and migration (rules version 2, D20)

### 10.1 Principles

- **Nothing an existing entry says is overwritten.** The migration only adds fields that are absent: plan fields, balance anchors, and the readings the released app used. No amount, date, answer or category of an existing entry changes.
- **Ordered steps, idempotent.** Each step reads only stored data. Each writes only when its target is absent, so it is safe to run again, after an interruption, or on two phones at once.
- **Version.** `rulesVersion` absent = 1 (the released app, branch `main`, commit 53c6481). 2 = this page as first built. **3** (Part D2, 2026-12-21) = this page with the legacy-balance decision in M3 (a) and step M5; a budget migrated at version 2 gets M5 once. It is set last (M4), so a budget is at the current version only when every step is done.
- **The past keeps the released app's meaning.** Legacy months (§10.3) and balances given before the migration (§10.2 M3) are read exactly as the released app read them. Everything from rolloverFrom on follows this page.

### 10.2 The steps, version 1 → version 2

They run in this order each time a version-2 app opens a budget whose `rulesVersion` is below 2. M3 also runs whenever a balance entry without an anchor appears, for example one saved by a partner's version-1 phone.

| Step | Runs when | Reads | Writes |
|---|---|---|---|
| **M1** rolloverFrom | `rolloverFrom` absent or null | plan | `rolloverFrom` = server time now. One atomic "only if absent" write; the first phone wins |
| **M2** legacy check figure | `legacy` absent | entries of the legacy months; `carry`; `rolloverFrom` | `legacy` = { net: V, moved: Moved_legacy, carryStart, through, at } (§10.3, §11). A check only: no number reads it |
| **M3** balance anchors | a balance entry, or a step in its `balanceSteps`, has no anchor | every entry, in moment order (oldest balance first, because anchors chain) | **A balance saved at or after `rolloverFrom`** (by a version-1 phone after the migration, P-8): `balanceAnchor` = its typed figure `adjustmentTo`, and nothing else; the D7 and D19 defaults and questions apply to it as to any version-2 balance (an entered balance is authoritative, D19). **A balance saved before `rolloverFrom`**, for each such balance K, in moment order: **(a)** on every entry created after K and before this run, with money moment ≤ τ_K and no `inBalance`, that is **money out** (or has no bank effect), or **money in whose own date (P-2: `actualDay`, or a typed entry's date; a tick has none) is a later day than K's**: `inBalance: false`, `inBalanceBy: "v1"`. The released app counted every such entry on top of the balance; under the user's legacy-balance decision of 2026-12-21 ("Preserve the original reconciled bank balance and all verified historical financial facts. Apply the updated financial rules to derived calculations ... Do not preserve incorrect legacy calculations simply for backward compatibility") that reading is kept only where it is the updated rules' reading too. Other money in stays unanswered, so D7's cautious reading holds it inside K (legacy-balance-cases.md #1620, #1685; Part D2). **(b)** for every item due on day(K) with no answer in `sameDayIn`: `true` for a direct deposit or an autopay, which the released app counted as done from midnight; `false` for anything else, which the released app counted when ticked; and `sameDayBy[occurrenceId] = "v1"` for each key written. *(Round 3 D3, 2026-12-21, the legacy-balance decision: from the update on, a recorded `false` for pay that is not a direct deposit is read as no answer, D19 point 4/5: in question, a later tick inside; bills and automatic items keep the reading. MR-87; model-changes r3-25.)* **(c)** `balanceAnchor` = B⁻(K) + K's stored difference, with B⁻ read using (a) and (b). For each earlier step in `balanceSteps`, the same, written as the step's third part |
| **M5** the v1 marks under the legacy-balance decision (rules version 3, Part D2, 2026-12-21) | a budget below version 3 with an entry M3 (a) marked `inBalanceBy: "v1"` that the decision reads as inside (money in, a tick or dated on or before its balance's day) | those entries | `inBalance` and `inBalanceBy` taken off (only where they still read `false` / `"v1"`): the entry is unanswered, D7's cautious reading holds it inside. A user's own answer carries no `"v1"` mark and is never touched; money out keeps its mark. Read in memory before its write lands (MR-84, `withBalancesAnchored`) |
| **M4** version | M1–M3 and M5 complete | plan | `rulesVersion` = 3 (2 before Part D2) |

After M3, correction(K) as D22 works it out equals the stored difference of every balance saved before `rolloverFrom`, and B, L and every month's value are what the released app's entries gave. The readings recorded in (a) and (b) are the released app's, kept to preserve history (D20); they are not D19 defaults, and the ones dated in the current month are asked about (§10.5).

**In the framework**, a version-1 balance's stored difference is X − B⁻ with the readings (a) and (b), so its anchor after M3 is its typed X. *(Note added by the report stage, 2026-12-21, from the oracle review; no rule changes: this holds unless an entry inside the balance was deleted or edited after the balance was saved and before the migration. Then the anchor is X − that entry's bank effect inside K, which is what (c) writes (model-changes.md t1-5, #1566: 2,135.56).)*

### 10.3 Legacy months: the released app's rule, exactly

The legacy months run from the carry start (`carry`, the released app's carry-over start; none when it is "off") to the month before rolloverFrom's month.

```
v1(m) = 0                                     when m has no entry and no tick of its own
                                              (only scheduled occurrences, automatic ones included)
v1(m) = money in(m) − money out(m) − net moves(m)    otherwise

money in(m)  = ticked pay + direct deposits dated in m + one-off income dated in m
             + refunds (to the bank or to the card) + money-in corrections of m
money out(m) = cash, debit and card spending dated in m
             + every bill occurrence of m: paid, autopaid or left unpaid
             + money-out corrections of m
net moves(m) = moves into savings − take-outs dated in m (only pre-release builds had them)

V          = Σ v1(m) over the legacy months         (netted, as the released app showed it)
S_legacy   = max(V, 0) + Moved_legacy               (protected savings)
R_legacy   = min(V, 0)                              (Behind)
```

- **Not in v1(m):** pay that was neither ticked nor a direct deposit (it never came), card payments, and card sets.
- **Corrections of m** are as D22 works them out. At the migration they equal the stored differences (M3), so V then equals `legacy.net`.
- **For B as well**, a bill of a legacy month left unpaid is treated as paid on its day, as the released app treated it. It never comes back as Due; D8 starts at rolloverFrom. A legacy month with no entry and no tick of its own (v1 = 0) moves nothing in B: its scheduled items, automatic ones included, count nowhere (E72, November).
- **Rules that do not apply to legacy months:** the first-day-of-use ruling, D3's split, D8, D14 and the D19 defaults. Each was a change of meaning, and these months keep the released app's.
- **The carry start keeps its meaning** (D18): months before it count for nothing.
- **A later edit of a legacy-month entry** changes V the way the released app would have changed it. That is a change the user makes, not a silent one. When the entry and the next balance after it are both in legacy months, V does not change at all (D22 moves the correction by the opposite amount, E72).
- **LB = 0** (D20 point 4): S_legacy is never cash.

### 10.4 New budgets

- A new budget gets `rolloverFrom` = the moment it is created (M1 on its first open), and its carry start is its first month.
- It has no legacy months: `legacy` = { net 0, moved 0 }.
- Every balance it saves carries `balanceAnchor` = `adjustmentTo`.
- Its `rulesVersion` is 2.

### 10.5 What changes at the update, and what does not

**Unchanged:**
- every legacy month's value, and S and R from them;
- every correction (M3);
- B, at every moment up to the migration;
- every stored entry;
- Year and export for the legacy months.

**Changes, each required by one of the user's decisions and each shown, never silent:**
1. **LB = 0** (decision 2). Legacy savings no longer count as cash until payday. On the day of the update, A and today's amount can fall by up to S_legacy. How Today shows the savings line.
2. **A card payment above what was owed, never answered** (decision 3). It is a card credit: C falls below 0, L can rise by the extra, and A does not, because a credit is never cash. The D21 question is asked once for each such payment.
3. **Readings recorded by M3** keep their numbers. For the ones dated in the current month the app asks the D7 or D19 question once. An answer then changes the figures, by the user's choice.
4. **Rules approved for the present** apply from rolloverFrom on and never to legacy months: D1, D3, D13, D19 and D23. They can change today's A, P, H and today's amount.

### 10.6 Idempotency (tested)

- Running M1–M4 twice in a row: the second run writes nothing, and every number of §3 is equal at every moment.
- Two phones at once: M1, M2 and M4 are atomic "only if absent" plan writes. M3 writes each entry's anchor field only if it is absent (one database transaction per entry). The second phone writes nothing.
- Interrupted after M2: the next run does M3 and M4 only.
- Right after M2, V worked out from the entries equals `legacy.net` exactly.
- On a budget already at version 2, nothing is written.
- Worked: [examples.md](examples.md) E72.

### 10.7 Before the migration has landed (MR-84, 2026-12-21)

- Every figure (screens, widget, reminders) reads the budget's entries with what M3 and M3i add applied in memory, from the first render. The numbers shown are the migrated ones whether the migration's writes have been made, refused by the database's rules, cut off (offline, the app closed) or not read back yet (the session that made them).
- With `rolloverFrom` stamped, the fields are worked out exactly as the migration writes them, with that moment's rule (checked field by field on every legacy budget of the regression set). Until the server has stamped it, every balance counts as saved before the update (all the released app saved is older than now), and each is anchored with the rule the figures use until then: the legacy rule of §10.3, the released app's readings, as M3 (c) intends.
- Nothing is stored by this reading. The migration still writes from the stored entries. An entry saved again by an edit may carry the same fields, worth the same.
- The one-time change of §10.5 therefore happens at the first render of version 2, not when the writes land. There is no other number in between.

---

## 11. Storage contract (rules version 2)

**Units.** Amounts stored in the database are in major units, rounded to the budget currency's minor unit, like every stored amount today. The framework and the models use integer minor units.

**Round 3 Part C fields (2026-12-21).** On an entry: `dupOf` (the record it may duplicate), `dupKind` ("tick" | "applePay"), `dupAnswer` ("same" | "different"), `dupAnsweredAt`, `dupChangedAt`, `dupSamePerson`, `notDupOf`; `rv` (the rules version of the app that wrote it, 3); `confirmedAt` (when income entered ahead was confirmed, Q-B); `cardExcess: "split"` with `cardOlderPart` (encrypted like `amount`). All are plain extra fields the deployed rules already accept.

**Round 3 Part D1 field (2026-12-21).** On a balance: `lateAsked`, the late pay asked about with it (§8.5 P-4), ";"-joined occurrence ids, at most 12 (under the rules' 500-character limit for plain text). It records what the screen listed; the reading does not depend on it (every balance of a later day of the month governs late pay still unsettled, P-4). A late item's answer is kept in `sameDayIn` under its occurrence id, as today's items are.

**Round 3 fields (2026-12-21).** `actualDay` ("YYYY-MM-DD", optional) on a tick: the day its money really moved (§8.5 P-2); absent, the reading of §8.5 P-2 (2)-(3). `sameDayChanged` on a balance: by occurrence id, when a stored Yes was explicitly reversed (§8.5 P-13); `sameDayIn` then holds `false`. Database rules: `sameDayChanged` has its own rule (a number not in the future); `actualDay` passes the existing rule for plain fields.

**Compatibility.** Every field is optional. An older app ignores a field it does not know, and a missing field means the default below. No field changes type.

**Budget plan** (`users/<budget>/budgetPlan`):

| Field | Type | When absent | Written by | Meaning |
|---|---|---|---|---|
| `rulesVersion` | integer | 1 | M4 | The rules version (3 since Part D2). Never lowered |
| `rolloverFrom` (existing) | number (ms, server time) or null | null: not migrated yet | M1 | D3 applies from this moment's month; earlier months are legacy |
| `expectedIncomeOn` | number (ms, a local day's start) | not set: plan one month ahead | Plan (P-5, round 3) | The day the next income is expected, for a budget with no repeating pay. A date only, never an amount; only lengthens the planning period (§8.5 P-5). Needs the database rule of round 3 Part B |
| `legacy` | { `net`: number, `moved`: number, `carryStart`: number or null, `through`: number, `at`: number } | not yet computed (M2 runs) | M2 | V and Moved_legacy when the migration ran. `carryStart` and `through` are month indexes (year × 12 + month, 0–11). `at` is server time. A check figure: no number reads it |

**Balance entry** (an entry with `isAdjustment: true`):

| Field | Type | When absent | Written by | Meaning |
|---|---|---|---|---|
| `adjustmentTo` (existing) | number | (older entries) | the balance screens | The typed balance X |
| `balanceAnchor` | number | not migrated: the stored difference (`amount`, `type`) is used until M3 runs | the balance screens on save (= `adjustmentTo`); M3 for older entries (saved before `rolloverFrom`: B⁻ + stored difference; saved at or after it by a version-1 phone: `adjustmentTo`) | X_K of D22: B equals it at τ_K |
| `balanceSteps` (existing) | string `"at:change[:anchor];…"` | no earlier steps | the balance screens; M3 adds the third part | The optional third part is each earlier step's anchor. Older apps read only the first two parts |
| `sameDayIn` | { [occurrenceId]: boolean } | a missing key is unanswered (D19 default) | the balance screens; M3 (before `rolloverFrom` only) | D19 answers: true = already in this balance. One map per balance entry, covering its steps too: the key carries the item's day, and when a later step the same day answers the same item again, the newer answer replaces it (D19 point 3). An earlier step needs no answers of its own: its anchor already fixes B at its moment, and the month's corrections add up to the same total |
| `sameDayBy` | { [occurrenceId]: `"v1"` } | a missing key: the user answered (or nothing was recorded) | M3; the app removes a key when the user answers that item | The `sameDayIn` keys recorded by the migration as the released app's reading |
| `amount`, `type` (existing) | number, "income" or "expense" | – | the balance screens | Still written as the difference at save time, for older apps. Version 2 never reads them when `balanceAnchor` is present |
| `cardPastAt` | number | no card pin: a card entry of an earlier month edited or deleted after this balance moves B by the card change (the reading before 2026-12-18) | the balance screens on save (finish-fixes BR-4) | What was owed on cards at the start of the balance's month, as the entries stood when it was given. A card entry of an earlier month edited or deleted later has no bank effect: the month's result and C move, B does not (D22 points 1–3). Read with `carriedAt` and `heldPastAt`; older apps ignore it |
| `aheadIn` | string[] (occurrence ids) | none: no direct deposit is held by an early tick | the balance screens on save (fix-3) | §8.5 P-10: the direct deposits this balance holds because they were ticked as received before their day (tick made, and dated, by the balance's day; the pay's day after it). When the newest balance lists one that no entry ticks any more, that deposit is in question from its day. Older apps ignore it |

`occurrenceId` is `tick-<templateId>-<YYYY-MM-DD>` for a repeating occurrence (the same id as a tick's key, `tickIdOf`), and `entry-<entryId>` for an entry entered ahead.

**Any entry:**

| Field | Type | When absent | Written by | Meaning |
|---|---|---|---|---|
| `inBalance` (existing) | boolean | unanswered: D7's cautious reading | the D7 question; the D19 question on a later tick; M3 (before `rolloverFrom` only) | true = inside the balance it predates (the first balance after its money moment, and so every later one); false = not inside that balance |
| `savingsJarBefore`, `savingsJarFrom` | number, number (ms) | a set saved without them counts as saved (its fixed difference) | "Set savings to an amount" (useSavingsJar.setTo, fix-3) | On a `savingsSet` entry: the net of the jar's moves before it when it was saved (moves in less take-outs, from `savingsJarFrom` on). When read, the set's difference is moved by what has changed among them since, so the total right after it stays the amount typed (D18 with D22; MR-34). The entry read carries the new net, so reading or saving it again changes nothing. Older apps read `amount` |
| `inBalanceBy` | `"v1"` | the user answered (or nothing was recorded) | M3; the app removes it when the user answers; M5 removes it (with `inBalance`) from money in the legacy-balance decision reads as inside | `inBalance` was recorded by the migration |
| `tickChosenAt` | number (ms) | unanswered: the cautious amount (a bill the larger, pay the smaller) | the D11 question "Two amounts were entered for \<Rent\>. Which is right?" (triage-3) | On the chosen person's newest tick or linked payment of the occurrence: their amount counts. A tick of the occurrence made after it opens the question again. Nothing is deleted |

**Card payment** (`type: "card"`, `cardAction: "paid"`):

| Field | Type | When absent | Written by | Meaning |
|---|---|---|---|---|
| `cardExcess` (existing) | `"credit"` or `"older"` | **credit** (D21; under D15 it meant older) | the D21 question | `"older"` = the user confirmed previously untracked debt |

A card set (`cardAction: "set"`, `cardCredit`) is unchanged. D23 (the horizon) and D24 (the graph) store nothing.

**Framework shapes** (`tests/money/types.ts`), so test authors and app authors use the same meanings:
- **D19 answers given with a balance:** the `updateBalance` event body gains `sameDay?: Array<{ templateId: string; occurrence: Day; inBalance: boolean } | { eventIndex: number; inBalance: boolean }>`, one element per item due that day. An item due that day missing from the list is unanswered (a version-1 balance, or a partner's).
- **A later D19 answer:** the existing `wasInBalance` event, with `eventIndex` = the tick's event.
- **D21:** `cardExcessIs` is unchanged. With no answer, the extra is a credit.
- **D20:** `Scenario.migratedAt?: Moment` is when version 2 first opened the budget (`rolloverFrom`). Events entered before it were made by the released app: balances are difference-only with the readings of M3 (a) and (b), and there are no D7, D19 or D21 answers. A balance entered after it is anchored at its typed figure, whichever phone made it. Absent means the budget was made by version 2. The existing `rolloverFrom?: "YYYY-MM"` stays accepted and means migratedAt = the first minute of that month.
- **LB:** `Numbers.LB` stays and is always 0.
- **Idempotency:** a property runs the migration a second time at a later check moment and requires every number to be unchanged. No new event type is needed.

---

## Appendix A. Readings awaiting the user's review

The user approved D1–D24. Everything below was decided by reviewers or stage authors to fill a gap, always choosing the reading that never overstates spendable money. Each is one line. **Status:** "kept" = still in force; "replaced by Dxx" = superseded by the user's decision; "PROPOSED" = see §8.5.

**A.1 Rulings in §3 (framework runs, 2026-12-16)**
1. Card purchases before card tracking (Dec 1 2026) are paid from the bank on their day: they lower B and are not in C. Kept.
2. Pay and bills dated before the first day of use are history: not received, not expected, not paid, fund no saving. Kept (not for legacy months, D20).
3. A card set above what the app knew is older card debt (lowers L, not spending); a set below it is new money. Kept (it is a D21 confirmation of untracked debt).
4. An entry dated before a card set but entered after it: a purchase is cautiously outside the set, a payment or refund cautiously inside. Kept.
5. An occurrence received early (ticked before its date) no longer sets P. Kept.
6. Saving shares are rounded cumulatively, so they add up to SaveM exactly. Kept.
7. Several payments toward one bill occurrence add up; a second "paid" tick by a partner counts once; different full amounts ask. Kept.
8. D7 for ticks: a tick entered after a balance for an occurrence due before it: pay cautiously already inside, a bill not yet. Kept; on the balance's own day replaced by D19.
9. Ticks of one occurrence by the same person add up; by partners count once; differing amounts count the larger bill or the smaller pay until answered. Kept.
10. A negative S at month end moves into R. Kept.
11. Legacy months split month by month (positive v to S, negative to R). **Replaced by D20** (netted).
12. One-off income entered ahead and never confirmed is dropped at month end; a later confirmation counts it on its arrival day. Kept.
13. Each income's saving share is never more than that income; shares are ordered by money date, pay first on a day. Kept.
14. Savings total = max(S, 0) + SaveHeld. Kept.
15. D18: money released by setting savings lower first makes up earlier overspending. Kept.
16. Editing a template changes only occurrences not yet settled, from the chosen month on. Kept.
17. A take-out larger than the savings total is refused. Kept.
18. Entries the user makes dated before the opening balance follow D7. Kept.
19. "First day of use" is taken from entries only (a template alone does not count), and a balance being given counts as a use (validation-report §7.1). Kept.

**A.2 "AMBIGUITY (cautious)" readings in [fixlog-FW.md](fixlog-FW.md)**
1. A D15/D21 answer belongs to the card payment entered just before it, only if that payment is above what was owed and unanswered. The first answer counts, and an answer is never carried back to an older payment. Kept.
2. Same-day saving shares: ties follow the money date to the minute (received before expected, then the order the money moved, then entry, then key). Kept.
3. A skip never makes a month "counted" for D14. Kept.
4. Only ticks and payments dated by a template edit's moment settle an occurrence; one entered before the edit but dated after it settles nothing. Kept.
5. (Risk) D15 binding to "the payment just entered", not "the most recent unanswered excess payment". Kept.

**A.3 Model readings in [validation-report.md](validation-report.md) §6 and [model-changes.md](model-changes.md)**
1. A payment or refund to the card entered after a card set is already inside it, unless answered no. Kept.
2. An automatic item on a balance's own day: a deposit already inside, an autopay not yet out. **Replaced by D19** (unanswered deposit = pay in question; unanswered autopay = still due, held in Due and cash(t) but not taken from B until answered or ticked). For balances saved before the migration, M3 records the released app's reading instead (§10.2).
3. Ended legacy month: a bill left unpaid counts as spent there, and D8 starts at rolloverFrom. Kept (§10.3).
4. An ended legacy month with nothing entered adds nothing. Kept (§10.3).
5. Any further row added to model-changes.md this round must be listed here before release. None was logged when this appendix was written. *(Listed in A.8, report stage 2026-12-21.)*

**A.4 "AMBIGUITY" readings written in the reference model (`tests/money/model.ts`)**
1. A repeating item has no occurrences before its first day. Kept.
2. A template edit of "day" applies to monthly items only. Kept.
3. Pay ticks by the same person are not added up (pay is not received in parts); differing amounts count the smaller until answered. Kept.
4. "Settled" at a template edit: skipped; pay ticked before the edit or a direct deposit on or before its day; a bill paid in full or autopaid by then. A partly paid bill is not settled. Kept.
5. A payment of the rest moves money on its own date. Kept.
6. Card spending dated later is in Due and in cash(t) from its day. Kept (§8.5 class G).
7. A card refund before card tracking comes back to the bank. Kept.
8. D14 does not apply to legacy months. Kept (§10.3).
9. The legacy bridge counts only what is left of the legacy savings. **Replaced by D20** (LB = 0).
10. A card payment dated before tracking, if one is entered, is booked as older card balance paid. Open: under D21 its whole amount is extra and would be a credit unless confirmed. The generator makes no such payment, so nothing differs today; to be settled with the user.
11. The SaveNow cap takes off U and adds LB. Kept with LB = 0.

**A.5 Model 2 (`tests/money/model2.ts`) cautious readings**
1. Partners' ticks with different amounts: the larger for a bill, the smaller for pay. Kept (same as A.1.9).
2. Same as A.3.1 and A.3.2.

**A.6 Proposed in §8.5 (not approved):** P-1 day-level card order (class D); P-2 month of a late tick not inside a balance (class F); P-3 typed entry matching a settled occurrence (class G); P-4 ask about late pay and overdue bills at a balance; P-5 the horizon with no repeating pay; P-6 partial confirmation of older card debt; P-7 typed purchase matching an Apple Pay import; P-8 notice to partners still on version 1; P-9 no "skip" on the D19 question; P-10 a direct deposit whose early tick is deleted (in question, not received; approved 2026-12-21, built in fix-3); P-11 a pay due on a balance's day whose tick from before the balance is deleted (in question, not expected); P-12 a part-paid bill on a version-1 balance's day in a legacy month (the rest leaves B after the balance); P-13 an item answered Yes and then skipped (the newest action wins; a later tick is asked again); P-14 a card payment that becomes extra after it was entered (stays a credit, no new question).

**A.7 Readings of the decisions D19–D24 (rules stage and independent review, 2026-12-17).** The user's words do not settle these points. Each reading is the one that never counts money twice, never assumes pay arrived and never overstates spendable money. All are kept until the user says otherwise.
1. D19 "scheduled pay or bills due that day" includes entries the user made ahead for that day, not only repeating occurrences (§8.4 D19 point 1).
2. D19 defaults with no answer: pay is "in question" (neither received nor still to come; its saving share held); a bill is still due (held in Due and cash(t), not taken from B) (D19 point 4).
3. D19 "never assume that a scheduled paycheck has arrived" is read as applying at a balance's own day: a direct deposit answered No counts only when ticked. On other days a direct deposit still counts as received on its day (§2.3, approved earlier). The user may want the wider reading.
4. D19: an item answered Yes at an earlier balance is settled and not asked again at a newer balance the same day.
5. D20: balances saved before the migration keep the released app's readings (M3); a balance saved by a version-1 phone after it is anchored at its typed figure (§10.2).
6. D22 with D7: an entry added later for a day before a balance is cautiously counted after it until answered. B at the balance's own moment never moves; B after it does, until the user answers (D7, approved 2026-12-16).
7. D22: `inBalance` true means inside the first balance after the entry's money moment, and so inside every later one.
8. D23: the 13-month cap (Cap). The decision sets no upper limit; a yearly deficit beyond the cap is not caught (D23 point 4).
9. D23: with no repeating pay, the strict reading held every obligation up to Cap against today's money; replaced by P-5 (decided 2026-12-21, §8.5): a planning period of at least one month and a projected gap.
10. D24 is read as applying to a spend **tried by dragging** the graph. A spend actually entered today for a later day still lowers today and the days before its day, as D13 (approved) requires. If the user meant that case too, D13 would need to change.
11. MR-28: the test's 3,000 is the legacy (D20) premise and stays; 3,800 is the "rules from November" premise (§8.5).

**A.8 This round's model readings and changes, listed per A.3.5 (report stage, 2026-12-21).** Each is in [model-changes.md](model-changes.md) with its README section and hand calculation. The oracle review judged every change justified and reverted none. Listed for the user's review; none is a new rule.
1. Model readings kept where the README is silent (no model change):
   - R-1: legacy-month card sets and payments answered "older debt" stay in v (check M).
   - R-2 / o1-R6: a finished month's SaveM counts received income only.
   - R-3: "the end of day(K)" (E71).
   - R-4: a pay tick, then a "didn't come" skip. Open; saved as `ORA_R4_…`.
   - R-5: resolved by t1-1.
   - R-6 = PROPOSED P-12.
   - o1-R1: "settled by entries made before K" judged with the live entries.
   - o1-R2: M3 (b) only for items a version-2 balance would ask about.
   - o1-R3: a "No" tick's money moment.
   - o1-R4: unanswered spending entered ahead stays Due.
   - o1-R5: as R-1.
2. Model changes made in triage-1 and customer-fix-1:
   - t1-1: an unanswered same-day bill tick is never earlier than the balance.
   - t1-2: a bill answered Yes leaves nothing due.
   - t1-3: the rest of a part-paid legacy bill counts as paid.
   - t1-4: legacy one-off income entered ahead counts on its date.
   - t1-5: an entry deleted inside a version-1 balance before the migration moves its anchor.
   - cf1-1: no weekly or every-two-weeks occurrence before the rhythm's start.
3. Edits found unlogged by the oracle review and logged by the report stage: rv-1 to rv-4 (model 1's window of 430 days, `edit` in META, model 2's refactor, and `0 − x`). None changes a figure.
4. Documentation gaps the oracle review found:
   - §10.2's framework sentence: a qualifying note was added there.
   - §10.3 does not list ruling A.1.12 among the rules legacy months skip, though t1-4 relies on it. **For the user:** should A.1.12 (unconfirmed income entered ahead is dropped at month end) be listed as not applying to legacy months? The released app counted such income on its date (MR-67).
