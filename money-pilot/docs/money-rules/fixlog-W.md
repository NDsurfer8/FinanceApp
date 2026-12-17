# Fix log: stage W (questions asked when an entry is saved: D7, D10, D15, Apple Pay twice)

Files changed (all owned by this stage):
- `src/screens/AddTransactionScreen.tsx`
- `src/screens/QuickAddScreen.tsx`. Only the save path and the paid-with display changed; the "left today" toast and its spendableToday call are untouched.
- `src/screens/CardScreen.tsx`. Question UI only: the D15 Alert now goes through the shared helper, with the same strings and behaviour.
- `src/services/recurring.ts`. Matching helpers only.
- `src/hooks/useBillPayment.ts`
- `functions/applePay.js` and `functions/test/applePay.test.js`

New files, used only by this stage's screens:
- `src/services/entryQuestions.ts`: pure functions, testable.
- `src/utils/entryAlerts.ts`: the Alerts.
- `tests/entryQuestions.test.mts`: 12 tests.

No change was needed in `src/screens/ApplePayScreen.tsx`, `src/services/applePay.ts` or `src/services/sharedBudget.ts`. See "Partner entries" below for why.

## Regression tests

None of the regression tests still marked todo belongs to this stage. In strict mode the remaining failures are MR-16, 17, 20, 21, 28, 35, 36, 37, 40, 42, 44, 49, 52, 55 (export), 59, 60, 61, 63, 65, 69 and 72. They are in Year, export, How Today, the graph, Afford, the currency, the outbox, reminders and the card cash term, and MR-28 is the D3 dispute E2 raised. So nothing was activated in this stage.

The MRs whose read side earlier tracks fixed (MR-07, 08, 18, 25, 29, 30, 31, 53) still pass in strict mode after this stage's changes. This stage builds the entry side they depended on.

