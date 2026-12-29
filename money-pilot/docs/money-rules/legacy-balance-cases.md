# Legacy balances: the two mismatched budgets, and startup coverage (2026-12-21)

[← Money rules](README.md)

**The user's decision (2026-12-21), for balances the released app (App Store 1.1.1) saved:** "Preserve the original reconciled bank balance and all verified historical financial facts. Apply the updated financial rules to derived calculations, including available spending, bill reservations, payday protection and daily allowances. Do not preserve incorrect legacy calculations simply for backward compatibility."

This page works through the two budgets whose figures before the update differed from both reference models after the MR-84 fix (sample seed 20261216, #1620 and #1685). For each it gives:
- the inputs;
- the App Store code's result, the app's and both models';
- a hand calculation;
- the reading that preserves financial correctness under that decision.

§3 lists what the decision requires of the code; §4 covers the startup work.

- **Amounts:** in minor units.
- **Code versions:**
  - "App Store code" is git 86b2dd4 (1.1.1), extracted and run on the same stored budget.
  - "App" is the tree of 2026-12-21 (git 7fc4bcc, before Part A).
  - Every figure was checked again on the live tree with Part A in progress, and is unchanged.
- **Scenarios:** both are shrunk from the sample (New York) and give the same figures in Honolulu.
- **Abbreviations** (README §3):
  - B: bank;
  - L: left this month;
  - S: protected savings;
  - A: available until payday;
  - Exp: pay still expected this month;
  - Rcv: pay received this month.

## 0. What the mismatches were

**Both mismatches are one question:** a paycheck confirmed after a balance the released app saved. Which month is it in, and is it inside that balance?

**The released app answered without asking:**
- the paycheck was counted on top of the balance (§10.2 M3 (a));
- for a tick confirmed in a later month, it was dated its due day (`useBillPayment` at 86b2dd4: `date: sameMonth ? today : bill.date`).

**Version 2 dates every tick on the day it is confirmed** (MR-07, MR-30). The models use the due day (D7's literal reading, the class F question that P-2 now settles).

**#1620 is, first of all, a harness gap.** The test adapter stores a tick made before the update the way version 2 stores it, dated the day it was confirmed, not as 1.1.1 stored it. With the budget stored as 1.1.1 really stored it, the app, both models and the App Store code agree exactly. The decision still changes that agreed figure (§1.4).

**#1685 is a model gap.** The partner typed the paycheck with its own date, after the balance. P-2 (approved 2026-12-21) says that date is the transaction date. The app and the App Store code already read it so; the models put the paycheck on its due day.

## 1. #1620 (KWD, 3 decimals)

### 1.1 Inputs

| When | What |
|---|---|
| Nov 14, 2028 17:38 | Setup. Opening balance **1,216,674**. The Nov 2 paycheck ticked at setup (before the first day of use: history, inside the opening balance). |
| | Wages **619,656** every two weeks from Nov 2 (Nov 2, 16, 30; Dec 14, 28), by hand. Goal 0. No bills. |
| Nov 16 | That paycheck is never ticked. |
| Dec 1 20:40 | Update balance **400,818**, saved by the released app. |
| Dec 2 07:12 | The **Nov 30** paycheck ticked, 619,656. Nobody was asked whether the Dec 1 balance held it. 1.1.1 stores it dated Nov 30 (due day, ticked in a later month), scheduled for Nov 30, created Dec 2 07:12. |
| Dec 18 12:34 | Version 2 first opens the budget (rolloverFrom = Dec 2028: November is a legacy month, December the first D3 month). |

The checks are at Dec 9 23:59 (before the update) and Dec 20 10:00 (after it).

### 1.2 Results

The figures are B, L, S and A.

| | Dec 9 (before) | Dec 20 (after) |
|---|---|---|
| App Store code, budget stored as 1.1.1 stored it | L 423,456; carried (S) 1,836,330 | same |
| App, budget stored as 1.1.1 stored it | 1,020,474 / 423,456 / 1,836,330 / −815,856 | same |
| Model 1 | 1,020,474 / 423,456 / 1,836,330 / −815,856 | same |
| Model 2 | 1,020,474 / 423,456 / 1,836,330 / −815,856 | same |
| App, budget stored by the test adapter (tick dated Dec 2) | 1,020,474 / 1,043,112 / 1,216,674 / −196,200 (= the App Store code on that storage) | same |
| App of Dec 19, before MR-84 (unanchored, adapter storage) | 400,818 / −196,200 / 1,836,330 / −1,435,512 | 1,020,474 / 1,043,112 / 1,216,674 / −196,200 |
| **Hand calculation under the user's decision** | **400,818 / −196,200 / 1,836,330 / −1,435,512** | **same** |

### 1.3 Hand calculation (under the user's decision)

1. Before the Dec 1 balance, B⁻ = 1,216,674. The Nov 16 paycheck never arrived.
2. **The reconciled balance** is the typed figure, B = **400,818**, at Dec 1 20:40.
3. **The Nov 30 paycheck** was received (a fact).
   - When the money moved is not recorded: 1.1.1 put the due day on the entry itself.
   - It was confirmed after the balance, and nobody answered whether the balance held it. Under D7 (the current rule), unanswered income is cautiously **already inside** the balance.
   - So B⁻(Dec 1) = 1,216,674 + 619,656 = 1,836,330, and the correction(Dec 1) = 400,818 − 1,836,330 = **−1,435,512**.
   - B stays **400,818**.
4. **Month** (P-2, fallback): inside the balance, so its due day, Nov 30, which is **November**, a legacy month.
5. **V** (D20, §10.3) = v1(Nov) = 1,216,674 + 619,656 = 1,836,330, so **S = 1,836,330**. That is protected savings, never cash.
6. **December:**
   - Rcv 0.
   - Exp 619,656 + 619,656 = 1,239,312 (Dec 14 and Dec 28).
   - SaveM 0 (goal 0); R 0 (no D3 month has finished).
   - **L** = 0 + 1,239,312 − 1,435,512 = **−196,200**.
7. **Check M:** B + Exp = 400,818 + 1,239,312 = 1,640,130, and L + S = −196,200 + 1,836,330 = 1,640,130 ✓.
8. **A** (D23):
   - Dec 9: P = Dec 14, nothing due before it, so A = B − S = **−1,435,512** ("short 1,435.512 until Dec 14").
   - Dec 20: P = Dec 28; the Dec 14 paycheck is late, still expected. A is the same.

**The released app's reading** (the current approved M3 (a)) differs at step 3 only. The paycheck is counted on top:
- correction(Dec 1) = 400,818 − 1,216,674 = −815,856;
- B = 400,818 + 619,656 = 1,020,474;
- L = 1,239,312 − 815,856 = 423,456;
- S = 1,836,330;
- A = 1,020,474 − 1,836,330 = −815,856.

That is the agreed row of §1.2.

### 1.4 Which reading preserves financial correctness

**Why the decision reading is correct:**
- The reconciled bank balance is the typed 400,818. The Nov 30 paycheck is a verified fact.
- Whether that paycheck was already in the 400,818 is **not** a verified fact. 1.1.1 assumed it was not, and added 619,656 to a reconciled balance without evidence.
- Under the updated rules, an unanswered income keeps D7's cautious reading: it is already inside the balance. Decision 1 points the same way: never assume money arrived.
- So the decision reading is **B 400,818, L −196,200, S 1,836,330, A −1,435,512**, before and after the update (no jump at the update).
- The customer can restore the released app's figure with one answer: "No, it wasn't in that balance" (the D7 / Q-B question, as a non-blocking marker on the entry).

**The current app (M3 (a)) carries the released app's assumption into the new figures.** At the update, B and A drop by the paycheck: B from 1,020,474 to 400,818, A from −815,856 to −1,435,512. That is the change the decision accepts.

**Observation (not a new rule).** In both readings the protected legacy savings (1,836,330) exceed the reconciled bank. The typed balance says the money is gone; D20 keeps legacy savings protected and never cash, so A shows a shortfall. The decision says not to hide genuine shortfalls, so nothing is clamped. Whether legacy savings above a reconciled balance should be offered for review is a question for the user, not settled here.

## 2. #1685 (USD)

### 2.1 Inputs

| When | What |
|---|---|
| Feb 25, 2028 14:31 | Setup. Opening balance **2,168,604**. Paycheck **172,396** on the 30th and the 31st, by hand (in February both fall on Feb 29). Goal 0. No bills. |
| Mar 1 21:11 | Update balance **2,253,845**, saved by the released app. |
| Mar 4 17:12 | The partner types the paycheck, **172,397** (1 cent above the plan), **dated Mar 4**. It syncs to the owner on Mar 6 11:19. D10 links it to the Feb 29 occurrence. |
| Apr 1 00:00 | Version 2 first opens the budget (rolloverFrom = Apr 2028: February and March are legacy months). |

The checks are at Mar 9 00:05 (before the update) and Apr 8 09:00 (after it).

### 2.2 Results

The figures are B, L, S and A.

| | Mar 9 (before) | Apr 8 (after) |
|---|---|---|
| App Store code | L 602,430; carried 2,168,604 | L 172,396 (1.1.1 counted the two April 30 paydays once; D11 since); carried 2,426,242 |
| App | 2,426,242 / 602,430 / 2,168,604 / 257,638 | 2,426,242 / 344,792 / 2,426,242 / 0 |
| Model 1 | 2,426,242 / **430,033** / **2,341,001** / **85,241** | 2,426,242 / 344,792 / 2,426,242 / 0 |
| Model 2 | as model 1 | as model 1 |
| **Hand calculation** | **2,426,242 / 602,430 / 2,168,604 / 257,638** | **2,426,242 / 344,792 / 2,426,242 / 0** |

### 2.3 Hand calculation

1. Before the Mar 1 balance, B⁻ = 2,168,604. The typed 2,253,845 gives a correction of **+85,241** (March).
2. **The partner's entry carries its own date, Mar 4**: a user-given date on a typed entry, and its actual date under P-2 (approved 2026-12-21). Mar 4 is after the balance, so the entry is not inside it: B = 2,253,845 + 172,397 = **2,426,242**. Its month is **March**.
3. **Before the update (Mar 9).** The legacy rule applies until the update moment is known; March is the current month.
   - S = V(Feb) = **2,168,604** (the opening balance as the released app counted it).
   - L(Mar) = Rcv 172,397 + Exp 344,792 (Mar 30, Mar 31) + 85,241 = **602,430**.
   - Check M: 2,426,242 + 344,792 = 2,771,034 = 602,430 + 2,168,604 ✓.
   - A = B − S = **257,638** (P = Mar 30).
4. **After the update (Apr 8).** March is legacy.
   - V = 2,168,604 + 172,397 + 85,241 = **2,426,242** = S.
   - L(Apr) = Exp 344,792 (the 30th and the 31st both fall on Apr 30).
   - A = B − S = **0**.
   - Check M: 2,426,242 + 344,792 = 344,792 + 2,426,242 ✓.

### 2.4 Which reading preserves financial correctness

**The app's reading.** The reconciled balance is preserved, and the paycheck the partner recorded with a date after it counts after it, in its own month. That is a verified fact plus P-2.

**The models put the paycheck on its occurrence's due day (Feb 29).** That moves 172,397 from March's spending into February's protected savings before the update. P-2 replaces that reading, so the models must follow it. That is Part A's P-2 change: the actual date of a typed entry linked to an occurrence is its own date. The App Store code agrees with the app.

**A variant: the same entry dated Mar 1 (before the 21:11 balance), entered Mar 6.** This one is genuinely ambiguous: same day, made after the balance.
- The decision reading is: inside the balance (cautious); in March (its own date).
- Before the update: B 2,253,845, L 430,033, S 2,168,604, A 85,241.
- After the update: B 2,253,845, L 344,792, S 2,253,845, A 0.
- The app and both models today count it on top (M3 (a)): B 2,426,242.

## 3. What the decision requires (Part D)

> **Status (Part D2, 2026-12-21): built.** Changes 1, 2, 4 and 5 are in the app, both models and the adapter ([fixlog-round3D2.md](fixlog-round3D2.md)); change 3 needed no code (the legacy months already read the re-read correction through the balance's anchor since MR-84). All seven tests in `tests/regressionsLegacyBalance.test.mts` are active and pass; the three that were todos fail on the code before D2.

1. **M3 (a), for income only.**
   - Where: `src/services/migrations.ts` M3, lines 374–382 in git 7fc4bcc.
   - Today: `inBalance: false, inBalanceBy: "v1"` is recorded for every unanswered entry made after a released-app balance whose money moment is on or before it.
   - Change: record it for **money out only**. Income and refunds stay unanswered, so D7's cautious reading applies (already inside), with the D7 / Q-B question offered on the entry.
   - `withBalancesAnchored` applies M3 in memory, so the figure before and after the update stays one figure (no third number).
   - Models, which follow the same rule: `tests/money/model.ts:1208` (`if (K.v1 && …) return false` → also `x.bank < 0`) and `tests/money/model2.ts:962` (`… && delta < 0`). Change README §10.2 M3 (a) to match.
2. **The money moment M3 (a) uses must be P-2's.**
   - Where: `moneyMomentOf`, `migrations.ts:266`.
   - The actual date when known: a typed entry's own date, for example #1685's Mar 4.
   - Using the occurrence's due day would wrongly pull #1685's paycheck inside the Mar 1 balance. A scratch copy with only change 1, by entry type, shows exactly that: B 2,253,845, and after the update R −172,397.
   - The active #1685 tests guard against it.
3. **The legacy figure V must follow the re-read correction.**
   - Where: `src/services/savings.ts` legacy branch, lines 174–193.
   - In a legacy month, V adds the released app's **stored** difference of a released-app balance. When change 1 reads an income as inside that balance, the correction is typed − B⁻ with that income in B⁻. Otherwise V still counts the income on top, and B does not: the #1685 variant shows S 2,426,242 with R −172,397 after the update, where the models give S 2,253,845 and R 0.
4. **Budgets already migrated** (the user's own account migrated on 2026-12-21 at 11:11). Entries marked `inBalanceBy: "v1"` with money in were written under the old M3 (a).
   - A versioned step (D20 rules) should clear those marks, leaving them unanswered. User answers carry no "v1" mark, so nothing the user said is touched.
   - Idempotent: a second run finds nothing.
5. **Harness: the test adapter must store ticks made before the update as 1.1.1 stored them.** A tick of another month's occurrence is dated its due day (`tests/money/toApp.ts`, the circle tick near line 760). Until it does, the property runs compare the models against data 1.1.1 never wrote. #1620 is one such budget; the big runs' preMigration category may hold others.

## 4. Startup coverage of the MR-84 fix

`tests/regressionsStartupCoverage.test.mts` runs the app's own startup services against an in-memory database (`tests/stubs/startup/`). The React parts are emulated step by step, each naming its source. Five owner budgets and two shared ones from seed 20261216 are used:
- #50, #306 and #618, the budgets of #0–#899 whose figure the anchoring changes;
- #3 and #6, the first two other legacy budgets with an update during the day;
- the shared ones: #50 and #306.

**The invariant, checked at every observable step:**
- the figure shown equals the one the fully loaded, anchored data gives, or nothing is shown before the budget loads;
- Today, the widget (TodayScreen's month), `monthFigures` and the reminders (`getCurrentBudgetStatus`) agree.

| Case | What it does | Result |
|---|---|---|
| Cold and warm starts | Fresh phone, then the plan cache kept; with the rules of before 2026-12-21 (migration refused) and after (migration lands) | Passes. One figure from the first render; old and new rules give the same figure. |
| Offline | No connection, the plan cache present | Passes. Nothing is shown (the three reads arrive together or not at all). The reminders read an all-zero status and schedule nothing. Back online: the loaded figure. |
| Failed migrations | Refused at each step (rolloverFrom, the plan's fields, the entries' anchors) or cut off mid-transaction; retried within and after 10 minutes | Passes. One figure throughout, equal to a completed migration. Within 10 minutes the runner does nothing (retryAfter). |
| Late responses | Plan, entries or repeating items last; slow writes; the reminders' own read during the load | Passes. |
| Background to foreground | The quiet refresh after 30 s; the next day (useToday) | Passes. The new day equals a fresh open on that day; the reminders agree. |
| Shared budget | The partner opens first and migrates; the owner opens under the old rules; the owner migrates while the partner's app listens | Passes. The partner sees the owner's figure at every step. |
| Widget against Today in steady state | 400 budgets, seed 20261221 | 0 differences. |

**Checked against the code before MR-84** (the frozen Dec 19 copy): 5 of the 6 tests fail with "a figure other than the loaded data's". The late-responses test passes on both versions: the figure is the same whatever the order of responses, before and after the fix.

**Observations (no invariant fails):**
- **Refused plan writes are retried 5 times.** When the database refuses a plan write (`rolloverFrom` under the old rules), `savingsPlanStore`'s commit treats PERMISSION_DENIED as a conflicting edit and tries `COMMIT_TRIES` = 5 times on every load: 5 refused writes per open. No figure changes; it is extra database traffic.
- **Shared-budget state belongs to the phone.** The shared-budget module state (`budgetUid`) is per phone. The test restores the partner's after running the owner's open in the same process; on real phones there is nothing to restore.
- **`budgetReminders.ts` cannot load under Node's type stripping.** It imports the type `BudgetStatus` as a value; the app's Babel build drops it. The test rewrites that one import in its loader. A one-word `type` in `src` would let the reminders' path be tested without it.

**Open:** the single-session jump the user reported ("a second after opening", one figure then another within one open) is **not reproduced**, here or by the MR-84 replay. It stays an open investigation until checked on a physical device (for example, a screen recording of a cold open on the TestFlight build).
