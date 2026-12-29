# Fix log, round 2: fix-card (D21, class C)

Stage: fix-card, 2026-12-17. Scope: D21 (README §8.4), class C, MR-33 interplay, the card part of the 11 entry-method (P6) failures, the P3 card invariants, and README §10.5 item 2. Files owned: `src/services/creditCard.ts`, `src/screens/CardScreen.tsx`, the card parts of the AddTransactionScreen / QuickAddScreen save paths. Nothing committed or deployed; no package changes; no model changes; no new strings.

## What changed in the app

1. **D21 in `creditCard.runCard`.** What is owed is one signed figure: purchases − refunds − payments from the last set.
   - A refund comes off what is owed first; beyond that it is a credit (never clamped).
   - A payment is measured against the verified debt, max(owed, 0), at its moment, after refunds (the old code measured against purchases only, leaving refunds out: class C).
   - The extra above it is a **credit by default**. It becomes "Older card balance paid" only with `cardExcess: "older"` (the person said they owed more). Then owed after = min(owed, 0), so an earlier credit is kept.
   - Unanswered extras are still listed in `unanswered`, so the D21 question is asked once when the payment is saved (`paymentExcess`, `entryQuestions.withCardExcessAnswer`, unchanged).
   - `beyond` and the older-card lines now come only from confirmed extras (and sets).
2. **`showsUnseenDebt`.** A payment never nudges for a new bank balance: its extra is a credit or confirmed older debt (D21 points 3 and 5). A set above what was known still nudges.
3. **D7 for the card set (A.1.4), arrival.** "Entered after the set" now means it reached the budget after the set: by the server's `savedAt` when both entries carry it (as `balanceMoment.cameAfter` does), else by `createdAt`. A partner's purchase made at 18:12 and synced at 18:19 is outside a set typed at 18:17. Found as P6 #78342.
4. **README §10.5 item 2, the question at the update.** New `excessesBeforeUpdate(transactions, recurring, now, rolloverFrom)` lists card payments saved before the update (`createdAt` < rolloverFrom) whose extra was never answered. `CardScreen` asks about one per visit, oldest first, using the existing alert (`askCardExcess`), and remembers on the phone (`card_excess_asked`) which ones it has asked. An answer writes `cardExcess` on that entry only. If the question is dismissed, the entry stays a credit and nothing is written. A budget made by version 2, or one not yet updated, is never asked.
5. Comments in CardScreen, AddTransactionScreen and QuickAddScreen say D21 instead of D15 (no code change there).

## Regression tests

- **Activated in `tests/regressionsDecisions.test.mts`.** Each one failed with `REGRESSION_STRICT=1` before the fix and passes after; only its todo wrapper was removed:
  - D21 confirmed older debt;
  - D21 point 3 default credit;
  - P6 #15280 (GBP);
  - P6 #8815 (KWD);
  - P6 #78342 (card set order);
  - P3 addThenDelete (card answer);
  - P3 cardPayL (D21).
- **Already active and still passing:** D21 E73 and D21 point 6 (MR-33).
- **New file `tests/regressionsCard.test.mts`.** Four todo tests, each failing with `REGRESSION_STRICT=1`, plus one active test:
  - **X** (two tests): a card purchase, or a refund to the card, dated in an earlier month and entered after a later month's balance.
  - **Y:** a card payment entered ahead for a balance's own day.
  - **D-older:** the same numbers whichever way a purchase was entered, around a payment answered "older debt".
  - **Active:** §10.5 item 2, `excessesBeforeUpdate`.
- **Older tests changed under D21:** 11. Each has a row in [test-changes.md](test-changes.md) tagged "(fix-card)". Where an old test was about older debt, its input now carries the person's "older" answer and its expected values are unchanged. The unanswered (credit) case was added beside it with hand figures.
- **MR-33 (regressions4) did not conflict with D21** and was not touched.

## Property runs, 300 scenarios (New York 300 + Auckland 30 = 330)

"Before" is the live tree at the start of this stage. "After (mine)" is the baseline src with only this stage's files changed, so the effect is this stage's alone. "After (live)" is the live tree at the end, which also has other stages' work in progress.

