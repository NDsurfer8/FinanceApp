# Round 3, Part C (2026-12-21): duplicates (Q-A, P-3, P-7), Q-B, P-6, P-8, P-13 "Change answer"

[← Money rules](README.md) · decisions: [decisions-needed.md](decisions-needed.md) · design: [round3-design.md](round3-design.md)

Built in the app and both reference calculators (model-changes r3-10 to r3-13). Nothing committed or deployed. **P-4 is not built in this part** (see "Not built").

## What changed

**One duplicate experience (Q-A, P-3, P-7; design §1).**
- `src/services/recurring.ts` `settledMatchOf` (new): a typed or imported entry that fits an occurrence already settled (name, the scheduled or the first payment's amount, D10's window). Not when an open occurrence due by the entry's day fits (late pay, an unpaid bill: owed, D10 links it), nor when a later open one is nearer the entry's day. A balance screen's "Yes" tick (sameDayTick) leaves the occurrence open, as D10 reads it.
- `billLinkOf` guard: such an entry is never linked on its own to another occurrence (#50469: Feb 29 stays open and is asked at its balance). It returns `dup`.
- `src/services/duplicates.ts` (new): `duplicateFieldsOf` (marks `dupOf`, `dupKind` "tick" | "applePay" at save; kind applePay = a typed purchase with the amount and day of an Apple Pay purchase whose merchant it names), `isPendingDuplicate`, `isHeldDuplicate`, `countedEntries` (a held duplicate is read as 0 in every figure; the stored entry is untouched), `withDuplicateAnswer`, `duplicateQuestionOf`.
- Never a question: two Apple Pay imports (ten purchases → zero markers), two typed entries alike. Nothing is merged without "Same one".
- Pending: spending counts in full; income is held (never raises B, L or A). "Same one": kind tick by the other person → a payment of that occurrence (D11); by the same person → the same money (their first record stands, this one counts nothing); kind applePay → counted with the Apple Pay purchase. "Different": an ordinary entry (`notDupOf`), D10 runs again.
- `countedEntries` is applied where the figures read entries: monthSummary (summarizeMonth, monthFigures), correction (openSameDayQuestionsOf), savings (carryOf, carryFromHistory, savingsJar), monthDays (dayReader), creditCard (cardEvents).
- Screens: QuickAddScreen and AddTransactionScreen save the marker (no question while saving); AddTransactionScreen asks once when the entry is opened (utils/entryAlerts `askDuplicate`: Same one / Different; dismissing stores nothing); TransactionRow shows "Possible duplicate" with the existing dot, and "Counted with the Apple Pay purchase".

**Q-B (design §2).** PlanScreen "Received" on income entered ahead, when a balance was given since it was entered for a day on or after its day: D7's existing question ("Was it already in the balance you gave on …?"). Yes or not answered: inside (the bank does not rise; it keeps its day). No: arrived today, after the balance. Saved: `inBalance`, `confirmedAt`. `balanceMoment.insideOf` honors an answer given at a confirmation after the balance. Adapter: the D7 answer naming the confirmIncome event is now saved on the income entry (it was dropped).

**P-6 (design §4).** The D21 alert gains "Part of it" (iOS: one amount field, the system prompt). Stored `cardExcess: "split"`, `cardOlderPart` (encrypted like `amount`: encryption.ts field lists). creditCard.runCard: that part (never more than the extra) is older card balance paid; the rest a credit.

**P-8 (design §5).** Every entry saved or updated carries `rv: 3` (userData.saveTransaction / updateTransaction). `src/services/partnerVersion.ts`: a partner whose newest entry after rolloverFrom has no `rv` is on an older app. Today shows one toast, at most once a week. No database rule change (transactions accept extra plain fields).

**P-13 "Change answer" (design §9).** Update balance (CatchUpScreen) lists the answers of this month's newest balance: "Rent: Already in this balance: Yes · Change". Change is the explicit reversal either way: `balanceMoment.withChangedSameDayAnswer` (stores the newest answer and `sameDayChanged`), `answeredRowsOf` (the migration's v1 records are not listed).

## Not built (remaining)
- **P-4** (late pay and overdue bills at a balance, ≤ 3 rows): needs the D19 extension in the app (correction.openSameDayQuestionsOf, the balance screens' rows), both models, and generator answers. Its default changes late pay for every budget with late pay at a balance, so it is its own step, with its own sample.
- The P-8 permanent line on Share budget; the P-6 "Older debt: X · Change" line on the payment's screen; How Today's "Held: X may be a duplicate" line; Q-B for a pay occurrence ticked early (the income-entered-ahead case is built).
- The generator does not yet emit answerDuplicate or cardExcessIs "split": both are covered by hand-worked tests (app = model.ts = model2.ts), not by the big runs.

## Translations
Machine-drafted, **unreviewed**, in the nine non-English locales: `common.change`, `dup.*` (marker, question_tick, state_paid, state_received, by_partner, question_apple_pay, same, different, counted_with), `card.part_of_it`, `card.older_part_question`, `partner.old_version`, `partner.your_partner`, `balance.answer_line`.

## Checks on the tree after Part C (2026-12-21)
- `npx tsc --noEmit`: clean. `npm test`: 1,188 tests, 1,139 pass, 0 fail, 0 skipped, 49 todo (before Part C: 1,179 / 1,127 / 0 / 0 / 52).
- Strict: regression files 8 failing (before 9; all todo-marked); found/ 357 replayed, 32 open (before 34), 325 locked (P2_P_d11TypedForSettled-t3, P8_verdict@most_applePayReimport added).
- i18n in sync; functions 50/50; rules emulator 28/28; models 0 field disagreements in 500 scenarios (6,992 check moments).
- Sample (seed 20261216, 2,000 New York + 200 Auckland; failing budgets / failed checks), before → after: P1 0/0 → 0/0; P2 350/8,463 → 341/8,274; P3 306/772 → 306/772; P4 0 → 0; P5 7/30 → 6/28; P6 0 → 0; P7 52/57 → 52/57; P8 71/81 → 68/76; P9 49/91 → 48/89; P10 44/138 → 43/134; P11 0 → 0. No property worse.
- Two detection readings settled while checking the sample (recurring.settledMatchOf): an open occurrence due by the entry's day always wins (late pay, #187); with a later open occurrence, only the occurrence due on the entry's own day makes a possible duplicate (a weekly bill paid ahead, #1818). The partner's phone offers Plan's circle for the scheduled amount, so such a tick is never a possible duplicate (both models, #518).
