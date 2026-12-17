# Fix log: integrator (stage I)

The integrator could edit any file under the rules. Nothing was committed or deployed, and no package was added or changed.

## 1. Regression tests (MR-01 … MR-72)

All 73 regression tests (MR-55 has two) are in `tests/regressions1..8.test.mts`. 72 are active and pass with `REGRESSION_STRICT=1`. MR-28 is the one left as todo, for the reason in §1.2.

### 1.1 Activated in this stage

Each failed with `REGRESSION_STRICT=1` before the change and passes after it. Only the todo wrapper was removed, and no expected value was changed.

| MR | Status | Change | Test |
|---|---|---|---|
| MR-16 | fixed | `savings.ts` re-exports `monthIsTracked` and `pastMonthResult` from `monthResult.ts` (stage S built them). | regressions2, switched on |
| MR-17 | fixed | Same re-export. Today's past-month panel (`useBudgetMonth`) now shows `pastMonthResult`, the figure Year and the export use, instead of totalIncome − totalExpenses (S NEEDS 4). | regressions2, switched on |
| MR-36 | fixed (needs the rules deploy) | `BudgetPlan.currency` is kept by `cleanPlan` and the sync. `savingsPlan.ts` exports `budgetCurrency`. Saving goes through `store.setCurrency` / `saveBudgetCurrency`, a separate step like `rolloverFrom`, so a database without the rule refuses it without holding up saving edits. The new `BudgetCurrencyLink` (renders nothing, mounted inside DataProvider) feeds the budget's currency to `CurrencyContext`. That context shows and rounds in `budgetCurrency(plan, phone)`, writes a change to the budget (relabel only), stops switching with the language once the budget has a currency, and gives an existing budget its owner's phone currency once. `firebase-database-rules.json` gains `budgetPlan/currency`, with an emulator test in `tests/rules/rules.emulator.mjs` (not run here: it needs the emulator). | regressions4, switched on |
| MR-37 | fixed | `summarizeMonth` adds each row in whole minor units, each rounded first. One older test changed: `tests/rollover.test.mts`; see test-changes.md. | regressions5, switched on |
| MR-60 | fixed | `DayFigures` carries `short` and `until` from `readingOn` (E4 NEEDS 1); CalendarScreen already read them. | regressions7, switched on |
| MR-61 | fixed | `monthSummary.ts` re-exports `planStillToPay` and `leftBeforeSaving` from `planFigures.ts`. | regressions7, switched on |
| MR-63 | fixed | Same re-export. | regressions7, switched on |

### 1.2 Left as todo: MR-28

