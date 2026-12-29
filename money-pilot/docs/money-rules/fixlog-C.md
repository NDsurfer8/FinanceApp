# Fix log: Track C (Update balance, Setup, corrections)

Files owned: src/services/correction.ts, src/hooks/useSaveBalance.ts, src/screens/CatchUpScreen.tsx, src/screens/SetupScreen.tsx.

This run resumed an earlier run that was cut off. That run's edits (commit 88d80a7) were reviewed and kept, after checks: each of MR-01, MR-06, MR-45 and MR-66 was run in strict mode against the pre-fix tree (e93047b, using the current regression files) and failed. Each now passes against the current tree.

| MR | Status | What changed | Proof (test, activated?) |
|---|---|---|---|
| MR-01 | fixed | correction.ts: `overdueOf` lists pay and bills due today, not only those from earlier days. `planCorrection` takes `notInBalance` (today's autopay or direct deposit the bank has not moved yet). `answersOf` turns the answers into ticks plus `notInBalance`. CatchUpScreen uses `answersOf`. useSaveBalance `saveBalance(balance, payments, notInBalance)` passes it through. | regressions1 "MR-01: …": fails on e93047b, passes now. Active (it was already active in 88d80a7). |
| MR-06 | fixed | correction.ts: new `setupTicksOf` ticks only items dated before today. `startsTicked` is the cautious starting answer: today's direct deposit is in the balance, today's autopay has not gone out yet, and a manual item has not happened yet. `isDueToday` and `isAutomatic` are new. SetupScreen ticks `setupTicksOf` and asks about items due today in a small checklist; it reuses the existing "Already paid or received any of these?" heading and the Update balance row style. | regressions1 "MR-06: …": fails on e93047b, passes now. Active (already active in 88d80a7). |
| MR-10 | fixed-partially (Update balance part fixed) | correction.ts `leftToSpend`: when pay is still to come and cash runs out before it, the deeper of the two shortfalls (month over vs short until payday) is shown. `until` is P (`today.waiting.until`). | regressions2 "MR-10": `plan.result` = −400 and `plan.until` = Dec 20 now pass. The test still fails on its `monthFigures(...).today` assertions (monthSummary, another track), so it stays **todo**. |
| MR-25 | fixed-partially (D7 logic built, not yet read by the month) | New src/services/balanceMoment.ts (written by the earlier run; re-exported by correction.ts): `isAfterBalance`, `countedBalances` and `balanceQuestionOf`. An entry made after a balance but dated an earlier day is ambiguous. Until it is answered, spending is not in the balance and income is. `inBalance: true` is absorbed by the correction. | regressions3 "MR-25": the unanswered half passes; the `inBalance: true` half fails until `summarizeMonth` applies `countedBalances` (NEEDS). In a scratch copy with that one-line change the test passes, and the full suite has no new failures. Stays **todo**. |
| MR-38 | fixed-partially (logic built, needs the read side) | balanceMoment.ts `countedBalances` keeps only the newest balance of each month (by createdAt, then id). correction.ts `planCorrection` still replaces every correction of the month, and useSaveBalance removes them all on save. | regressions5 "MR-38": fails now (2,300). It passes in the scratch copy once `summarizeMonth` applies `countedBalances`. Stays **todo**. |
| MR-45 | fixed | correction.ts: new `undoBalanceLine(plan)`. Below zero it gives `home.catch_up_undo_over` or `home.catch_up_undo_short` with a positive amount, never "back to 0 left". `planCorrection` returns `calculatedIsMonth`. CatchUpScreen uses it. | regressions5 "MR-45: …": fails on e93047b, passes now. Active (already active in 88d80a7). |
| MR-66 | fixed | correction.ts `leftToSpend`: `until` = `today.waiting.until` (the engine's P), falling back to `cash.payday`. Update balance and Today name the same date. | regressions8 "MR-66: …": fails on e93047b, passes now. **Activated in this run** (todo wrapper removed for this test only). |

## UI changes, and why

- **Update balance question** now reads "What's your available balance right now?" (all 10 locales, written by the earlier run). Per D7, pending card or debit payments are then already inside the figure.
- **Update balance list** now includes items due today, including autopay and direct deposit (D6). Each item starts at the cautious answer.
- **Setup's balance step** asks about items due today with the same small checklist (D6). Before, it ticked today's pay without asking (MR-06).
- **Undo line**: two new strings, `home.catch_up_undo_over` and `home.catch_up_undo_short`, in all 10 locales (MR-45; written by the earlier run).
- **Removed: the "Your bank should show" breakdown** on Update balance (earlier run; kept). Its first line was labelled with Spent's "Left this month", which D5 retires. Keeping it would put a second, differently defined number under that name. The grey placeholder still shows the app's balance. The keys `home.bank_should` and `home.card_not_paid` were removed from all locales; nothing else used them.

## Existing-test changes

- tests/corrections.test.mts "setup's bank step: pay due today …": updated for D6 and logged in test-changes.md.
- tests/creditCard.test.mts (MR-32) is the card track's change, not this track's. It is already logged in test-changes.md.

## Not done here (other tracks' files)

- `summarizeMonth` must read entries through `countedBalances` (MR-25, MR-38, D11 one correction a month).
- The D7 question "Was this already in the balance you gave on <date>?" belongs on the screens that save entries (Add, Quick add, receipt scan, Apple Pay import, partner entries), using `balanceQuestionOf`. No string has been added for it yet.
