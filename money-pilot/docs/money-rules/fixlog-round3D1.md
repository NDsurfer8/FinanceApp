# Round 3, Part D1 (2026-12-21): P-4, Part C's explanation lines, generator coverage

[← Money rules](README.md) · decisions: [decisions-needed.md](decisions-needed.md) · design: [round3-design.md](round3-design.md) §3, §9

The user's decisions of 2026-12-21 (P-4 approved; P-13 and the explainability requirement "every financial decision reversible and explainable"), built in the app and both reference calculators. Calculator changes and reasons: [model-changes.md](model-changes.md) r3-14 to r3-17. Test changes: [test-changes.md](test-changes.md) D1-1 to D1-7. Nothing committed or deployed.

## What changed

**P-4 (late pay and overdue bills at a balance).**
- `correction.answersOf`: late items (repeating occurrences due before today, paid or received by hand) keep their answers in `sameDayIn`; late pay asked is listed in `lateAsked` (a record, at most 12 ids). A Yes ticks the item as a `sameDayTick` dated on its due day (P-2: inside the balance, the due day).
- `CatchUpScreen` (Update balance): late pay moves into the existing "Already in this balance?" Yes/No group and starts unanswered; a late bill keeps its tick, which now starts unanswered too (ticked = Yes). No row is added.
- `balanceMoment.lateAnswerOf` (new) and `itemAnswerOf` (new): D19 point 3 across the balance of the item's own day and every version-2 balance of a later day of its month: a Yes settles it; otherwise the newest asking balance's answer counts. Read in `sameDayReading` (late pay not answered: in question; a late bill's Yes: paid on its due day, also after "Change") and `insideOf` (a later tick follows the answer, D19 point 5).
- Not asked again when the app opens (only today's items are, D19 point 4); listed again at the next balance.
- Not built: late items of an earlier month (within 31 days). Both defaults are cautious there: a bill of an ended month stays owed (D8), late pay of an ended month is out of L (§4.1).

**Part C's explanation lines.**
- Share budget: the permanent P-8 line under a partner still writing with an older app (and, for a partner who joined, about the owner). Reuses `partner.old_version`.
- Card: under each answered card payment, "Older debt: X · Change" or "Credit on the card: X · Change"; Change asks the D21 question again (with "Part of it"); dismissing it changes nothing.
- How Today: one line "Held: X may be a duplicate" for each income of the month waiting for the duplicate answer.
- **Not built:** Q-B for a pay occurrence ticked early. An early tick already counts the pay as money in hand when it is made (the existing "arrived early?" confirmation); what "its day" means for the D7 question there (the scheduled day, after the balance, or the tick's day) is not settled by the design. Question for the user, below.

**Generator coverage** (`tests/money/gen.ts`; every choice from the event's own data, `hashLate`, never a random draw, so no other event of any scenario changes). In 2,000 budgets of seed 20261216: 1,145 late answers (379 Yes), 260 duplicate answers (232 Same one, 28 Different), 69 "Part of it", 79 changed answers. Adapter and types: `changeSameDay` (new event, `withChangedSameDayAnswer`); late items passed to `answersOf`.

**Harness alignments** (no expected value loosened): P11 reads an answer changed before the tick (D1-6); the generator contract accepts late answers (D1-3); #50469's test finds its balance by day and figure (D1-2).

## Found and fixed during this part (by the 2,200-budget sample)
- #20 / #469 / #1553 / #1815: a late bill answered No and changed to Yes had no tick, and the app ignored the Yes. Fixed: a late bill's Yes reads as paid on its due day.
- #226 / #271: an item answered No at its own day's balance and Yes late at the next balance: the models followed the first answer. Fixed in both models (r3-17): D19 point 3 across both kinds of balance.
- #1498: late pay ticked before a balance, the tick deleted after it: the app counted the pay as expected again (+5,701.99 to L); the models read it in question (P-11's reading). Fixed in the app: every later balance of the month governs late pay still unsettled.
- #348 (P11): an answer changed after the balance; the property read the old one. Harness alignment (D1-6).

## Open (README gap, kept as a permanent todo test)
- **#163, #384, #1388, #1829:** the rest of a bill answered "Yes, already in this balance", paid after the balance with a lower tick in between. The models read the rest as new money (B − rest); the app, by Part A's P-2 reading (a typed payment dated after the balance that holds the item moved on its due day), as inside (B unchanged). The models' own code marks this "AMBIGUITY". Test: regressionsRound3D1 "README gap (D1 sample #163)" (todo; fails under REGRESSION_STRICT=1). These 4 budgets are the whole net change of P2 (+1 budget, #163 in two zones, one other gone) and P10 in the sample.

## Checks (final tree)

| Check | Before D1 | After D1 |
|---|---|---|
| tsc | clean | clean |
| npm test | 1,188 tests, 1,139 pass, 0 fail, 0 skipped, 49 todo | 1,198 tests, 1,149 pass, 0 fail, 0 skipped, 49 todo |
| Strict, regression files (failing, all todos) | 8 | 9 (+ the #163 gap) |
| Strict, saved examples (found/) | 32 of 357 still fail | 31 of 357; 326 locked (+ P8_verdict@most_d19YesThenSkip-t2.json) |
| i18n | in sync | in sync |
| functions | 50/50 | 50/50 |
| Rules emulator | 28/28 | 28/28 (with a `lateAsked` assertion) |
| Calculators, 500 budgets | 0 disagreements (6,992 moments) | 0 disagreements (6,992 moments) |

Sample (seed 20261216, 2,000 New York + 200 Auckland; failing budgets / failed checks):

| Property | Before D1 | After D1 |
|---|---|---|
| P1 | 0 / 0 | 0 / 0 |
| P2 | 341 / 8,274 | 342 / 8,340 |
| P3 | 306 / 772 | 306 / 772 |
| P4 | 0 / 0 | 0 / 0 |
| P5 | 6 / 28 | 6 / 28 |
| P6 | 0 / 0 | 0 / 0 |
| P7 | 52 / 57 | 52 / 57 |
| P8 | 68 / 76 | 68 / 76 |
| P9 | 48 / 89 | 48 / 89 |
| P10 | 43 / 134 | 43 / 131 |
| P11 | 0 / 0 | 0 / 0 |

## Translations (machine-drafted, unreviewed)
`dup.held`, `card.answer_older`, `card.answer_credit` in ar, de, es, fr, hi, ja, pt, ru, zh.