- The test's D17 parts pass: `needsCardBalance` asks once, and an answered card balance is not asked again.
- Its last line expects L = 3,000. That treats November's 800 leftover as **savings**, which is the rule before D3.
- Under README §3/D3, with no monthly saving, the 800 is **rollover R**. Typing 4,000 then gives L = 3,800, and check M holds: B 4,000 = L 3,800 + C 200.
- Verified in a scratch copy:
  - with `setRolloverFrom(Infinity)` (a legacy budget, §10), the test passes exactly: L = 3,000;
  - with D3 from the start (a new budget, the test's own setting), L = 3,800.
- The test contradicts README D3 for a new budget, so it stays todo, as rule 1 requires. Its todo text says why.
- The D3 value is proven by a new permanent test in `tests/regressionsFound.test.mts`, "found (MR-28 under D3) …".
- **Decision for the owner:** keep the test as todo, or change its last line to 3,800.

## 2. NEEDS FROM OTHER TRACKS: what was resolved

| From | Item | Done |
|---|---|---|
| E2-1, S-2 | DB rules for `rolloverFrom` and `currency` | `firebase-database-rules.json` and two emulator tests. **Not deployed.** Until deployed, every budget stays on the legacy rule (§10) and the currency stays per phone. |
| E2-2 | Update balance with the split carry, U, and ticks naming their occurrence | `correction.ts`: `planCorrection` takes the split `Carried`. The bank's part is total + U (`inBankFromBefore`), and the figures get the split (R in L, savings never cash). `paymentsFor` writes `paidFor`. `useSaveBalance` passes `carryOf(…, plan, …)`. The card is held in Update balance's figures (E3-2). |
| E2-3, E2-9, E2-10 | Reset savings, Today's hint, carried-due rows | Already done by S and E3 (checked). |
| E2-4 | How Today labels and the in-bank path | Already done (checked). |
| E2-5 | budgetReminders / monthDays | Done by S and E4; monthDays now passes `later` and the split (checked). |
| E2-7, E3-3, E4-4, FW-3, G (framework), W-1, S-8 | Framework adapter (`tests/money/toApp.ts`) | Rewritten as §4 below. |
| E2-8 | Ticks of ended months dated today | W did it for `carriedDue`. Now **every** tick is dated the day it is confirmed and names its occurrence (`paidFor`). This was found by the framework (§5, earlyTickNextMonth). |
| E3-1, E4-5 | `useBudgetMonth` passes the card owed to `spendableToday`; Today is worked out with no income when there is rollover, a balance or a shortfall | Done. TodayScreen's "nothing yet" is now "no income, nothing short and nothing left". |
| E3-2 | Widget, Quick add toast, Update balance pass the card | Widget (`useTodayWidget` `card`) and Update balance done. The Quick add toast already passed it (E4). FirstNumber's `daysAhead` passes the card. |
| E3-5 | Horizon too short for weekly or biweekly pay with a large monthly bill | Owner's decision; see validation-report.md. |
| E3-6 | A bill settled lower as new money (MR-64's open half) | **Not done.** Recorded in reconciliation.md as partial. |
| E4-2 | Today's graph from `graphDays`, with the card per day; drawn whenever the month has a budget | Done in `TodayScreen`. |
| E4-3 | How Today "Moved to savings" row | Done (`how.moved_today`, an existing key). |
| FW-1 | model2 card "set" with D7 | Applied. The oracles agree on 3,000 scenarios (0 disagreements). |
| FW-2c | model2: an automatic item on a balance's own day | Applied (cautious: a deposit is in, a bill is not yet out). |
| FW-2 a, b, d, e, f | model2 errors on other seeds | Not applied. Not needed for the default seed; listed in validation-report.md. |
| G (screens), W-2 | Ticks under one key per occurrence (MR-18 write side) | `useBillPayment` saves with `key: tickIdOf(…)`. `userData.saveTransaction` writes at the entry's own key when it has one (outbox `key`, MR-49; tick key, D11). |
| S-5 | Filing by local month (MR-52) | `saveTransaction` files under `filedMonthOf(date)`. |
| W-3 | Apple Pay "ask" link carries the purchase day | `functions/applePay.js buildAskUrl` adds `day=YYYY-MM-DD`. MainApp passes it to Quick add, which dates the entry on it. **The functions change needs a deploy.** |
| W-4 | D7 for back-dated card payments | **Not done.** Applying it in `bankChangeOf` alone would absorb a card payment into the correction while B counts it apart, so it needs the card figure in the balance check first. Listed as a risk. |
| S-6, S-7, E2-6 | Optional (headline labels, check-in wording, DataContext rolloverFrom) | Not done. They are optional; the current paths give the same figures. |
| TZ | Templates' `startDate` still a moment; README §2.2 status text | README status lines updated. The template moment is listed as a risk. |
| RM, G | `awaitsConfirming` for income entered ahead | Not needed: `enteredAhead` derives it (W). Plan confirms it (S). |

## 3. App bugs found by the framework and fixed (new)

Each has a permanent test in `tests/regressionsFound.test.mts`. Twenty are replays of the shrunk scenario through its property, named after it. Five more are unit tests of the same fixes.

| # | Found as (shrunk) | Bug | Fix (file: function) |
|---|---|---|---|
| F1 | #2 P2 Rcv, #150 SaveNow, #60 B | Pay and bills dated before the first day of use were counted. Setup ticked them as received or paid today, and direct deposits before setup funded saving. | `correction.historyTicksFor` (Setup's ticks are marked `history`). `summarizeMonth` leaves history ticks and pre-use occurrences out of the month (`firstUseOf`, from entries only, MR-50). A balance being given counts as a use (`planCorrection` marker, including the balances it replaces). |
| F2 | found/P3_addThenDelete_balanceDeleted, #1 P3 | Deleting a balance also lost the one it replaced. | Earlier balances of a month are kept. Only the newest counts (`countedBalances`). `planCorrection` takes the earlier steps from the newest one only, and `useSaveBalance` no longer removes the old ones. |
| F3 | #90 P2 Due | Spending entered for a day in a later month was not in Due (README §3). | `summarizeMonth`: rows marked `aheadDue` for the month being lived. `cashInHand` leaves them to their own month. |
| F4 | #151 P2 Exp | A refund or take-out dated later counted at once. | `summarizeMonth`: it waits for its day when read as of `now`. |
| F5 | #117 P2 A | An unpaid bill of a month with no entries was not carried (D8). | `dueFromEarlier`: every month from the first day of use. |
| F6 | #12 P2 B | A partner's entry made before a balance but arriving after it was not asked about (D7). | `savedAt` (server time) is written by `saveTransaction` and kept on edits. `balanceMoment.cameAfter` and `arrivedAt` (today's spending and rolling) use it. There is a rule for `savedAt` in the DB rules. |
| F7 | #10 P2 R | An entry for an earlier month arriving after a pinned balance was absorbed by the pin. | `balanceMoment.notHeldSince`, `Carry.afterPin` and `carriedOf`. |
| F8 | #270 P2 Rcv, #195 Due | Partners' typed (linked) payments of one occurrence counted twice. | `oneTickPerOccurrence` takes linked payments too. A payment of the rest (`paidRest`, at most what is still to pay) still adds up. |
| F9 | #60 P2 DueBeforeP | A tick of another month's occurrence was dated on its due day. | `useBillPayment`: always dated today, with `paidFor`. |
| F10 | #90 P2 R | Set savings (D18) moved its difference out of L but not into R. | `monthFigures().rollover` includes this month's `savingsSet` moves. |
| F11 | #50 P2 LB | Legacy savings were not cash when read before the update month. | `carryOf` bridge. |
| F12 | #111 P2 SaveNow | SaveNow was not exposed (only SaveHeld). | `monthFigures().savingNow`. |
| F13 | #105 P2 A | A card payment dated a later day booked its older-balance line at once. | `summarizeMonth`: older-card lines wait for their day. |
| F14 | #50 P2 runOut | "Already overdrawn" was shown when only cash was below 0. | `cashInHand`: overdrawn when B < 0. |
| F15 | #37 P2 A | (From F1's marker) a direct deposit on the setup day was dropped from a later balance. | The marker includes the replaced balances. |
| F16 | #101 P2 C | An Apple Pay purchase that arrived after a same-day card payment was put after it. | `functions/applePay.js` stores `purchasedAt`. `creditCard.baseKey` places the purchase there. |
| F17 | #1 P2 Due | Apple Pay imports were never linked to bills (D10). | `entryQuestions.importsToLink` and `isUnlinkedImport`. The new `ImportLinker` (renders nothing) links an exact fit when it comes. AddTransactionScreen asks "Is this Rent for December?" when an unlinked import is opened. |
| F18 | found/P6_partner_partnerOrder | A partner's purchase that arrived after a balance counted differently from the same purchase typed then. | `arrivedAt` in the day figures. |
| F19 | found/P2_L_d7 | An entry typed on a later day for the balance's own day was not asked about. | `isAfterBalance`. |
| F20 | #634 P2 Exp (5,000-scenario run) | A paycheck typed two weeks before the next occurrence of the same item was linked to it automatically as early pay. | `findBillMatches`: pay is early only within `EARLY_DAYS` (7) of its day, also in its own month (MR-30's fix: "treat it as early pay only within a few days of that payday"). |

## 4. Framework changes

### Adapter (`tests/money/toApp.ts`)

The adapter now saves entries the way the screens do:
- D10 linking for typed entries, receipts, Quick add and Apple Pay (including opening an import);
- ticks with `paidFor`, dated today;
- the D7 answer (`inBalance`) and the D15 answer (`cardExcess`);
- the `amountVaries` template field;
- D18 `savingsSetEntry`;
- Plan's confirm of income entered ahead;
- an Apple Pay purchase sent again is added once;
- Setup mirrors `SetupScreen.balanceAnswers` (history ticks, D6 answers), and D6 answers are passed on Update balance;
- `savedAt` is stamped, and a partner's made-at is never after its entry;
- Apple Pay `purchasedAt`;
- a circle already ticked by the other partner adds nothing;
- `setRolloverFrom` per scenario;
- earlier balances are kept.

It reads the canonical figures:
- R, S, U, LB, SaveNow, SaveHeld, A and most from `monthFigures()`;
- Rcv from `monthMoney`;
- B from Update balance with the split carry;
- Today and the graph exactly as `TodayScreen` now draws them (`graphDays` with the card per day).

`APP_NO_FEATURE` is down to `tickConflictIs` (no D11 question exists) and `datedMove` (the jar has no date).

### Properties (`tests/money/properties.ts`)

- P3 card-payment probe: D15. The excess lowers L.
- P3 short-day check: "the deeper of Short and over-by", README §4.2.
- P7: every day equals entering the spend, README §5.5.

All are logged in test-changes.md.

### Models (README-based, both oracles kept in step)

| Change | README basis | Hand check |
|---|---|---|
| model.ts and model2.ts: an ended legacy month counts a bill left unpaid as spent there, and D8 applies from rolloverFrom on | §10 "keep the legacy rule", "every existing Savings figure stays exactly as the user sees it now"; ruling: legacy v "as the app counted them before" | seed 20261216 #50: opening 351.82 on Oct 26, Electric 164.25 due Oct 30 never ticked, update in December, read Nov 1. The app before the update showed savings 187.57 and nothing owed; §10 keeps that. |
| model.ts and model2.ts: an ended legacy month with nothing entered or ticked adds nothing (its automatic items included) | same | seed 20261216 #36: set up Dec 31 with ¥350,289, biweekly direct deposit, nothing entered in January, update in February. The app before the update had January untracked, so savings stay ¥350,289. |
| model2.ts: card set D7 (FW NEEDS 1); automatic items on a balance's own day (FW NEEDS 2c) | ruling "card set and D7"; D6/D7 cautious reading | FW's hand checks (#692, #1290, #2574); model.ts already did this |

Oracle comparison: 0 disagreements at 500 (the npm-test count) and at 3,000 (seed 20261216).

## 5. Interpretation points left open

Each is explained in validation-report.md; none is a code defect on either side:
- D6/D7 for pay due on the balance's own day and ticked after it (the app counts it as new money; the model treats it as ambiguous);
- D15 with a refund already on the card (the active MR-33 test against the model's owed = max(C, 0));
- D7 money date of a late tick after a balance (R against L split only);
- the legacy bridge and jar moves (§10);
- a card payment back-dated before purchases entered earlier.

## 6. UI changes, and why

- **Today:**
  - a number with no income when there is rollover, a balance or a shortfall (D3, §4.2);
  - the graph from `graphDays`, including short and over days (§5.5, P7);
  - the card held (MR-69).
- **How Today:** the "Moved to savings" row (MR-44, E4).
- **Update balance:** figures with the split carry, U and the card (D3, D14, MR-69).
- **Currency:** follows the budget (MR-36).
- **Apple Pay:** an import is linked to a bill, or asked about when it is opened (D10); a notification opened later keeps the purchase day.
- **Past month on Today:** the month's result (MR-17).
- No new screens and **no new strings**. All rows use existing keys, so there are no new translations.

## 7. Older-test changes

Five rows were added to test-changes.md:
- `tests/rollover.test.mts` (MR-37);
- `tests/corrections.test.mts` (setup history ruling);
- `functions/test/applePay.test.js` (`purchasedAt`);
- P3 and P7 in `tests/money/properties.ts`.

## 8. Verification at the end

- `npx tsc --noEmit` is clean.
- `npm test`: 789 tests, 721 pass, 0 fail, 68 todo. The todos are:
  - MR-28;
  - 62 saved framework failures still open (the 60 new ones from the 5,000 run, plus 2 older);
  - 5 property summaries.
- `node scripts/verify-i18n-consistency.js`: 10 locales in sync.
- `cd functions && npm test`: 50 of 50 pass.
- Regression tests with `REGRESSION_STRICT=1`: 72 of 73 pass; MR-28 is the todo.
- `tests/regressionsFound.test.mts`: 26 of 26 pass.
- `tests/moneyModel.test.mts`: 69 of 69 pass.
- Oracles: 0 disagreements at 500 and at 3,000.

**Property runs** (seed 20261216, `MONEY_SCENARIOS=100000` plus 10,000 in Auckland):

| Property | Pass | Fail | Skip |
|---|---|---|---|
| P1 | 110,000 | 0 | 0 |
| P2 | 62,685 | 47,315 | 0 |
| P3 | 105,443 | 4,557 | 0 |
| P4 | 70,901 | 750 | 38,349 |
| P5 | 107,082 | 2,918 | 0 |
| P6 | 108,361 | 11 | 1,628 |
| P7 | 110,000 | 0 | 0 |
| P8 | 97,477 | 12,523 | 0 |

- Wall time was 35,940 s + 782 s, about 3 h 40 min of it active; the machine slept part of the time. Details are in validation-report.md §4.
- The remaining failures fall into the classes in validation-report.md §5.
