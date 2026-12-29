# The three remaining gaps between the two test calculators (2026-12-24)

**Status (round 4, 2026-12-24):** all three are closed. #6126 was a model.ts bug (r3-52). The user ruled on #6328 (the app's order, now README §3; model2.ts r4-5) and #4378 (the newest action wins; model2.ts r4-6, adapter). FF-6's two todos are active tests now.

Before this investigation, the comparison of the two calculators (10,000 scenarios × 2 seeds) showed 54 disagreements: #6126 (48), #6328 (5) and #4378 (1). Each case was shrunk to its smallest form and read against the written rules. The app's figure was checked too.

| Gap | Size | Cause | Who was wrong | Done |
|---|---|---|---|---|
| #6126, part-paid bill on a released-app balance's day | 48 readings | model.ts added the partner's tick of the same payment to mine | **model.ts**, against P-12 with D11 | Fixed (r3-52), test R3-GAP-1 |
| #6328, same-day saving-share order | 5 readings, 1 minor unit | Two pays on one day, one with a capped share; the README gives no order between them | Neither: the rules don't decide | Question below; nothing changed |
| #4378 (R-4), pay ticked, then skipped | 1 reading | A skip added while the tick stays. The app's screens can't make this state | Neither: the rules don't decide | Question below; nothing changed |

## 1. #6126: a part-paid bill on a released-app balance's day (fixed)

**Smallest case** (OMR in the scenario; the test uses USD). A legacy budget, opened by the update on Sep 1. Gym $400.00 is due on the 10th and the 25th, paid by hand.
- Aug 25 09:36: I tick $150.00.
- 18:19: the released app saves a balance of $1,900.00.
- 21:05: the partner ticks the same Gym at $400.00.
- Aug 26: "Which amount is right?" is answered: mine.
- Read on Sep 1.

**The rule.**
- README §8.5 **P-12**, approved with a change on 2026-12-21: "the unpaid rest stays an outstanding obligation, reserved at once; the bank figure drops only when it is paid."
- **D11**: ticks of one occurrence by different people are the same payment, counted once, at the amount the answer names.
- So the payment is $150.00 and $250.00 is still owed.

**Correct figures (hand-checked):** B = $1,900.00, the typed balance. The rest still in the bank, R = $250.00. Due = 250 + 400 + 400 = $1,050.00.

**What each gave:**
- **App and model2.ts:** exactly that.
- **model.ts (before the fix):** B = $1,650.00, Due $800.00, R 0.
  - `p12RestOf` added every tick made before the migration: $150 + $400 = $550, more than the $400 bill. So it saw no rest.
  - The older §10.3 reading then took the $250.00 out of B, which P-12 replaced.

**Fix (r3-52, tests/money/model.ts `p12RestOf`).** What was paid by the migration is now the payment as D11 reads it (`resolveTicks`), plus any rests paid.
- R3-GAP-1 asserts the app and both calculators in 4 time zones. It covers: no partner tick, answered mine, answered the partner's, and unanswered.
- It fails on the earlier model.ts.
- On the full #6126: 48 disagreements before, 0 after. The app is unchanged.

## 2. #6328: which of two same-day pays comes first in the saving-share rounding (open question)

**Smallest case** (USD).
- Paycheck $1,754.14 and Freelance $439.06 (direct deposit) are both due on the 30th and the 31st.
- Dec 30: both pays ticked.
- Dec 31 11:53: a balance is typed. It asks about the Paycheck only, answered Yes. Freelance is unanswered, so it is "in question" and its share is held.
- 14:35: Paycheck ticked.
- Read at Dec 31 23:59.

**What happens.**
- Freelance's share is capped at $6.20, because bills come before saving in its pay period.
- With cumulative rounding (share k = round(cum k) − round(cum k−1)), the rounding remainder falls on whichever pay comes after the capped one.

| | Order on Dec 31 | Paycheck share | Saving held (SaveNow) | Available (A) |
|---|---|---|---|---|
| App = model.ts | Freelance (in question, from the start of its day), then Paycheck | $69.46 | $211.02 | $1,247.52 |
| model2.ts | Paycheck (received), then Freelance (in question) | $69.45 | $211.01 | $1,247.53 |

