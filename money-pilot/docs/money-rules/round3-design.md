# Round 3 design: the user's decisions of 2026-12-21

[← Money rules](README.md) · decisions: [decisions-needed.md](decisions-needed.md)

Status: **design only, nothing built.** Written 2026-12-21 against the working tree of branch `calculation-running-fixes` (after fix-3, while the −$46,100 startup fix was in progress). It turns each approved decision into rules precise enough for the app and both reference calculators (`tests/money/model.ts`, `model2.ts`).

Notation is the README's: B bank, L left this month, A available until the planning end, Rcv received, Exp pay still expected, Due bills and spending still owed, C card owed, S savings, SaveM this month's saving, U unconfirmed, K a balance (typed at τ_K, its day day(K)).

## 0. Principles every item follows

From the user (memory `feedback-question-friction`):
- **Automate the obvious.** Answer from data whenever it is certain. Ask only on genuine uncertainty.
- **Never interrupt ordinary entry.** Saving an entry never waits on a duplicate question. A question appears when the person opens the entry or a screen they came to anyway (a balance, the card).
- **Every unanswered question has a cautious default**, and that default is a money rule, not a guess. Unanswered spending counts. Unanswered income never raises B, L or A.
- **Reversible and explainable.** Every answer is stored on the entry it is about, is shown on that entry with **Change**, and How Today names any amount held because of it.
- **Dismissing a question is not an answer.** Only a button press stores one. A stored answer changes only by an explicit **Change**.
- **Friction budget.**
  - A typical person (no partner, Apple Pay on automatic, types a balance weekly) sees **0** duplicate questions from Apple Pay alone.
  - They see **≤ 1** duplicate question in an ordinary week, and only after typing something that matches money already recorded.
  - A balance screen gets **≤ 3** extra rows (P-4) beyond today's D19 rows.

## 1. Duplicates: one experience for Q-A, P-3 and P-7

### 1.1 What is never a question (automated)

| Case | Rule |
|---|---|
| The same Apple Pay purchase delivered twice | Already one purchase: server dedupe (`functions/applePay.js` dedupeKey, with the purchase moment when sent). Unchanged. |
| Two Apple Pay imports with the same merchant, amount and day, but different purchase moments or keys | Two purchases. **Never asked, never merged.** Apple reported two taps. |
| Two typed entries with the same name, amount and day | Two entries. Never asked (a person may buy two coffees). |
| A typed entry or import that fits exactly one **open** occurrence | D10 auto-link. Unchanged, except for the guard in §1.2. |
| Two ticks of one occurrence with different amounts | D11 "Which amount is right?". Unchanged. |

### 1.2 What is a possible duplicate

An entry E is a **possible duplicate** of an earlier record X when all of these hold. They are checked when E is saved or arrives, and against records that already exist then. A record arriving later than E is handled by D10/D11 as today.

**Kind T: X settles an occurrence.** X is a tick, a sameDayTick or a linked payment of template t's occurrence k. This covers P-3 (my own tick) and Q-A (a partner's tick).
- E is typed or Quick add, or is an Apple Pay import (an import paying a bill someone ticked).
- E has the same type as t.
- E's name fits t: `sameTitle(t.name, E.description)`, the D10 name rule.
- E's amount equals X's amount to the unit. For `amountVaries` items it may differ by up to 25%, D10's tolerance.
- E's day is inside k's D10 window: k's own month, or from EARLY_DAYS (7) before k.
- E is not already linked to k, and E carries no `notDupOf` naming X.

**Kind A: X is an Apple Pay import.** This is P-7.
- E is a typed or Quick add **expense**, not an import. An entry made from the Apple Pay "Ask" link carries `source: "applePay"` and is an import.
- The amounts are equal to the unit.
- E's local day equals X's `localDate`, or X's day when `localDate` is absent.
- Either `sameTitle(merchant of X, E.description)` holds, or E has no description of its own, only a category.