| MR / rule | Status | What changed (file:function) | Proof |
|---|---|---|---|
| D10 (MR-07, MR-08, MR-30, MR-31 screen side) | fixed | recurring.ts: `billLinkOf`, `linkFieldsOf` and `occurrenceDateOf` (new). `findBillMatches` no longer offers last month's bill when it is dated before the budget's first day of use, because §3 calls that history. entryQuestions.ts: `billLinkFor` and `linkFields`. AddTransactionScreen and QuickAddScreen (typed, Quick add, receipt scan, Apple Pay "ask" link): an entry is linked with no question only when exactly one open occurrence fits on name, amount and date. Otherwise each candidate is asked "Is this Rent for December?" in turn, oldest bill first. A linked entry is saved with `recurringTransactionId` + `paidFor` (+ `occurrenceKey` for items that repeat by days) and **keeps its own date**. Before, an early payment was moved to the due date (MR-30), an `ask` result was linked silently (MR-08, MR-31), and matching saw only the entry's own month (MR-07). Refunds are never matched. | entryQuestions.test.mts, 6 D10 tests |
| D10 "amount varies" | fixed (toggle added; it did not exist) | AddTransactionScreen: an "Amount varies" switch for repeating bills, under Autopay. It is saved as `amountVaries: true` on new templates (new item, one-off made repeating, rhythm change) and as true or null on edits. occurrencesForMonth already left the rest of a partial payment due unless this flag is set. | entryQuestions.test.mts "the name with another amount…" (the rest is due; a bill with the flag is settled) |
| D7 | fixed (entry side) | entryQuestions.ts: `withBalanceAnswer` (uses balanceMoment.balanceQuestionOf). It asks once and saves `inBalance`; a dismissed question saves nothing, so the cautious reading holds. Asked in: AddTransactionScreen new entries; QuickAddScreen (typed, receipt scan, Apple Pay "ask"); useBillPayment ticks (a bill or pay due before the balance, ticked after it); and AddTransactionScreen **on opening** an entry whose question is still open. That covers a delayed Apple Pay import (opened from its "check this" dot), a partner's entry that synced after the balance, and a question dismissed earlier. The answer is written at once and kept if the edit is then saved. | entryQuestions.test.mts, 4 D7 tests (yes, no, dismissed, asked once; nothing asked when it does not apply; delayed Apple Pay import; a tick) |
| D15 | fixed (already asked on CardScreen by track K; now also on the other card-payment paths) | entryQuestions.ts: `withCardExcessAnswer`; utils/entryAlerts.ts: `askCardExcess`. CardScreen uses them, with the same strings and behaviour. AddTransactionScreen and QuickAddScreen now ask the same question when a "Credit Card" payment is saved as a card payment above what was owed. Before, those paths only showed the "update your balance" toast. | entryQuestions.test.mts "D15: …" (credit stays on the card, older clears it, dismissed stores nothing, asked once, not asked when not above) |
| Apple Pay imported twice counts once | fixed | functions/applePay.js: `purchaseMoment` (new) reads the purchase's own time `at`. `dedupeKey(…, at)` includes it, so the same purchase sent again at any later time is the same one; its key is kept 31 days (`SAME_TIMED_PURCHASE_MS`). Without `at`, the 120 s window stays as before. The key is now **claimed atomically** (`transaction`) before the add, so two sends arriving together (the shortcut retrying) can no longer both add. If the add fails, the claim is given back. `isRepeat` (new). | functions/test: 4 new tests. "…counts once, however late" and "…sent twice at once is added once" **fail with HEAD's applePay.js** (checked in a scratch copy) and pass now. |
| MR-18 (write side) | partly | useBillPayment ticks now carry `paidFor`, so partners' ticks of one occurrence group by the occurrence the read side (`oneTickPerOccurrence`) uses. Saving under a fixed `tickIdOf` key is **not done**: `userData.saveTransaction` always uses push(). | read side already active (regressions2 MR-18) |
| D8 ticks (E2 NEEDS 8) | fixed | useBillPayment: a tick of an ended month's bill still owed (`carriedDue`) is dated today, with `scheduledFor` and `paidFor`, so D7 applies after a balance. The slot (find or untick) is by the named occurrence, not the tick's own month. | entryQuestions.test.mts "a tick of last month's bill still owed…" |
| MR-53 (AddTransactionScreen part) | fixed | The "change later ones too?" check compares `toCents` values (the currency's own unit) instead of a fixed 0.005. | regressions6 MR-53 (already active) |
| MR-67 confirm UI | not needed here | One-off income entered ahead is confirmed on Plan (`PlanScreen.confirmIncome`), a working-tree change by another track. `enteredAhead` derives the waiting state from `createdAt`, so the add screens do not need to save `awaitsConfirming`. | — |

## Partner entries (sharedBudget.ts)

There is no incoming-entry hook in sharedBudget.ts. Partner entries arrive through the live watcher (liveBudget.ts / liveMerge.ts), which is not this stage's file. Partners save through the same Add and Quick add screens, so each is asked on their own phone at save time if the balance is already known there. One that reaches the budget after a balance it did not know about keeps the cautious reading, which countedBalances applies with no answer. It is asked about when anyone opens it.

## UI changes and why

- **D10:** one Alert, "Is this {{name}} for {{month}}?" [No] [Yes], with the entry ("Rent · $600.00") as its message. It is shown only when the match is not certain.
- **D7:** one Alert, "Was this already in the balance you gave on {{date}}?" [No] [Yes], with the entry as its message.
- **D15:** the existing card question, now also on Add and Quick add card payments.
- **Bill editor:** one switch, "Amount varies", for repeating bills only.
- No new screens.

## Translations

New keys in all 10 locales:
- `common.yes`, `common.no`
- `home.in_balance_question`, `home.is_this_bill`
- `add_transaction.amount_varies`

`node scripts/verify-i18n-consistency.js`: in sync (919 keys). The non-English strings are **unreviewed**.

## Old-test changes

None. No existing expectation changed, so test-changes.md has no new rows.

## Verification

- `npx tsc --noEmit`: clean.
- `npm test`: 686 tests, 567 pass, 0 fail, 119 todo.
- functions: 50 pass.
- Strict regressions: only the other tracks' todos listed above fail.
- Framework (`MONEY_SCENARIOS=300`): P1 and P6 pass. P2, P3, P4, P5, P7 and P8 fail on 320, 327, 14, 35, 193 and 246 scenarios, the same as after E2 (P8 was 247). The adapter mimics the screens, so it does not see the questions yet (NEEDS 1).

## NEEDS FROM OTHER TRACKS

1. **Framework (tests/money/toApp.ts, FW).** Save entries the way the screens now do.
   - Typed, Quick add and receipt entries go through `billLinkFor`, answering yes when the event is for that occurrence, and save `linkFields`, keeping their own date. Today toApp still uses findBillMatch/findEarlyBillMatch and moves early payments to the due day. This should clear `P2_A_unlinkedPayment` (MR-08 in moneyFound).
   - Ticks carry `paidFor`. A `carriedDue` tick is dated today.
   - `wasInBalance` → `inBalance` on the entry.
   - `cardExcessIs` → `cardExcess` ("older" / "credit") on the payment.
   - Bills with `amountVaries` → the template field.
   - `reimport` of an Apple Pay purchase carrying its `at` counts once at any delay. The adapter's "later it is added again" comment no longer holds.
   - Remove these from APP_NO_FEATURE.
2. **userData.ts (owner of saveTransaction).** A way to save under a given id, `set` at `transactions/<month>/<tickIdOf(...)>`, so two phones ticking one occurrence write one record (MR-18 write side). The read side already counts them once.
3. **MainApp.tsx (deep links) + functions/applePay.js buildAskUrl.** The Apple Pay "ask" link carries no purchase day, so a notification tapped days later is dated today in Quick add. Pass `&day=YYYY-MM-DD` (from localNoon) and have MainApp hand it to Quick add as the date. This stage could add it to the URL, but nothing in the app would read it.
4. **balanceMoment.ts (track C).** A card payment from the bank (`type: "card"`, `cardAction: "paid"`) dated before a balance and entered after it is not asked about: `bankChangeOf` gives 0 for card entries. Add/Quick add can date a card payment earlier. Consider −amount for `cardAction === "paid"`.
5. **Firebase rules.** None needed. `inBalance`, `paidFor`, `scheduledFor` and `cardExcess` pass the transactions `$other` rule, and recurring items have no `$other` restriction (`amountVaries`).
6. **functions deploy.** The import change takes effect only once functions are deployed (not done here).

## Risks

- **More questions.** Entries that used to be linked silently on a weak match (a partial amount, no name) are now asked about. Several candidates (an unpaid bill from last month and this month's) can mean up to three Alerts in a row. Dismissing any question stops the series and leaves an ordinary entry.
- **History rule in matching.** Last month's bill is offered only from the budget's first day of use: the earliest `createdAt`/`date` of any entry. A budget whose oldest entries were deleted could miss a genuine late payment, which is then asked about or saved as an ordinary entry.
- **Edit-mode D7 on opening.** Any entry with an open question asks once when opened, including old entries made after a balance but dated before it. That is the rule ("until answered"), but users may see the question on entries they made before this release.
- **`amountVaries` applies to the whole item**, past months included. Turning it on settles any partly paid occurrence in full. Turning it off brings back the rest due, for payments saved with `paidFor`.
- **Apple Pay keys.** A purchase sent with the same `at`, merchant, amount and card is "asked" for 31 days. Two real purchases with an identical timestamp would also be asked about, never dropped silently. Keys from before the deploy have no `at` part, so a retry that spans the deploy could be added once more.