**Do the rounding rules decide it? No.**
- README "Rounding": a saving share is rounded half away from zero to the minor unit.
- §3 rulings: shares are rounded cumulatively so they add up to SaveM, and are "ordered by money date (pay by its occurrence day, one-off income by arrival; pay first on the same day)". "Pay first" orders pay before one-off income; nothing orders two pays on the same day.
- Both orders meet every written rounding rule. The shares still add up exactly, and when no cap applies the held total is identical in either order.
- The difference appears only when a cap applies to one of two pays due the same day, and it is at most one minor unit per such tie.

**Recommended reading:** the app's order. On the same occurrence day, order by the moment the money is in the bank or held (a direct deposit, or pay in question, from the start of its day), then by when it was entered.
- Reason: it is the cautious one. It holds the extra minor unit as saving, so "available" is never the larger figure.
- If approved, write it into README §3 and change model2.ts's `shareRun` order (one model-changes entry). ~~The app needs no change.~~ **Correction (the audit of 2026-12-24):** the app did need a change. Its order put generated occurrences, whose `createdAt` is 0, before pay already received, so expected pay was rounded first. In the audit probe (two $1,000 pays on Dec 15, one ticked, saving 3¢) the app gave A 199,999 and both calculators 199,998. Fixed in `monthSummary.cashInHand` `shareOut`: money in the bank or held first, by when it got there (a direct deposit, pay in question and pay answered "Yes, already in this balance" from the start of their day), then expected pay. Tests R4-A2 and R4-A2b (#137: a direct deposit before a pay ticked that morning).

## 3. #4378 (R-4): a pay ticked, then skipped as "didn't come" (open question)

**Smallest case** (USD).
- Side job $472.27 weekly, direct deposit.
- Mar 31 12:09: the Mar 31 pay is ticked at $472.27.
- 16:30: the same occurrence is skipped ("didn't come").
- Read that evening.

| | Reading | B | Received |
|---|---|---|---|
| App = model2.ts | The tick counts; a skip removes only an occurrence with no tick | $31,898.51 + $472.27 = $32,370.78 | $2,361.35 |
| model.ts | The newest action wins: the skip removes the tick's money | $31,898.51 | $1,889.08 |

**The rule.** The README has no rule for a skip made while a tick of the same occurrence stays. It is listed as open in README A.6 and in model-changes.md R-4.
- The approved P-13 ("the newest action wins") covers a skip after a **Yes answer**, not after a tick.

**What the app's screens allow.** A ticked occurrence has no projected row: `occurrencesForMonth` makes rows only for items "not entered by hand". So the only way to skip it is from its tick's own row. That path (`useDeleteTransaction`, `removeSaved` then `withSkippedMonth`) **deletes the tick** and skips the occurrence.
- Done that way (delete, then skip), all three agree: B $31,898.51, Received $1,889.08. This was checked on the shrunk case.
- So the generator's "skip while the tick stays" is a state one phone can't produce. It could only arise if two phones act before they sync: one ticks while the other skips the still-unticked row.

**Recommended reading, if you want one written down:** the newest action wins.
- A skip entered after a tick withdraws it. That is model.ts's reading, the app's own path from the tick's row, and the same principle P-13 approved for answers.
- For pay it is also the cautious reading ("never assume pay arrived").
- If approved, the test adapter (`toApp.ts` skip) and model2.ts follow; the app needs no change for single-phone use.
- Until then nothing is changed, and FF-6 keeps `ORA_R4_payTickThenSkip-20261216-4378` as a todo.

## Known limitation (not built, 2026-12-24)

