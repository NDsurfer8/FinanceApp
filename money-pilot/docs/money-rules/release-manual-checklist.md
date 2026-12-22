# Before release: what you must configure, deploy or verify yourself

Draft of 2026-12-21. It will be finalized after the frozen-version validation and the independent audit; items marked *(after validation)* wait for that. Nothing here has been done by Claude: Claude does not commit, deploy or change consoles.

## 1. Code and build
- [ ] *(after validation)* Commit the validated tree in one commit, and record the freeze fingerprint in the message. Today's commits (b7a777c, b6aec74, d9a37f8) captured work in progress, and 3 files are currently staged.
- [ ] Make a fresh native build (EAS) for TestFlight. The simulator build is older than the rename: its widget is still labelled "Hang Loose", and the current code no longer contains that name.
- [ ] eas.json: the development profile's `ios.simulator` is `false` at HEAD. Set it to `true` only for simulator dev builds. Production builds are unaffected either way.
- [ ] Do not touch the version currently under App Store review until you decide to replace it.

## 2. Firebase
- [ ] **Deploy the database rules** (`firebase deploy --only database`) after Part D (Part C needed no rule change; the partner notice uses a field the deployed rules already accept). This deploy adds the reversed-answer record (`sameDayChanged`, P-13), the expected next-income date (`expectedIncomeOn`, P-5), and any field Part C adds. Until then those saves are refused, and the app falls back safely.
- [ ] Before deploying, run the rules emulator tests: `FIREBASE_EMULATORS_PATH=<a writable folder> PATH=/opt/homebrew/opt/openjdk@21/bin:$PATH npm run test:rules` (28 of 28 passed after Part B).
- [ ] Deploy the Apple Pay Cloud Functions (`functions/`).
- [ ] Finish the rename steps: the OAuth consent screen app name, the Firebase public-facing project name, and the email sender name.

## 3. App Store and RevenueCat
- [ ] App Privacy label: add **Purchase History**.
- [ ] Paywall (RevenueCat): the "Save 19%" badge is wrong. $69.99 a year vs $9.99 × 12 = $119.88 is a **42%** saving. Optionally switch to the current icon and the Budget Geek colors. Prices and offerings are unchanged unless you decide otherwise.
- [ ] Release notes: ask people who share a budget to update both phones. After a budget updates, the old app (1.1.1) can no longer save plan changes to it (P-8). The new app also shows the partner a notice.

## 4. Translations
- [ ] Review the machine-drafted translations in the 9 non-English languages. So far: `skip.answered_confirm`, `skip.keep`, `skip.skip`, `tick.paid_on`, `tick.received_on` (Part A); `plan.next_income`, `plan.next_income_note`, `plan.gap`, `how.planning_period`, `home.short_by` (Part B); `common.change`, `dup.*`, `card.part_of_it`, `card.older_part_question`, `partner.old_version`, `partner.your_partner`, `balance.answer_line` (Part C). Part D's keys will be added here.

## 5. Verify on a real iPhone (TestFlight)
- [ ] **Update path:** install the App Store version (1.1.1) with a test budget that has a few months of history, then install the new build over it. The number may change once at the update (D20), and must then stay the same on every later open.
- [ ] **The "jump a second after opening":** open the app cold several times, and also after a day in the background; if a figure still changes within an open, make a screen recording. This item stays open until checked on a device.
- [ ] **Offline:** open in airplane mode. No wrong number may appear.
- [ ] **Shared budget:** two phones, one on 1.1.1 and one updated. The updated phone shows the update notice, and the numbers match once both are updated.
- [ ] **Widget and notifications:** the widget and the daily reminder show the same figure as Today after the app has been opened.
- [ ] **Apple Pay shortcut:** ten purchases produce no questions and are each counted once.
- [ ] **Questions:** a typed duplicate of a ticked bill shows the "Possible duplicate" marker, and answering it is reversible. Skipping an answered item asks "Skip it anyway?".
- [ ] **Irregular income:** with no repeating pay, Plan shows the planning period, the optional next-income date and the projected gap. Today shows no 13-month shortfall.

## 6. Decisions still open (none blocks release; the app takes the cautious reading)
- [ ] Old protected savings above the bank balance (legacy-balance case #1620): should the app invite a review? Today it shows the shortfall, unclamped.
- [ ] Remaining items from the audit, listed after the final run.