| Property | Before: fail / evaluated (failed checks / checks) | After (mine) | After (live) |
|---|---|---|---|
| P1 | pass | pass | pass |
| P2 | 329 / 330 (15,546 / 97,632) | 329 / 330 (15,138 / 97,632) | 153 / 330 (4,861 / 97,632) |
| P3 | 264 / 330 (688 / 39,363) | 66 / 330 (154 / 39,357) | 85 / 330 (258 / 39,413) |
| P4 | 2 / 219 (2 / 13,885) | 2 / 219 (2 / 13,885) | pass |
| P5 | 41 / 330 (331 / 3,768) | 41 / 330 (331 / 3,768) | 24 / 330 (112 / 3,768) |
| P6 | pass | pass | pass |
| P7 | 301 / 330 (822 / 16,009) | 301 / 330 (823 / 16,006) | 13 / 330 (15 / 18,630) |
| P8 | 67 / 330 (170 / 1,812) | 65 / 330 (164 / 1,812) | 36 / 330 (50 / 1,735) |
| P9 | 66 / 66 (66 / 140) | 66 / 66 (66 / 140) | 2 / 66 (4 / 611) |
| P10 | 119 / 234 (595 / 11,400) | 118 / 234 (591 / 11,400) | 117 / 234 (576 / 11,400) |
| P11 | 31 / 114 (34 / 342) | 31 / 114 (34 / 342) | 31 / 114 (34 / 342) |

Card figures:

- **P2 field C:** 125 failed checks before, 2 after (mine) and 2 after (live).
  - Before, by tag: cardCreditD21 90 (19 scenarios), d22Delete 18 (2), d19Unanswered 14 (1), applePayReimport 2 (1), migratedMidMonth 1 (1).
  - The 2 left are class D (below).
- **P3 cardPayL:** 662 of 951 checks failed (261 scenarios) before; 129 of 951 (51 scenarios) after.
  - All 129 are at moments before card tracking (Dec 1, 2026): 103 of 866 in New York and 26 of 85 in Auckland.
  - That is A.4.10, still open (below).
- **P6 on the 11 original failures of the 110,000 run.** Baseline generator, same seeds, live app.
  - 7 pass: 3683 and 8815 in both zones, 78342, 84322, 89680.
  - 4 fail: 15280, 24514, 72939 and 85595 (New York). Each full scenario answers the payment "olderBalance"; the shrunk examples had dropped that answer. Root cause D-older below.
- **Denominator, P2 C checks in New York 300 (live):** 4,175.

## Remaining card discrepancies, by root cause

Monetary errors are in each scenario's own minor units, so currencies are mixed. "Over" means the app's spendable figure is above the rule's.

