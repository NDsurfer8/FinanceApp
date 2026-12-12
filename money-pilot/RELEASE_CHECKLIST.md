# Release verification checklist

For the release after the version currently in App Store review. Nothing here
is to be deployed, and the build in review is not to be changed, without the
owner's approval.

## 1. Before building

- [ ] `npx tsc --noEmit` is clean.
- [ ] `npm test` passes (all app tests).
- [ ] `cd functions && node --test test/` passes.
- [ ] `npm run test:rules` passes (needs Java 21 and the Firebase emulator).
- [ ] `node scripts/verify-i18n-consistency.js` reports all languages in sync.
- [ ] `npx expo export --platform ios` builds.
- [ ] Translations added in this release reviewed by a speaker of each
      language (they were written without one; see section 6).

## 2. Deploy order (owner's approval required for each)

1. [ ] **Database rules** — `firebase deploy --only database`.
       Required *before* the new build reaches anyone: credit card entries
       (`type: "card"`, `cardAction: paid | set | due`, `dueDay`,
       `cardCredit`) are refused by the rules now live.
2. [ ] **Functions** — `firebase deploy --only functions`, if not already
       done since the Quick Add changes.
3. [ ] **New store build** — the widget's "Afford it?" button needs a build;
       an `eas update` alone does not change the widget.
4. [ ] Only after Apple approves the version in review: submit the new build.
       Do not publish an `eas update` to the `production` channel while a
       build is in review.

## 3. Money rules to confirm on a device

Each with a fresh test account and invented numbers.

- [ ] **No history, no balance given**: pay on the 15th, rent on the 1st.
      On the 5th the card says short until the 15th, with the hint to update
      the balance. Update the balance: the hint goes, the number is right.
- [ ] **Recorded history**: after a tracked month with money left over, the
      next month's rent before payday is covered (not shown as short).
- [ ] **Late pay**: tick a paycheck two days after its day. It counts from
      the tick; the Income list shows it as received.
- [ ] **Early pay**: tick a paycheck a day early: the "are you sure" prompt,
      then it counts from that day.
- [ ] **Can I afford it?**: a price that fits today; one that fits spread
      over the coming days; one that does not (shows the most that fits);
      the day before payday with little in hand says no.
- [ ] **Savings behind**: after a month that overspent, the new month's
      "this month" figure is lower by that much, with a "Left over from
      earlier months" minus line; it never shows more than the bank holds.
- [ ] **Balance kept**: Update balance, then tick last month's paycheck
      late: today's number does not change.
- [ ] **Update balance**: an overdue bill marked "paid already" and a late
      paycheck marked "received" are not counted twice; the overdrawn "−"
      button; the result matches the card after saving; Reset.
- [ ] **Widget** (small and medium): same number as the card; "Afford it?"
      and Quick add buttons open the right screens; late pay shows a date
      not in the past.

## 4. Credit card on a device

- [ ] A purchase marked Credit: the "Credit card" row appears in Bills.
- [ ] Pay the card in full, then in part: owed goes down; nothing new on
      the Expenses tab; Undo from the toast.
- [ ] Refund to the card (Income → Refund → Credit): owed goes down; the
      refund shows on the Expenses tab as money back; not in Income.
- [ ] Refund after paying the card in full: the row shows a credit.
- [ ] Interest or fee: added to owed and to spending.
- [ ] Correct what I owe; edit and delete a payment from the history, Undo.
- [ ] Due day: set the 25th; the row shows "Due …25".
- [ ] Enter "Credit card" spending paid by Debit: saved as a card payment
      (toast), not as spending.
- [ ] Pay a bill that is set to Credit by entering it by hand: it is saved
      as Credit unless Debit is picked.
- [ ] Update balance with money owed on the card: the owed line is taken
      off; no correction when the bank balance is typed exactly.
- [ ] A partner on the shared budget sees the same owed amount.
- [ ] In Spanish (or any language but English): a "Tarjeta de Crédito"
      expense paid by Debit is saved as a card payment, not spending.
- [ ] Correct what I owe → "Credit on card": the row shows a credit, and
      the history line says so.
- [ ] Offline: pay the card from the card screen, close the app, reopen
      online: the payment is there once.
- [ ] Entering a bill set to Credit by hand: the switch shows Credit before
      anything is tapped; tapping Debit saves it as Debit.
- [ ] Edit an old refund saved in another language: it stays a refund.
- [ ] The due date shows next month's day once this month's has passed.

## 5. Appearance and platforms

- [ ] Light, dark and Glass themes: Budget, Expenses, Year, Quick add,
      Add/Edit, Update balance, Can I afford it, Credit card screens.
- [ ] Smallest and largest supported iPhones.
- [ ] Largest accessibility text size on the same screens.
- [ ] One long language (German) and Arabic (right to left).
- [ ] Currencies: USD, EUR (symbol after in German), JPY (no decimals),
      KWD (three decimals): amounts typed, totals, the widget.
- [ ] Reminders: bill due, daily budget, weekly check, payday check-in;
      in another language and currency; after changing currency.
- [ ] Offline: add an entry, close the app, reopen online: it is saved once.

## 6. Not yet tested on a physical device

Everything in this release was checked by automated tests and code review
only. None of the following has been seen on a phone:

- Every screen change since the last device test: Budget card buttons, the
  balance hint, the Credit card row and screen (history, due day, fees),
  refunds on the Expenses tab, Update balance's "paid or received already"
  list and "−" button, the Can I afford it screen, Income "Arrives in N
  days", the review list's "Just once" chip.
- The widget's "Afford it?" button and its link into the app.
- Notification wording in all languages, and amounts in non-dollar
  currencies.
- Currency minor units on screen (yen, won, dinars), and the symbol
  position in amount fields.
- Offline saving through the outbox for entries from the Add screen and
  the card screen.
- The owed / credit switch on "Correct what I owe".
- Hermes (the phone's JavaScript engine) behaviour of `Intl` formatting;
  tests run in Node.
- Android, entirely.

## 7. What the automated tests use

- App tests (`tests/*.test.mts`) run the real calculation code with
  hand-made data. Phone storage is replaced by an in-memory stand-in
  (`tests/stubs/async-storage.mjs`). No screens are rendered.
- Server tests (`functions/test/`) use a stand-in for the AI model.
- Quick Add's understanding was checked against the real model only with
  `functions/eval/run.js`, run by the owner; it is not part of the tests.
- Database rules tests run against the local Firebase emulator, never the
  live database.