A tick and a skip of the same occurrence made on **two phones before they sync** are not ordered. One partner ticks; the other, not yet synced, skips the still-open row. The app then counts the tick, because a skip is stored with no time. "The newest action wins" (the user's ruling) holds on one phone and in both calculators. Ordering the two-phone case needs a stored skip time: a new field and a database-rules change. It is left for a later release.

## Open after it10 (2026-12-25)

Found while tracing the it10 runs; none is new in round 4 except where said. Not fixed in this release.

1. **No way to un-skip a bill or pay** after the Undo toast is gone. Typing the payment afterwards is held as a possible duplicate of the occurrence. A product gap, not a sum.
2. **A bill ticked twice by the same person, the first tick deleted:** the app has the bill due again, while both calculators say the second payment still settles it. Present on inv9. The app errs toward showing less money, never more.
3. **Model readings to review (the app follows the README, the reference calculator does not):** P-13 a skip without the reversal step after a Yes (README §8.5: the Yes stands; model.ts reads the pay as skipped: #79498, #44522); a D19 Yes later ticked for a bill whose amount varies (D19 point 5 and Q4: the tick's amount replaces the scheduled one; model.ts ~1440 skips the real amount when answered Yes: #89161). Not changed: the reference calculators are changed only on a decided rule.
4. **Older base mismatches made visible by SaveBehind** (33 shrunk entries, all failing on inv9 too): MR-18 partner duplicate ticks, G-heldLater, legacy S, a legacy direct deposit ticked after a version-1 balance at another amount, a version-1 balance-day pay not read as in question; and a bill whose amount varies answered Yes at Setup (Setup saves no tick, so the real amount is never recorded).
5. **P7's older graph class** (14 of the 280 sampled scenarios), failing on it5 too: mostly the last days of a month.

## Open after it11 (2026-12-26)

The it11 freeze (d8f69e35…, commit ee984ef) passed every suite with matching hash checks; every property was equal to or better than it10. The review of it found three defects and the user decided two rules; all are fixed for it12 (test-changes.md, "The it11 review"). Hand calculations of the three disagreements in item 3 of "Open after it10" (#79498, #44522, #89161) follow the README and agree with the app in all three; the reference calculators are the ones off the rules there (P-13, and Q4's real amount in the pay-period cap).

Still open:

1. ~~A take-out left standing after its move is deleted.~~ **Resolved 2026-12-27 (README §8.8 decision 1).** Correction: the Savings screen already refused that delete (it11 and it12 too); the note above was wrong about the app. Only the raw data (a test entering it directly) and the reference calculators allowed it, in 1 of 3,000 generated scenarios (#1864, seed 20261216: the jar fell to −95.28). The delete itself, both calculators and the adapter now refuse it when the jar it would leave (S + SaveNow) is below zero (test J-1). The screen's older check (the total less the move) also refused a delete the rules allow, a move before a "Set savings" (MR-34); it now uses the same check.
2. ~~Spent's "until" day with no repeating pay.~~ **Resolved 2026-12-27 (README §8.8 decision 2):** Spent and Update balance / Catch up now say P-5's day, as every other screen does (test J-2).
3. Items 1, 2, 4 and 5 of "Open after it10" are unchanged.

## Open after it12 (2026-12-28)

The it12 freeze (2b9931e5…, commit f733776) passed every suite with matching hash checks and 0 errors. Against it11 four properties rose; every new failing scenario was traced:

1. **P3, 1 scenario (Run B #74937): an app defect, fixed** (test-changes.md, "The it12 validation", test K-1). Today was held to A but not to L after a take-out in an overspent month.
2. **P7, 53 scenarios (+19 in A, +25 in B; a few scenarios also stopped failing).** None shows the graph disagreeing with Today: the checks that each graph day equals Today fell (forecast 54 to 51 scenarios over both runs, recorded 55 to 51). The rise is all in the tried-spend bounds, on the side where a day loses more than the purchase (scenarios: Run A 27 to 61, Run B 25 to 55; the other side is unchanged or within 4). Traced one by one (the lists the runs keep):
   - 41 are the round-4 decision 3 rule (2026-12-24: overspending never lets the month's saving go). When the user has set the jar below the month's plan ("Set savings"), the funded saving is not held, but a tried purchase that squeezes the cap turns part of it into unfunded saving, which is held. So A falls by more than the purchase (#28173: 2,771.29 tried, A falls 4,711.58; the extra 1,940.29 is exactly the rise in SaveBehind). The app and model.ts agree on every number. 20 of the 41 also exceed the bound on it11 code with the same drag; it12 meets the case more often because a take-out or a "Set savings" now shows in full on its day, so the drags are larger. **A question for the user, not changed:** should a purchase ever lower "until payday" by more than its price?
   - 12 are small differences in how the graph spreads a drag over the following days (for example 0 shown for −38.65 on a month's last day). Some come from the graph test's new rule for one-off income (it12, the user's decision of 2026-12-26); the others are item 5 of "Open after it10".
3. **P5, 2 scenarios (#70196 Run A, #77684 Run B).** The app's A and the reference calculator's A already differed on it11 (item 4 of "Open after it10": an MR-18 partner duplicate tick in #70196; SaveBehind in #77684). it11 happened to show a small shortfall that day; it12 shows the take-out in full, so Today is now 14.48 and 44.96 where model.ts has A below zero. Same root cause as before, not new.