| Root cause | Where in the app | Frequency (300-run) | Direction | Max / median / p95 | Smallest example | Severity | Owner |
|---|---|---|---|---|---|---|---|
| **X.** A card purchase or card refund dated in an earlier month and entered after a later month's balance. The pinned carry (`correction.ts` carriedAt) gets on top only entries with a bank effect (`balanceMoment.notHeldSince`/`isAfterBalance` skip card entries), so the earlier month's result never sees it | balanceMoment.ts / monthSummary.carriedOf | 4 of 330 scenarios (#122, #137, #164, #232 New York); 18 L checks | purchase: over (L, A, R by the purchase; B too); refund: under | L: 67,329 / 16,865 / 67,329 | `regressionsCard` "X" tests: 50.00 purchase for Dec 30 entered Jan 3 after a Jan 2 balance: app L 100,000, rule 95,000 | medium: overstates by the whole purchase until next month's balance | D22 / balances stage |
| **Y.** A card payment entered ahead for the day a balance is then given, before its money moved. The app takes it as inside the typed figure (C drops, B keeps the money) | balance / D19 code | 2 scenarios (#15 New York and Auckland, #171 New York); 9 L checks | over | L: 286,336 / 286,336 / 286,336 | `regressionsCard` "Y": app L 100,000, rule 80,000 | high: overstates by the whole payment | D19 stage; the README must also say whether D19's "spending entered ahead" covers a card payment (the models give B 80,000 / Due 0; a debit spend ahead gives B 100,000 / Due 20,000; L = A = 80,000 either way) |
| **D-older.** Order within a day once a payment's extra is answered "older debt". A manual entry has no time and is ordered by when it was typed; Apple Pay and partner entries keep their purchase time | `creditCard.baseKey` | 4 of 108,372 P6 scenarios of the 110,000 run | depends on the ruling. Relative to manual, Apple Pay/partner give a lower C | C: 10,067 / 3,955.5 / 10,067 (4325 GBP, 3586 KRW, 10067 USD, 601 USD) | `regressionsCard` "D-older": manual C 3,000 / L 47,000; Apple Pay C 0 / L 50,000 | low: needs a confirmed older debt and a same-day purchase that arrives late | **the user**: extend PROPOSED P-1 ("a purchase that reached the budget after a payment answered older debt is after it", the cautious order, as for a set), or rule otherwise |
| **Class D, set.** A card purchase entered ahead for a later day and a set typed that day. The app puts it at the start of the day (inside the set). The model orders by the scenario's hidden real minute | `creditCard.baseKey` vs `model.ts` runCard | 1 scenario (#78), 2 C checks | over | C: 5,456 / 5,456 / 5,456 | seed 20261216 #78 (purchase entered Nov 30 for Dec 5, set Dec 5 18:43) | low | **the user** (PROPOSED P-1, not approved). The models use the real minute, which P-1 says they must not |
| **A.4.10.** A card payment dated before card tracking. The app (and the model's reading A.4.10) books all of it as older card balance paid; the P3 probe expects D21's credit | `creditCard.paidBeforeTracking` | 51 scenarios, 129 of 951 cardPayL checks, all before Dec 1, 2026 | under | 7,003 / 703 / 7,003 | P3 cardPayL at any check moment before Dec 1, 2026 (#3 New York, Oct 26) | low: such a payment can only be typed now for a past date | **the user** (README A.4.10 says "to be settled with the user"); then the harness (P3 probe) or the app follows |

Card amounts also appear in 21 other failing scenarios (New York 300). There the card only changes the size of mismatches whose cause is elsewhere: D20 legacy months (#50, #78), the D3 S/R split (#152), and D23 Short/most (#36, #42, #47, #70, #85, #140, #154, #156). Removing every card event from those scenarios leaves the same failing fields. None of the 21 has a C mismatch.

Overstate versus understate among the remaining card root causes:
- Overstate: X (purchase) 18 checks, Y 9, class D 2.
- Understate: X (refund) has none in the run, only in the regression test; A.4.10 has 129.
- D-older is neither until it is ruled.

## Time zones

The card tests were run strictly in Honolulu, Auckland, New York and UTC: the activated D21, P6 and P3 tests, the changed older tests, and the new file.

- Every D21, P6, P3 and older card test passes in all four zones.
- The only failures were the expected todos, and they fail identically in every zone: X ×2, Y, D-older, D22 point 5 (D20), and MR-28 (D20).

## Checks at the end

- `npx tsc --noEmit` is clean.
- With only this stage's changes (baseline src plus these files), `npm test` gives 920 tests, 793 pass, 5 fail, 122 todo. None of the 5 comes from this stage:
  - #117 and #50, which the D20 stage owns;
  - two D24 tests that another stage changed ahead of its own fix;
  - one environment artifact (`firebase-functions` is not installed in the copy).
- On the live tree, `npm test` is red because other stages are still editing `monthSummary`, `savings`, `savingsPlan` and `migrations`. None of those failures is in a card test.

## NEEDS FROM OTHER STAGES

1. **D22 / balances.** Fix X: in `balanceMoment.notHeldSince` (or `carriedOf`), card purchases (−) and card refunds (+) dated in an earlier month and arriving after the balance always come on top of the pin. They have no bank effect, so no balance can hold them. Then activate the two X tests in `tests/regressionsCard.test.mts`.
2. **D19 stage.** Fix Y (an entered-ahead card payment is not inside K unless answered Yes) and activate the Y test. The rules stage should add the reading for a card payment entered ahead on day(K) to Appendix A.
3. **Rules and the user.** Rule on D-older (P-1 extension), class D for sets (P-1), and A.4.10 (pre-tracking card payment). Until then the D-older test stays todo and P3 cardPayL keeps its 129 pre-tracking failures.
4. **D20 stage.** MR-28 (regressions4) is still todo for the D20 reason in its note. Its card part (`needsCardBalance`) passes.
5. **Optional wording.** `entryAlerts.askCardExcess` uses "Was it an older balance, or is it a credit on your card?" with [Older balance] [Credit]. README D21 point 3 words it "Is it a credit on your card?" with **Yes, a credit / No, I owed more**. The meaning and the stored values are the same. Changing the wording needs new strings in all 10 locales (entryAlerts is not this stage's file).
