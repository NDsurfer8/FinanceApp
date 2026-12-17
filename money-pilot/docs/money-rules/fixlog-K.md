# Fix log: track K (credit card)

Files owned: `src/services/creditCard.ts`, `src/screens/CardScreen.tsx`.
Resumed run. The interrupted run's `creditCard.ts` (in 88d80a7) was reviewed line by line. Most of it was kept. Two defects were fixed, and each now has a test that fails on 88d80a7 and passes now (see "Found while reviewing"). Every MR regression test below **failed in strict mode on e93047b**. I checked this in a separate worktree of e93047b with the current regression files.

| MR | Status | What changed | Proof (activated?) |
|---|---|---|---|
| MR-15 | fixed | `creditCard.ts: baseKey`. Same-day card events are ordered by entry time only when the entry was made that day. A purchase or refund entered on a later day goes at the start of its day. A payment or "set" entered on a later day goes at the end. | regressions2 "MR-15: …". Fails on e93047b, passes now, todo removed. |
| MR-27 | fixed | `creditCard.ts: cardOwed`. `inUse` is also true when credit purchases exist in the 2 months before CARD_TRACKING_START (`usedBefore`). | regressions3 "MR-27: …". Fails on e93047b, passes now, todo removed. |
| MR-28 | fixed (engine). D17 asked on CardScreen. | `creditCard.ts: needsCardBalance` (new export): true when there has never been a "set" and the card is in use. `CardScreen.tsx` opens in "How much do you owe on your card now?" (set mode) while it is true. | regressions4 "MR-28: …". Fails on e93047b, passes now, todo removed. |
| MR-29 | fixed in creditCard.ts; **not active**. Needs the 3-line monthSummary hook below. | `creditCard.ts: runCard / olderCardEntries`. A payment above the known amount owed makes an "Older card balance paid" expense line (`olderCardBalance: true`) on the payment day, unless it was answered as a credit. A "set" above or below the known amount makes an "Older card balance" line (+/-). `cardExcess: "older" or "credit"` on the payment stores the D15 answer. `CardScreen.tsx` asks the D15 question before saving a payment with an unanswered excess. | regressions4 "MR-29: …" still fails in the live tree. It **passes** in a scratch copy with the monthSummary hook applied (verified). Left as todo; the test was not edited. |
| MR-32 | fixed | `creditCard.ts: creditStart`. Card charges start at the bill's startDate, never before tracking. | regressions4 "MR-32: …". Fails on e93047b, passes now, todo removed. |
| MR-33 | fixed | `creditCard.ts: runCard`. A payment's excess is measured against known charges (refunds left out), so a refund before the payment stays a credit (owed below 0). | regressions4 "MR-33: …". Fails on e93047b, passes now, todo removed. |

## Found while reviewing (new permanent tests: tests/cardTrackK.test.mts)
- A "set" entered on a later day for an earlier day was put at the start of that day. Purchases entered before it were then counted on top of it, plus a false "older balance" (owed 200 instead of 100). Fixed in `baseKey`.
- The `olderCardEntries` cache returned stale lines after a list was added to in place. It now also checks the length.
- Also covered there: D15 answers ("credit" leaves a credit that pays later purchases; "older" or no answer books the extra), set lines up and down, D7 for a purchase entered after a set, and D17.

## UI change (CardScreen) and why
- D15 (required by the approved decision): one Alert before saving a payment above what was known: "You paid $X more than Budget Geek knew you owed. Was it an older balance, or is it a credit on your card?", with the buttons [Older balance] and [Credit on card]. Dismissing it (Android) leaves the cautious reading. In that case the existing "update your balance" nudge still shows.
- D17: the first time, the card screen opens on the existing "How much do you owe on your card now?" question. No new strings for this.

## Existing-test changes
- tests/creditCard.test.mts "a bill added today with an earlier start…": owed 0 → 40 (MR-32). Logged in test-changes.md.
- tests/corrections.test.mts (also in 88d80a7) is not track K's file (D6, Setup ticks). Not judged here.