**Guard on D10 (fixes #50469).** When E is a possible duplicate of kind T, D10 must **not** auto-link E to another open occurrence of t, such as the next one (Feb 29 in #50469). That later occurrence stays open, so D19 asks about it at its balance. If the person answers **Different**, D10 runs again for E as if newly typed: it auto-links when exactly one open occurrence fits, and asks otherwise.

When more than one X fits, the oldest unpaired X is used. Each X pairs with at most one E.

### 1.3 Money while the question is open (pending)

| E is | B | Rcv / Exp | L, A | Due | C | S, SaveM |
|---|---|---|---|---|---|---|
| Spending (kind T or A) | counts, as an ordinary entry (cautious) | – | counts | if dated ahead, in Due as today | if paid by credit, in C as today | unchanged |
| Income (kind T) | **does not count** | not in Rcv; X's occurrence stays as it is (settled by X) | **never raised** | – | – | E funds no saving share |

- **Pending duplicate income never increases available spending.** This is the user's requirement 4. It is the same cautious reading P-3 proposed ("income does not raise B").
- How Today shows one line per pending item: "Held: {{amount}} may be a duplicate". A pending spending item gets no line, because it counts in full.

### 1.4 Where it is asked (non-blocking)

1. **The save path is unchanged.** Quick add and Add save at once. Only the detection result is stored on E: `dupOf: X.id` and `dupKind: "tick" | "applePay"`.
2. **The list.** E's row shows a small marker, "Possible duplicate". It uses the same treatment as the existing Apple Pay "unchecked" dot in `TransactionRow.tsx`.
3. **The question.** Opening E asks once, the way an opened Apple Pay import asks D10 today (`AddTransactionScreen` open effect):
   - kind T: "{{name}} · {{amount}} was already marked {{paid|received}} on {{date}}{{ by Alex}}. Is this the same one?"
   - kind A: "This looks like the Apple Pay purchase at {{merchant}} · {{amount}} on {{date}}. Same purchase?"
   - Buttons: **Same one** / **Different**. Dismissing stores nothing, and the marker stays.
4. **No question on app open**, unlike the SameDayAsker. Duplicates are asked only when the entry is opened, and pending income is already safe.

### 1.5 What each answer does (stored on E, reversible)

| Answer | Stored on E | Money |
|---|---|---|
| **Same one**, kind T | `dupAnswer: "same"`, `dupAnsweredAt` | E becomes a payment of occurrence k (link fields of k). It is one payment with X under D11. Equal amounts count once. Different amounts (amountVaries) use the D11 cautious amount until "Which amount is right?" is answered. |
| **Same one**, kind A | `dupAnswer: "same"`, `dupAnsweredAt` | E is excluded from every sum (B, L, Due, C, month results) and is shown greyed as "Counted with the Apple Pay purchase". X keeps its purchase moment, card and category. |
| **Different** | `dupAnswer: "different"`, `notDupOf: X.id` | E is an ordinary entry. Income counts as one-off income from now on. D10 runs for E (§1.2 guard). E is never asked again about X. |
| **Change** (on E's screen) | flips `dupAnswer`, keeps `dupAnsweredAt` history as `dupChangedAt` | Recomputed. With a balance between the first answer and the change, the D7 question applies to the money that moved, as for any edit. |

The calculators read `dupOf`, `dupKind`, `dupAnswer` and `notDupOf` from new event types: `markDuplicate` (from the detection, run by the adapter exactly as the app runs it) and `answerDuplicate {answer, at}`.

## 2. Q-B: confirming income entered ahead, after a balance

- **When it is asked.** The person taps **Received** on an income entry I made ahead (`createdAt` before I's day), or on a pay occurrence with an early tick, when all of these hold:
  - a balance K was typed after I was created and before this confirmation;
  - day(I) ≤ day(K), so the money could have arrived before K;
  - I has no `inBalance` answer yet.
- **Question.** It is D7's existing question: "Was it already in the balance you gave on {{date}}?". It reuses `askInBalance` and `withBalanceAnswer`, so there is no new string.
- **Default** (dismissed): inside K. B does not rise, and Rcv counts I on its day, which matters for the month split only. This is the cautious reading.
- **Fix in the adapter.** `tests/money/toApp.ts` must pass the answer through. Today it drops it (`P8_verdict@most_applePayReimport`).

## 3. P-4: late pay and overdue bills at a balance

**Rows.** On Update balance, Catch up and Setup, the existing D19 Yes/No list ("Already in this balance?") also lists items **due before day(K)** that are:
- repeating pay not received, or a bill not paid (not autopay, not skipped, not ticked);
- due after the previous balance's day, and no more than 31 days before day(K);
- after the budget's first day of use (D10's `firstUse`), so Setup normally gets none.

**Cap.** At most **3** such rows, newest due day first, after today's D19 rows. Items past the cap take the default and are not asked later.

**Answers** are stored in `sameDayIn` (renamed in meaning, not in field: "answers at this balance"), using the same id scheme `tick-<templateId>-<YYYY-MM-DD>`.

| | Yes (already in this balance) | No | No answer (default) |
|---|---|---|---|
| Late pay | inside X_K. Received on its due day (P-2 inside), B unchanged. | still expected (as before P-4) | **in question** (D19 point 4 reading: not in Rcv, not in Exp, saving share held). It never raises L or A again after K. |
| Overdue bill | paid inside X_K. Settled on its due day, B unchanged, leaves Due. | still Due | **still Due** (cautious) |

A later tick follows D19 point 5: Yes means the same money (B unchanged); answered No or in question means new money.

## 4. P-6: part of an extra card payment was older debt

- **Question.** The D21 alert keeps its two buttons and gains a third, **Part of it**. That opens a one-field sheet: "How much of {{extra}} was older debt?", with the amount defaulting to empty and a Save button.
- **Stored on the payment.**
  - `cardExcess: "split"` and `cardOlderPart` (minor units, 0 < p < extra).
  - `cardOlderPart` is encrypted like `amount`: `cardOlderPartEncrypted`, plus the plain copy only when there is no keyring, the existing pattern.
- **Money.**
  - Older debt p: it was owed before tracking. It lowers L by p and settles p of the payment, as `"older"` does for the whole.
  - The rest, extra − p, is a **card credit**, as `"credit"`.
  - C = purchases − refunds − payments + p.
- **Change.** On the payment's screen, "Older debt: {{amount}} · Change" lets the person edit p, or pick all or none.
- **Calculators.** A new event `answerCardExcess {answer: "older"|"credit"|"split", part}`.

## 5. P-8: a partner's phone still on version 1

**Detection, with no new database rules.**
- Transaction entries already accept extra scalar fields (rules line 86).
- From this version on, every entry the app creates or edits carries `rv: 3`, the rules version of the writing app.
- A partner is **on version 1** when, after `rolloverFrom`, an entry is created or edited by that partner (`userId` ≠ me, `updatedAt` > rolloverFrom) without `rv`.
- It stops being shown when the partner's newest entry carries `rv`.
- A partner who never writes cannot be detected. In that case nothing is shown, and the App Store release notes carry the advice.

**Notice.**
- On the updated phone, a single dismissible line on Today, at most once a week while detected: "{{name}} is on an older Budget Geek. Ask them to update so you both see the same numbers." When the name is unknown, "Your partner".
- A permanent line on Share budget says the same.
- Why it matters: after the update, the new database rules refuse the old app's plan saves (savings changes), and its figures differ.

## 6. P-2, modified: scheduled, actual and confirmed dates

**Three distinct fields on a tick** (a typed entry has one date, which is its actual date):

| Field | Meaning | Source |
|---|---|---|
| `scheduledFor` (exists) | the occurrence's due day | the template |
| `actualDay` (**new**, optional, local "YYYY-MM-DD") | the day the money really moved | the person (Paid-on field), Apple Pay `localDate`, or a bank-matched import |
| `createdAt` (exists) = confirmation time | when the tick was made | the phone |

**The money day M(x)**, which drives the month results and cash(t):
1. If `actualDay` is set, use it.
2. If not, and the tick is **inside a balance** K (answered Yes, or pay read cautiously inside), use the due day (D7).
3. Otherwise, use the later of the due day and the confirmation day. For a late tick this is the confirmation day, which is what the app does today.

**B** follows D7 and D22 and is unchanged in every case. A tick with `actualDay` before τ_K and created after τ_K is asked D7 ("Was it already in the balance…?"), exactly like a typed entry dated before a balance. It is asked only when a balance lies between `actualDay` and `createdAt`.

**Closed months.** A money day inside a month that has ended counts in that month's result. That is already how a typed entry dated back is read, so ticks and typed entries now follow one rule. The month's split follows D3:
- rollover absorbs a change first;
- protected savings fall only when the result drops below the kept saving. Then How Today and the month's history say so: "{{month}} changed after it closed: {{entry}}".
- Nothing is moved silently.

**Backward compatibility.** Rules 2 and 3 apply only to ticks whose entry carries `rv ≥ 3`. Existing ticks keep their current reading (money day = the day entered). This means no closed month of an existing customer changes because of this version.

**UI.** There is no new question. A tick's entry screen shows **Paid on** (or **Received on**) with the default from rule 2 or 3. Changing it sets `actualDay`. Apple Pay imports set `actualDay` = `localDate` automatically.

## 7. P-5, modified: budgets with no regular payday

**When it applies.** No repeating pay: none to come within the D23 cap, and none late. Budgets with repeating pay keep D23 unchanged.

**New optional plan field.**
- **Next income expected**: a date only. **No amount** (the default chosen here: an amount would invite counting money that has not come). It is never counted as received and never added to cash(t).
- It is shown in Plan only for budgets with no repeating pay.
- It is cleared automatically once its day has passed and income has been recorded since.

**Planning period Π.** From today to `planEnd = max(expectedOn, today ⊕ 1 month)`. Without an expected date, planEnd = today ⊕ 1 month.
- So the expected date can only lengthen protection, never shorten it. Estimated income arriving early cannot release rent due within the month.

**Figures.** These replace the 13-month cap for this case. cash(t) is as in D23.

| Figure | Formula | Shown |
|---|---|---|
| Available now (A) | min cash(t) over t ∈ [today, planEnd] | the Today number's base (today's share as today, with P replaced by planEnd) |
| Short (when A < 0) | −A, with run-out day = the first t with cash(t) < 0 | "Short {{amount}} by {{date}}". This is a real shortfall inside Π and is never clamped. |
| Remaining monthly budget (L) | unchanged | Plan, as today |
| Projected gap G | max(0, −min cash(t) over (planEnd, planEnd ⊕ 2 months]) − max(0, −A) | Plan only, one line: "Bills to {{date}} need {{amount}} more. Add income when you know it." It is never subtracted from Today. |

**Explanation** (How Today): "No regular payday is set, so Budget Geek plans until {{date}}: one month ahead, or your expected income date if later. Every bill in that time is covered first."

**Worked example (E79 data).** Today Dec 17, B 2,000. Rent 1,500 on the 1st. Phone 50 on the 20th. Goal 0. No repeating pay.

cash(t): Dec 20: 1,950 · Jan 1: 450 · Jan 20: 400 · Feb 1: −1,100 · Feb 20: −1,150 · Mar 1: −2,650 · Mar 20: −2,700 · Apr 1: −4,200.

| | planEnd | A | Today shows | G (Plan) |
|---|---|---|---|---|
| No expected date | Jan 17 | 450 | 450 available until Jan 17 | window (Jan 17, Mar 17]: min −2,650, so G = 2,650 |
| Expected Jan 10 | Jan 17 (one month is later) | 450 | same | same |
| Expected Feb 15 | Feb 15 | −1,100 | "Short 1,100 by Feb 1" | window (Feb 15, Apr 15]: min −4,200, so G = 4,200 − 1,100 = 3,100 |
| D23 strict (old, E79) | Jan 17, 2028 | −18,150 | "Short 18,150 until …" | – |

E79's test "D23 (E79)" asserts the old −18,150. Under P-5 its expectation changes **by the user's decision**. That change is logged in test-changes.md as a decision row. A new test pins the three rows above.

**Storage.**
- `expectedIncomeOn` belongs to the budget plan, so partners share it.
- The deployed budgetPlan rule has `"$other": {".validate": false}`, so **a database-rules change is needed**: a number field, a local day as ms, or null.
- The user deploys it. Until then the field cannot be saved, and the app falls back to the one-month period. That fallback is safe.

## 8. P-12, modified: the unpaid rest stays owed, and B drops only when paid

**Case.**
- A legacy-month bill, paid by hand, is due on the day of a version-1 balance K.
- It was ticked below its amount before K.
- The rest is r = scheduled − ticked.

**Rule.**
- From the migration moment, r is **Due**: an outstanding obligation, reserved in L and A at once.
- **B stays the typed balance.** It drops by r only when the rest is paid: a tick or payment linked with `paidRest`.
- This is the D19 reading for a version-2 balance, with the item unanswered and the bill still due. Version-1 and version-2 balances now read alike.

**Example (BHD, #749).**
- Streaming 89.643 due Dec 31, 2028. Ticked 37.291 at 16:11. Version-1 balance 146.867 at 20:11. Migration Jan 1, 2029. r = 52.352.

| | B | Due | S | L |
|---|---|---|---|---|
| Old first reading (app, model 1) | 94.515 | 0 | 94.515 | 0 |
| Old second reading (model 2) | 146.867 | 0 | 146.867 | 0 |
| **New** | **146.867** | **52.352** | 94.515 | 0 |
| After paying the rest | 94.515 | 0 | 94.515 | 0 |

Check M (new): B 146.867 + Exp 0 = L 0 + Due 52.352 + SaveM 0 + S 94.515 + C 0 + U 0 ✓.

The app, model 1 and model 2 all change (§10).

## 9. P-13, modified: dismissing versus reversing

**Data.**
- `sameDayIn[id]` keeps the latest answer: true or false.
- New `sameDayChanged[id] = <ms>` records an explicit reversal.
- No answer is ever deleted.

**Dismiss.**
- Closing a D19 question stores nothing. An unanswered item keeps its defaults.
- Skipping an occurrence ("Didn't come" / "Not this time") is not an answer either.

**Skipping an item answered Yes.**
- The skip action asks once: "You said {{name}} was already in your balance of {{date}}. Skip it anyway?"
- **Keep it** cancels the skip.
- **Skip it** is an explicit reversal: it sets `sameDayIn[id] = false` and `sameDayChanged[id]`, then applies the skip.

**A skip that reaches the data without that step** (an old app, or a partner): the Yes stands. The occurrence is read as settled inside K, whatever `skippedMonths` says for that day. A later tick is the same money (D19 point 5), so B is unchanged. This matches both calculators' current reading.

**Change answer.** Opening a balance entry lists its answered rows ("Already in this balance: Yes · Change"). Change is the explicit reversal above.

**Example #10750** (KWD). Setup 1,946.214, with Water 13.059 answered Yes.
- Skipped 59 minutes later through the confirm, choosing **Skip it**, then ticked: B = 1,933.155 (reversed, so new money).
- The same skip arriving without the confirm, then the tick: B = 1,946.214 (the Yes stands).

## 10. Reference calculator changes, with their reasons (for model-changes.md)

**P-1, both calculators.**
- An entry typed for another day is ordered within that day as purchases at the start, then refunds, then payments at the end. The calculators stop using the scenario's real minute for such entries.
- **Reason:**
  - A reference must use only what the app is told. README §2.2 says an entry belongs to a calendar day and has no time of day, so the real minute is information no phone has.
  - The chosen order is the cautious one: a payment is measured against the most debt, so the least of it is called "extra" (D21).
  - Under D21 the order changes C only with an "older debt" answer or a set, so the change touches only those cases.
- **Evidence:** class D, Run A 32,937 + 224, Run B 28,784 + 106.

**P-12, both calculators** (the app too).
- Model 1 kept the first reading (the rest leaves B after the balance). Model 2 kept the second (the tick settles the occurrence).
- Both now keep r in Due and B at the typed figure until r is paid.
- **Reason:**
  - The user's decision of 2026-12-21: reserve the rest, but lower the bank only when it is paid.
  - D22: the typed balance is authoritative.
  - A.4.4: a partly paid bill is not settled.
  - Decision 1: never assume a payment happened.
  - It also makes a version-1 balance read like an unanswered version-2 balance (D19 point 4), which removes the R-6 disagreement between the calculators.

**Also changed, each with the decision that drives it:** P-2 (money day), P-4 (rows), P-5 (planning period), P-6 (split), P-13 (dismiss versus reversal), duplicates (§1), Q-B (§2).
- Each is logged in model-changes.md with the user's decision as its reason. No change is made to make code pass.

## 11. Arithmetic items

- **P-5 −18,150:** 2,000 − 13 × 1,500 − 13 × 50. The brief left out the phone bill. Pinned today by "D23 (E79)". Under P-5 that test's expectation changes by decision (§7).
- **P-14 88.304 KWD:** in minor units, 389617 − (398192 − 96879) = 88304. A new test pins it exactly: purchases 398.192, payment 389.617, then the 96.879 purchase deleted gives C = −88.304, a card credit, no question, in the app and both calculators.

## 12. New on-screen strings (English)

Translations into the nine other languages will be machine-drafted and **must be flagged unreviewed**, as for every string written this way.

| Key (proposed) | Text |
|---|---|
| dup.marker | Possible duplicate |
| dup.question_tick | {{name}} · {{amount}} was already marked {{state}} on {{date}}{{by}}. Is this the same one? |
| dup.state_paid / dup.state_received | paid / received |
| dup.by | " by {{name}}" |
| dup.question_apple_pay | This looks like the Apple Pay purchase at {{merchant}} · {{amount}} on {{date}}. Same purchase? |
| dup.same / dup.different | Same one / Different |
| dup.held | Held: {{amount}} may be a duplicate |
| dup.counted_with | Counted with the Apple Pay purchase |
| common.change | Change (exists? reuse if so) |
| card.part_of_it | Part of it |
| card.older_part_question | How much of {{extra}} was older debt? |
| card.older_debt_line | Older debt: {{amount}} |
| partner.old_version | {{name}} is on an older Budget Geek. Ask them to update so you both see the same numbers. |
| partner.your_partner | Your partner |
| tick.paid_on / tick.received_on | Paid on / Received on |
| month.changed_after_close | {{month}} changed after it closed: {{entry}} |
| skip.answered_confirm | You said {{name}} was already in your balance of {{date}}. Skip it anyway? |
| skip.keep / skip.skip | Keep it / Skip it |
| balance.answer_line | Already in this balance: {{answer}} |
| plan.next_income | Next income expected (optional) |
| plan.next_income_note | Only used for planning, never counted until it arrives. |
| plan.gap | Bills to {{date}} need {{amount}} more. Add income when you know it. |
| how.planning_period | No regular payday is set, so Budget Geek plans until {{date}}: one month ahead, or your expected income date if later. Every bill in that time is covered first. |
| home.short_by | Short {{amount}} by {{date}} |

Q-B and P-4 reuse "in_balance_question" and the D19 row strings.

## 13. Implementation order and files

1. **P-1** (calculators only): `tests/money/model.ts`, `model2.ts`, model-changes.md.
2. **P-14 test and the arithmetic doc:** `tests/regressionsRound3.test.mts` (new).
3. **P-12:** `src/services/migrations.ts` (§10.2 M3 (b) reading), `monthSummary.ts` (the rest in Due), both calculators.
4. **P-13:** `balanceMoment.ts` (sameDayReading: a Yes stands against a skip without `sameDayChanged`), the Plan skip action (`PlanScreen.tsx` and `useRecurring` saveTemplate callers), the balance entry screen's answer rows, both calculators, `toApp.ts`, `gen.ts` (skip-after-Yes, with and without reversal).
5. **P-2:**
   - `userData.ts` types (`actualDay`, `rv`);
   - the tick creation paths that stamp `rv: 3`;
   - `balanceMoment.moneyDayOf` and `monthSummary` month attribution (M(x));
   - `AddTransactionScreen` (Paid on / Received on for ticks);
   - `functions/applePay.js` (`actualDay` = localDate);
   - both calculators, `toApp.ts`, `gen.ts` (`actualDay` on ticks).
6. **P-4:** `correction.ts` (`openSameDayQuestionsOf` and the balance screens' row list, cap 3), `SameDayChoice` users (CatchUp, Setup, Update balance), both calculators (D19 extension), `gen.ts` answers.
7. **Duplicates:**
   - new `src/services/duplicates.ts` (detection, pure);
   - `recurring.billLinkOf` guard;
   - `entryQuestions.ts` and `utils/entryAlerts.ts` (one asker);
   - the `AddTransactionScreen` open effect;
   - `TransactionRow` marker;
   - `monthSummary` (pending income held), `explainToday` / How Today line;
   - both calculators (`markDuplicate`, `answerDuplicate`), `toApp.ts`, `gen.ts` (partner ticks plus typed repeats; typed plus Apple Pay same-day purchases).
8. **Q-B:** the Plan Received path to `withBalanceAnswer`; the `toApp.ts` answer pass-through.
9. **P-6:** `entryAlerts.askCardExcess` (third button), a small amount sheet on `CardScreen.tsx`, `creditCard.ts` (split), encryption fields in `userData.ts`, both calculators.
10. **P-5:**
    - `monthSummary.cashInHand` / `windowOf` (the no-payday branch with planEnd), Plan field, How Today text, `FirstNumber` / TodayScreen "Short by";
    - `firebase-database-rules.json` (`expectedIncomeOn`): **deploy is the user's**;
    - both calculators;
    - E79 and new example tests.
11. **P-8:** `rv` stamping in every entry write (`userData.ts` / `transactionService.ts` / outbox), detection in `sharedBudget.ts`, the Today line and Share budget line.
12. **Locales:** `src/locales/*.json` (English plus machine drafts, flagged), then `node scripts/verify-i18n-consistency.js`.

## 14. Test plan

**Regression tests** (`tests/regressionsRound3.test.mts`). Each one fails on the current code and passes after:
- #50469: Feb 29 stays open and is asked at the balance; answering Same counts the pay once.
- A typed income duplicate pending: B, L and A are unchanged. Different: it counts.
- Typed coffee plus an Apple Pay coffee on the same day, pending: both count. Same: one.
- Ten Apple Pay imports with the same merchant and amount: zero questions, ten purchases.
- Two typed identical purchases: no question.
- Q-B: the D7 answer is stored, and the default is inside.
- P-4: rows, cap 3, the defaults (late pay in question, bill still Due), and the answers.
- P-6: the split, C, and L.
- P-8: detection from an entry without `rv`.
- P-2: `actualDay` used; fallback inside versus not inside; existing ticks unchanged (no `rv`).
- P-12: the BHD table.
- P-13: #10750, both rows.
- P-5: the E79 table; a shortfall inside Π is not clamped.
- P-14: 88304.

**Properties and runs.**
- P2 (app equals both calculators) covers every new event type.
- P11 (D19 answers persist) is extended to P-4 rows, duplicate answers, and P-13 reversals.
- New **P12**: pending duplicate income never raises B, L or A.
- P4 (no shortfall hidden) is re-checked on irregular-income budgets with planEnd.
- P10 (D22) gains `actualDay` deletions.
- Six-checks C-4 is extended to duplicate answers and P-13 (dismiss never erases).
- Customer personas gain a partner who ticks, Apple Pay auto users, and irregular income with and without an expected date.
- Every new failure is saved under `tests/money/found/`.

## 15. Needs the user

1. **The database rules deploy for `expectedIncomeOn` (P-5).** Without it the expected date cannot be saved, and the app plans one month ahead. Everything else in this design needs no new rules.
2. **Nothing else blocks building.** These defaults were chosen and can be changed later without changing data:
   - an expected income date with no amount;
   - a planning period of one month minimum;
   - P-4 capped at 3 rows and 31 days;
   - duplicates asked only when the entry is opened;
   - the partner notice at most weekly.
