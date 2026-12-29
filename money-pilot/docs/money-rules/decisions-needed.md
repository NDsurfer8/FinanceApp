# Decisions needed before the final freeze (2026-12-21)

> **The user's decisions, 2026-12-21.**
> - **Approved as proposed:** Q-A, Q-B, P-1, P-3, P-4, P-7, P-8, P-10, P-11, P-12, P-14. **P-9:** keep Skip.
> - **Approved with changes:**
>   - **P-2:** use the actual transaction date whenever it is known; keep the scheduled date, the actual date and the confirmation time distinct. When the actual date is unknown, use the proposed fallback, preserving reconciliation and closed-month integrity.
>   - **P-5:** no unexplained 13-month cumulative shortfall for irregular income. Optional expected next income date. With no reliable payday, distinguish current available funds, the remaining monthly budget and projected future funding gaps, over a clearly explained planning period. Never count estimated income as received or release money needed for known obligations. Conservative, but not misleading or needlessly alarming.
>   - **P-6:** allow the exact portion of an excess card payment that was older untracked debt; optional, behind the existing question.
>   - **P-12:** the unpaid rest (e.g. $52.35) stays an outstanding obligation, reserved at once; the bank figure drops only when it is paid.
>   - **P-13:** skipping an unanswered question may keep the cautious defaults; skipping an answered one must not erase a confirmed fact. Dismissing a question and reversing an answer are different actions.
> - **Legacy balances (decided 2026-12-21, after MR-84):** preserve the original reconciled bank balance and all verified historical financial facts; apply the updated rules to every derived figure (available spending, bill reservations, payday protection, daily allowances); do not keep an incorrect legacy calculation for backward compatibility. The two mismatched budgets (seed 20261216 #1620 and #1685) are documented in legacy-balance-cases.md with permanent tests.
> - **Startup coverage required for the MR-84 fix:** cold and warm starts, offline startup, failed migrations, delayed Firebase responses, background to foreground, shared-budget sync, widgets and notifications. The single-session "jump a second after opening" stays an open investigation until verified on a physical device.
> - **P-5 daily spread (decided 2026-12-21, after Part B):** with no regular payday, Today's daily amount spreads over the month, with each bill in the planning period after month end as a deadline of the even spread (built in Part B; E79: $28.13 a day; E80 unchanged). Today and earlier graph days never move (D24); after a large dragged spend, later graph days may come out higher than the drag's own reading, because each day plans from its own date. The P7 "after" check is to be aligned to this rule (logged as a decision row in test-changes.md), not loosened.
> - **Graph validation (2026-12-21):** before the P7 "after" check is updated, each of the 26 new warnings is verified independently against the month-plus-bill-deadlines rule. A later day may rise only when redistribution justifies it, and the graph preview must equal recording the identical purchase under identical conditions. Permanent tests stay for: today and earlier days unchanged by a simulated future spend; preview = actual purchase; bill-deadline protection; conservation of money; currency rounding; simulations never change saved data.
> - **Rest of a bill after a Yes (decided 2026-12-21, after D1):** same money. A bill answered "Yes, already in this balance" stays settled; later part ticks and the rest only record it, and B does not change (D19 point 5, P-13). The app already reads it so; both calculators change to match (open cases #163, #384, #1388, #1829).
> - **D19 point 5 over the ask-once rule (decided 2026-12-24):** D19 point 5 wins over the 2026-12-23 ask-once rule when the pay was answered already in the balance. A pay typed for an item answered "Yes, already in this balance" is that same money and replaces the tick; nothing is asked (one pay, at the amount typed). The app already worked this way; both calculators follow (r3-48, r3-49); test regressionsSixChecksR3 "R3-PAY-4".
> - **Cautious reading for the user's review, not a decision (2026-12-24, after the independent audit):** the same pay typed again more than once the same day. Each one typed again is asked against the pay as it counts then (the first tick, or the amount kept from an earlier "Yes"), and "Yes" with no amount chosen keeps the smaller of those two. Example: $2,000.00 ticked; $2,010.00 typed, Yes, "$2,010.00 is right"; $1,990.00 typed, Yes, nothing chosen: one pay of $1,990.00. Asked against the first tick instead, $1,995.00 after $1,990.00 would count $1,995.00. Either way the pay counts once (before, the app counted two pays). Built in duplicates.countedEntries / payAsItCounts, AddTransactionScreen, model2.ts (r3-50; model.ts already read it so) and toApp; test regressionsSixChecksR3 "R3-PAY-6". **Your call:** keep this reading, or always compare with the first tick.
> - **Pay typed again the same day with another amount (decided 2026-12-23, #5844: "Ask once, hold it"):** a pay typed by hand or in Quick add counts as a possible duplicate when the same pay was already ticked that day, whatever its amount. It asks once ("Is this the Salary you already ticked?"); until answered it is held and never raises what the person can spend; Yes: one pay, and "Which amount is right?" chooses the amount (not chosen: the smaller, D11's cautious amount for pay); No: a second, separate pay, counted at its own moment; never linked ahead to a later occurrence as early pay. Ordinary entries never trigger it; bills unchanged. *Applied (2026-12-23, after customer #508):* "that day" is the day the pay is typed, not the day it is dated; and a pay of that item still owed (open and due by the entry's date) comes first, as D10 has it: the app asks which pay it is, never holds it. Built in recurring.settledMatchOf / payTickedThatDay (read by duplicates.ts as the one definition), duplicates.samePairKeepOf, AddTransactionScreen, both calculators (r3-40 to r3-43) and toApp; tests regressionsSixChecksR3 "R3-PAY-1", "R3-PAY-2".
> - **Q-B for pay ticked early (decided 2026-12-21):** the time it was marked decides. Marking a pay after a balance asks "Was it already in the balance you gave at <time>?" (D7's order by when entries are made); until answered, it is inside and B does not rise.
> - **Update day, money in marked after a released-app balance (decided 2026-12-21, after D2's measurement: 6 of 222 legacy budgets dropped, median $1,091.89, max $2,278.57; 0 of 301 simulated customers):** ask once. On the first open after the update, ask only about items marked after the latest released-app balance (at most 3): "Was your <amount> <name> already in the <balance> balance you typed on <date>?" Until answered: inside (cautious, never counted twice). The answer is stored as a verified fact and can be changed later. P9's §10.5 "B unchanged at the update" check is aligned to the legacy decision (logged decision row). MR-85, MR-86 and MR-87 are fixed before the freeze.
> - **Early-marked pay, which balance asks (decided 2026-12-21, after D3):** only a balance typed the same day as the early mark or the day before; an earlier balance is not asked about, and the pay counts as arriving after it.
> - **MR-88, a purchase typed ahead for a released-app balance's own day (decided 2026-12-21):** not inside; it still lowers B (the cautious reading the legacy decision uses for money out). The app changes to match the calculators.
> - **Before the freeze:** fix MR-85 #1974, MR-89 and #771 (the P-1 principle applied to bank entries in the calculators), not carry them as known differences.
> - **MR-89, a released-app late tick held by a later released-app balance (decided 2026-12-22):** the month the money moved (March in #1593), as every other late tick (P-2); the closed month's result and protected savings stay as they were. The app changes to match the calculators.
> - **MR-90 fix approved (2026-12-22):** one-off income entered ahead on the released app, dated before the update, counts as received on its date, as the released app counted it; the next released-app balance anchors at the typed figure. App and both calculators.
> - **Additional requirements:** one consistent duplicate-detection experience for Q-A, P-3 and P-7; ask only when genuinely necessary, never interrupt ordinary entry (ten Apple Pay purchases must not mean ten questions); never merge two identical purchases on merchant, amount and date alone; pending duplicate income never raises available spending; document the reason for every reference-calculator change (especially P-1 and P-12); automate the obvious, ask about genuine uncertainty, every financial decision reversible and explainable; keep Budget Geek simple.

Each item is a point the approved rules (D1–D24) do not settle. Until you decide, the app keeps the reading in "Today", which was chosen because it never makes spending look safer than it is. Examples use round dollar amounts for illustration; the "Evidence" line gives the real counts from the final runs ([release-readiness.md](release-readiness.md)).

"Work" says what a yes costs: **none** (the app already does it), **models** (only the two test calculators change), **app** (code change, no new screen text), or **new question** (a new line the customer sees). Anything but "none" changes the code, so the final 12-hour validation must run after it is built.

## Summary

| # | Question | Today | Recommendation | Work |
|---|---|---|---|---|
| Q-A | Ask when a typed pay or bill matches one your partner already ticked that day | Counted as a separate entry | **Yes** (with P-3) | new question |
| Q-B | Ask "Was it already in the balance you gave at …?" when you confirm income you entered ahead | Not asked; counted as new | **Yes** | new question |
| P-1 | Order within a day of card entries typed for another day | Purchases first, refunds then payments last | **Yes, keep** | models |
| P-2 | Which month a late tick counts in | The day it was entered | **Yes** | app |
| P-3 | Ask "Is this the Rent you already ticked?" | Counted as a separate entry | **Yes** | new question |
| P-4 | Also ask about late pay and overdue bills when a balance is typed | Not asked | **Yes** | new question rows (same screen) |
| P-5 | Budgets with no repeating pay | "Short until <date>" over 13 months | **(a)**: keep strict, drop "until <date>" | app (label) |
| P-6 | "Part of it was older card debt" | All or nothing | **Not now** | none |
| P-7 | Ask when a typed purchase matches an Apple Pay import | Both count | **Yes** | new question |
| P-8 | Tell partners still on the old app to update | Nothing | **Yes**, shown on the updated phone | new question/notice |
| P-9 | Remove "skip" from the same-day Yes/No question | Can be skipped, asked again | **No, keep skip** | none |
| P-10 | Deleted early tick of a direct deposit | **Approved and built today** | — | done |
| P-11 | Pay due on a balance's day whose earlier tick is deleted | "In question" | **Yes, keep** | none |
| P-12 | Part-paid bill on an old-version balance's day | Unpaid rest still owed | **Yes, keep** | models |
| P-13 | Answered Yes, then skipped, then ticked | Newest action wins | **Yes, keep** | none |
| P-14 | Card payment that becomes "extra" later | Stays a card credit, no new question | **Yes, keep** | none |

## The two new customer questions

**Q-A. A pay or bill your partner already ticked.** You and your partner share a budget. Your partner ticks Salary $2,000 as received on Feb 28. That evening you add "Salary $2,000" in Quick add. Today the app links your entry to the *next* Salary (Feb 29) and treats Feb 29 as received, so on Feb 29 the app never asks about it and your Today figure may count the pay twice or not at all. Proposed question on your entry: **"Is this the Salary already ticked?"** Yes = same money, counted once. No = a separate payment. Until answered: a bill counts as spending (cautious), and pay does not raise your bank figure. Evidence: the one remaining failure of the six-check "same-day answer kept" (#50469) and 11 + 3 budgets in the big runs. This is the same as P-3, for a partner's tick.

**Q-B. Confirming income you entered ahead, after a balance.** On Dec 10 you add next Friday's $500 side-job pay ahead of time. On Dec 12 you type your bank balance, $3,000. On Dec 13 you tap "Received" on that pay. Was the $500 already inside the $3,000? The app doesn't ask, so it adds $500 again ($3,500). Proposed: ask **"Was it already in the balance you gave at Dec 12, 9:14 PM?"**, the same question the app already asks for other entries made around a balance (D7). Until answered: pay cautiously counts as already inside (the bank figure doesn't rise). Evidence: one open saved example (`P8_verdict@most_applePayReimport`).

## P-1 to P-14

**P-1. Card order within a day for entries typed for another day.** An entry typed for another day has no time. Example: on Dec 9 you record, for Dec 8, a $100 card purchase, a $20 refund and a $90 card payment. The app counts the purchase at the start of Dec 8, then the refund, then the payment at the end, so the payment is measured against the most debt and the least of it is called "extra". The test calculators sometimes used the hidden real minute instead. **Recommend yes**: it's the cautious order, it only changes the test calculators, and it clears the largest group of calculator disagreements (32,937 cases in Run A).

**P-2. Which month a late tick counts in.** Rent $1,500 was due Nov 30. You type your balance on Dec 2, then tick Rent on Dec 3. Was the money already gone before your balance? If you answered Yes (it was in the balance), the rent belongs to November, its due day. If not, the money left after the balance, so it counts on the later of the due day and the day you ticked it: December. That protects November's kept savings from being lowered after the month closed. Today the app always uses the day you ticked. **Recommend yes.** Evidence: 12,017 (A) and 16,800 (B) scenario-checks.

**P-3. A typed entry matching one already ticked.** You ticked Rent $1,500 on Dec 1. On Dec 2 you also add "Rent $1,500" by hand. Proposed: ask **"Is this the Rent you already ticked?"** Until answered, spending counts (cautious) and income doesn't raise your bank figure. Today it counts as a second $1,500 of spending. **Recommend yes**, together with Q-A. Evidence: 6,329 + 3,473 budgets.

**P-4. Late pay and overdue bills at a balance.** Your Dec 15 paycheck ($2,000) hasn't been ticked; on Dec 17 you type your balance, $4,000, which already includes it. Today the app still expects the $2,000 to arrive, so Left to spend is $2,000 too high until you tick it. Proposed: add those late items to the same Yes/No list the balance screen already shows for today's items ("Already in this balance?"). Until answered, late pay is not counted again. **Recommend yes**: it removes a real double count and uses the existing screen.

**P-5. No repeating pay.** A freelancer with $2,000 in the bank, $1,500 rent on the 1st and a $50 phone bill on the 20th gets "Short $18,150 until <date>": $2,000 − 13 × $1,500 − 13 × $50 = −$18,150, because 13 months of bills are held against today's money (worked example E79, asserted by the test "D23 (E79)"). *(Corrected 2026-12-21: the first version of this brief left out the phone bill; the figure itself was right.)* (a) Keep the strict number but drop "until <date>", since there is no real payday. (b) Ask for a cautious "typical monthly income" in Plan. **Recommend (a)**: no new question, and it never makes spending look safe.

**P-6. Part of a card payment was older debt.** The card question allows only "all of it" or "none". Proposed: allow an amount. **Recommend not now**: rare, and the default (treat it as a card credit) is safe.

**P-7. A typed purchase matching an Apple Pay import.** An Apple Pay coffee for $5.40 arrives, and you also type "Coffee $5.40" the same day. Proposed: ask **"Same as the Apple Pay Starbucks purchase?"** Until answered, both count (cautious). **Recommend yes.**

**P-8. A partner still on the old app.** After your budget updates, the new database rules refuse the old app's saves, so a partner on version 1.1.1 can't change savings until they update. The old app can't be changed, so the notice must appear on the updated phone: **"Ask <name> to update Budget Geek so you both see the same numbers."** **Recommend yes**, and mention it in the App Store release notes.

**P-9. No skip on the same-day question.** **Recommend no**: keep skip. Keeping setup tiny matters, and an unanswered item already follows cautious defaults and is asked again.

**P-10. Built today** (approved with your "keep going"): a direct deposit whose early tick you delete after a balance is "in question" until ticked, skipped or covered by a later balance.

**P-11. Pay due on a balance's day, ticked before the balance, then the tick deleted.** It becomes "in question" (not received, not expected) until you tick it, skip it, or type a new balance. Your bank figure stays your typed balance. **Recommend keep** (no change).

**P-12. A part-paid bill on an old-version balance's day.** Streaming $89.64 due Dec 31; you ticked $37.29; the old app saved a balance that evening. The unpaid $52.35 is still owed and leaves your bank figure after the balance. **Recommend keep** (the app does this; only test calculator 2 changes).

**P-13. Answered Yes, then skipped, then ticked.** Water $13.06 due on your balance day: you answered "Yes, already in this balance", then skipped it, then ticked it. The newest action wins: the skip withdraws the Yes, and the tick counts as new spending ($13.06 lower) until you answer "Was it already in the balance?". **Recommend keep.**

**P-14. A card payment that becomes "extra" later.** You paid $389.62 against $398.19 of purchases, then deleted a $96.88 purchase, so the payment is now $389.62 − ($398.19 − $96.88) = $88.31 more than the debt. *(Corrected 2026-12-21: the real case, #82243, is in Kuwaiti dinars with three decimals: 389.617 − (398.192 − 96.879) = 88.304. The first version of this brief rounded each amount to two places and printed $88.30, a documentation error; the app and both calculators work in exact minor units.)* It stays a card credit with no new question. **Recommend keep.**

## Round 4: the user's decisions of 2026-12-24 (approved; built in inv10)

The user's text, then the readings the user chose when asked (2026-12-24), then what was built.

1. **Pay typed three or more times.** *"For three or more duplicate paycheck entries, compare against the currently effective amount. If Same is selected without an explicit amount, provisionally use the smaller amount. Preserve the ability to review and correct it."* This approves the cautious reading of 2026-12-24 above (R3-PAY-6). **Built:** the reading was already in the app and both calculators. What was missing was a way to correct the answer: the entry's screen now has the line "Possible duplicate: Same one · Change" (existing words only), which asks again against the pay as it counts now, and asks "Which amount is right?" again when the amounts differ. Dismissing it keeps the stored answer (R4-6).
2. **Overdue income.** *"Exclude overdue, unconfirmed income from both Left this month and Safe until payday. Keep future scheduled income in the monthly projection only. Display overdue income separately."* Readings chosen:
   - **Overdue** means due **before today**: pay due today still counts until the day ends.
   - **Future pay** still funds the bills dated after it: cash(t) and D23 are unchanged; it is just not money in hand.
   - Overdue income has **no saving share**: SaveM and the shares leave it out until it is ticked.
   - The line lasts until the item is ticked or skipped, or until month end, when D12 applies.
   - **Not overdue:** pay in question (D19, or P-4 left unanswered) is in neither total already.
   - **Pay answered "No, not in this balance"** at a balance (D19 or P-4): **the user's answer of 2026-12-24: "Yes, overdue"**. Once its due day has passed and it is still unticked, it is overdue like any other pay: out of L, A and SaveM, and shown as "Pay not received yet". (The first build kept it as still to come; r4-9, r4-10.)
   - **Shown as** one line in Plan's panel, "Pay not received yet: $X" (`plan.not_received`).
3. **Savings never let go because of overspending.** *"Never automatically release protected savings because of overspending. Preserve savings commitments in both calculations, show shortfalls, and distinguish funded savings from unfunded savings goals. Prevent double reservation."* Readings chosen:
   - **Funded** = SaveNow, the cap-limited saving. **Unfunded** = SaveBehind = the shares held now − SaveNow. Both are held in A, as SaveM is in L.
   - The planning cap "bills before saving" stays.
   - **Take out** covers the funded part only: the Savings total is still max(S, 0) + SaveHeld.
   - At month end the unfunded part lapses (kept(m) is unchanged): it is shown as behind and not carried forward.
   - **Jar moves stay separate** from the month's goal. They are different money, so nothing is reserved twice. R4-4 checks one case of this; no change was needed.
   - **Wording:** Today's shortfall reads "Short until <date> · includes $X of this month's saving" (`home.short_includes_saving`). Savings adds "$X of it isn't covered by money in the bank yet" (`savings.not_funded`).
4. **Lower balance = balance adjustment.** *"Reconcile lower-than-expected bank balances immediately. Classify unexplained differences as balance adjustments separately from categorized spending. Apply corrections exactly once."* Reading chosen: **a higher balance follows the same rule, mirrored.**
   - This was already D22: the adjustment is worked out when read, once, and is in no spending total.
   - **Built:** a new lower-balance entry is named "Balance adjustment" (it was "Spending not tracked"); stored entries keep their names.
5. **Review savings.** *"Add a non-blocking Review savings notice when protected savings exceed the reconciled bank balance. Never automatically reduce savings or conceal a shortfall."* Reading chosen: shown when max(S, 0) + SaveHeld > max(B, 0), with B the current bank figure.
   - One line on Savings, which opens "Set savings to an amount" (D18), and one line under Today's figure, which opens Savings (`savings.review`).
   - No dismiss state, and nothing stored.

**Gap rulings (2026-12-24, calculator-gaps.md):**
- **#6328:** on one day, pay comes before one-off income; then the money already in the bank or held, in the order it got there (pay in question counts from the start of its day), before pay still expected; then by when it was entered. This is now in README §3. model2.ts changed (r4-5), and so did the app (`monthSummary.cashInHand` `shareOut`; the audit of 2026-12-24 found it still rounded expected pay first: tests R4-A2, R4-A2b).
- **#4378 (R-4):** a tick and a skip of the same occurrence: **the newest action wins** (r4-6).
  - The app's single-phone path already behaves this way: skipping from the tick's row deletes the tick.
  - The adapter now follows that path, and un-skips before a later tick.
  - **Not built in the app:** two phones offline (one ticks, the other skips the still-open row) can still store both. The app then counts the tick, because a skip carries no time stamp. Ordering them needs a stored skip time, which is a new field and a database-rules change. It is left for the user's decision.

**Q4, amount-varies bills (the user's answer of 2026-12-24: "Real amount").** Once a varying bill's real amount is known, because it was paid or a payment was entered for a later day, that amount replaces the scheduled one, in the saving cap ("bills before saving") and in Due. The app already read it this way; both calculators now follow (r4-7, r4-8). CUST-5, CUST-6 and CUST_lateTickSharePeriod are asserted regressions now, with all three agreeing. customer-outcomes.md Q4 and release-readiness.md are closed.

**Known limitation, not built:** a tick and a skip of one occurrence made on two phones before they sync are not ordered; the app counts the tick. Ordering them needs a stored skip time, which is a new field and a database-rules change. Listed in calculator-gaps.md and the release checklist.

**The audit of the it6 freeze (2026-12-24), fixed in inv11:**
1. The widget, Quick add's "left today" and the Savings goal screen read the month without `now`, so overdue income still counted there. They now read it as Today does (widgetFigures.ts). Each later day of the widget is read as Today will read it then, so pay due today is overdue from tomorrow. Tests R4-A1, R4-A1b.
2. The app broke the same-day share order of README §3 (#6328) by 1¢: expected pay was rounded first. Fixed; test R4-A2.
3. A past day of the strip judged overdue income by today's ticks. It is now judged as the day stood. Test R4-A3.
4. A consequence to decide on: when a pay goes overdue, its saving share moves onto the pay already received, so A falls (E8: 240 → 190). Worked example: check-by-hand.md, case 11. Left as is, for the user.
5. Reported, not changed: on Today, "Review savings" comes before the catch-up nudge ("Been away? Update your balance") in the one line under the number.

**The audit of the it7 freeze (2026-12-24), fixed in inv12:** each later day of the widget kept overdue pay. It was judged as of tomorrow, so a pay due later in the month and still unticked after its day stayed in L (audit scenario: Dec 22 showed L 700, "short 300"; Today on Dec 22 shows L −300). Each later widget day is now Today read on that day, with nothing more entered or ticked. Test R4-A1c covers 6 days and 4 zones. Also fixed: Quick add's month is read again whenever the screen comes into view, and a failed save of a changed duplicate answer shows the app's save-error message ("errors.server_error").

**The audit of the it8 freeze (2026-12-24), fixed in inv13:** the widget's figures were right, but each later day ran a full month reading on the phone's main thread after every change: about 1 s for 3,200 entries. Each later day is now worked out from the month already read. Only entries dated ahead are read again, on the day each reaches the month. Income overdue by that day is taken out of the totals, and the card and the earlier months' split are read at that day. The timeline is built once the entries have stopped changing for 0.4 s and the app is idle (`requestIdleCallback`; React Native has removed InteractionManager), so a save never waits on it. The figures are unchanged: 0 differences over 50,152 later widget days in 2 zones against Today and the morning check-in (the audit's probe, 150 budgets a zone). The permanent tests are in regressionsWidgetDays: 40 budgets in 2 zones, and a timing bound. Also, Quick add now reads the month when its "left today" message is shown, so a sheet left open past midnight no longer uses yesterday's month.

**The audit of the it9 freeze (2026-12-24), fixed in inv14:** the shortcut that derived later widget days from the month already read was wrong in two cases:
- an entry made after the moment Today was first read that day, for next month (HIGH: L 1,700 instead of 1,350 on every later day);
- a P-10 direct deposit in question (MEDIUM: L 1,500 instead of 600 from its day).

The shortcut is gone. Each later day is Today's own full reading again (it8's), and the speed comes from splitting the work:
- Today's entry is written at once, read at the current moment, not at Today's first render of the day.
- The later days are read in slices of about 8 ms, one per idle callback (at least one day each). A newer change or leaving the screen cancels a build.
- The whole timeline is written when the later days are done.
- If the app is suspended mid-build, the widget keeps today's entry and shows "open the app" from tomorrow's midnight.

Longest slice for 3,200 entries in Node: about 15 ms. Total: about 210 ms, spread over idle time. Tests: regressionsWidgetAudit7 (the audit's probes), and regressionsWidgetDays, now also with entries made after the reading moment, next-month entries made today and P-10 deposits in question; it fails on it9 for 72 of 1,809 days.
