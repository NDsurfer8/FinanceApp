# Before release: what you must configure, deploy or verify yourself

Final version of 2026-12-24, written after the frozen-version validation. Claude has done none of these steps: it does not commit, deploy or change consoles.

## 0. What was validated
- **App code fingerprint:** `c15c3d7770ca2527a50217dadf24c617d0d4b2a4b11ce62d1ea866829d91e9db`. This is the it5 freeze, git 37643dc and 0a110c5. The full run used this version: npm test, the six checks, both calculators, 1,300 customers, and 210,000 budgets in 4 time zones.
- **Final folder fingerprint:** `323e12fe0ebe33c8cae07ee2d25ed7d52a78e04ed5b905b16cbbc2f9be681d13`. After the full run, the independent audit found two bugs, both about a pay typed in again. Fixing them changed three app files: `duplicates.ts`, `recurring.ts` and `AddTransactionScreen.tsx`. The calculators, tests and docs also changed (r3-46 to r3-51, R3-PAY-4 to R3-PAY-6). This folder passed the fast set: tsc, npm test (1,231 pass, 0 fail), the six checks on 8,000 scenarios, both calculators on 20,000 scenarios, and 200 customers. Every count matches the run before the fixes, apart from the fixed cases.
- The 210,000-budget runs used it5, so they do not cover the three files changed after them. Under the agreed routine those runs are optional; run them only if you want that extra cover.
- **Routine for later releases:** run the fast set, which takes about 45 minutes, plus a customer sample. Run the big runs only after major changes to the money logic.

## 1. Code and build
- [ ] Commit the working tree in one commit, which holds the 6 calculator, test and doc files and `check-by-hand.md`. Put both fingerprints above in the commit message.
- [ ] Make a fresh native build (EAS) for TestFlight. The simulator build predates the rename, so its widget still says "Hang Loose".
- [ ] eas.json: the development profile's `ios.simulator` is `false`. Set it to `true` only for simulator dev builds. Production builds are not affected.
- [ ] Leave the version under App Store review alone until you decide to replace it.

## 2. Firebase
- [ ] Run the rules emulator tests first: `FIREBASE_EMULATORS_PATH=<a writable folder> PATH=/opt/homebrew/opt/openjdk@21/bin:$PATH npm run test:rules`.
- [ ] **Deploy the database rules** (`firebase deploy --only database`). This adds the changed-answer record (`sameDayChanged`, P-13), the expected next-income date (`expectedIncomeOn`, P-5) and the `lateAsked` check. Until you deploy, the app's attempts to save these are refused, and it falls back to a safe result.
- [ ] Deploy the Apple Pay Cloud Functions (`functions/`).
- [ ] Finish the rename: the name on the OAuth consent screen, the Firebase public-facing project name, and the email sender name.

## 3. App Store and RevenueCat
- [ ] App Privacy label: add **Purchase History**.
- [ ] Paywall badge: "Save 19%" is wrong. $69.99 a year against $9.99 × 12 = $119.88 is a **42%** saving. Prices and offerings stay as they are unless you decide otherwise.
- [ ] Release notes: ask people who share a budget to update both phones. Once a budget has been updated, the old app (1.1.1) can no longer save plan changes to it (P-8). The new app shows the partner a notice.

## 4. Translations (machine-drafted, unreviewed, in all 9 non-English languages)
- [ ] `skip.answered_confirm`, `skip.keep`, `skip.skip`, `tick.paid_on`, `tick.received_on`
- [ ] `plan.next_income`, `plan.next_income_note`, `plan.gap`, `how.planning_period`, `home.short_by`
- [ ] `common.change`, `dup.marker`, `dup.question_tick`, `dup.question_apple_pay`, `dup.state_paid`, `dup.state_received`, `dup.by_partner`, `dup.same`, `dup.different`, `dup.counted_with`, `dup.held`
- [ ] `card.part_of_it`, `card.answer_older`, `card.answer_credit`, `partner.old_version`, `partner.your_partner`, `balance.answer_line`, `update.in_balance_question`, `update.check_line`
- [ ] Round 4: `plan.not_received`, `home.short_includes_saving`, `savings.not_funded`, `savings.review`

## 5. Verify on a real iPhone (TestFlight)
- [ ] **Update path:** install 1.1.1 with a test budget that has a few months of history, then install the new build over it. The number may change once, at the update (D20). After that it must stay the same on every open.
- [ ] **"Jump a second after opening":** open the app cold several times, and again after a day in the background. If a figure changes while the app is open, make a screen recording. This stays open until it has been checked on a device.
- [ ] **Offline:** open the app in airplane mode. No wrong number may appear.
- [ ] **Shared budget:** use two phones, one on 1.1.1 and one updated. The updated phone shows the notice, and the numbers match once both phones are updated.
- [ ] **Widget and notifications:** after the app has been opened, the widget and the daily reminder show the same figure as Today.
- [ ] **Apple Pay shortcut:** ten purchases raise no questions, and each is counted once.
- [ ] **Bill typed twice:** typing a bill that is already ticked shows "Possible duplicate", and the answer can be changed. Skipping an answered item asks "Skip it anyway?".
- [ ] **Pay typed twice:** tick Salary, then type it again by hand on the same day.
  - The app asks once, "Is this the Salary you already ticked?", and the entry doesn't count until you answer.
  - "Yes" gives one pay; if the amounts differ, it asks "Which amount is right?".
  - "No" counts it as a second pay.
- [ ] **Irregular income:** with no repeating pay, Plan shows the planning period, the optional next-income date and the projected gap. Today shows no 13-month shortfall.

## 6. Your decisions still open (none blocks release; until you decide, the app takes the cautious reading)
- [x] Decided 2026-12-24 (round 4): late pay out of both figures; the saving kept in both; a lower balance is an adjustment; pay typed 3+ times compared with the amount that counts; "Review savings" for savings above the bank (#1620). See decisions-needed.md, Round 4.
- [x] Decided 2026-12-24: pay answered "No, not in this balance" is overdue once its day has passed unticked.
- [ ] Known limitation (not built): a tick and a skip of one occurrence made on two phones before they sync are not ordered (the tick counts). Ordering them needs a stored skip time (a new field and a database-rules change). See calculator-gaps.md.
- [x] Q4 decided 2026-12-24: an amount-varies bill's real amount, once known, replaces the scheduled one (saving cap and Due); app and both calculators agree.
- [ ] Calculator gaps (calculator-gaps.md): #6126 was a test-calculator bug, now fixed (r3-52). Two need your reading, and neither is an app bug: #6328, which of two pays due the same day comes first in the saving rounding (1 minor unit; recommend the app's order); #4378, a skip made while a tick stays (recommend that the newest action wins).
