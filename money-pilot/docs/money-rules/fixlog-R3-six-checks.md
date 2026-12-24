# Fix log: six checks on the round-3 freeze (it3, 2026-12-22)

Suite 2 (tests/money/finalChecks.ts, 8,000 scenarios: seeds 20261216 and
762764649 × New York, Auckland, Honolulu, UTC) on freeze ecdedacd… reported
non-informational failures that the previous freeze (it2, before round 3)
did not have. Every one was reproduced and traced. Two are app fixes; the
rest are checks written before the round-3 decisions, now brought in line
with them. Each updated check asserts the exact value the decision gives
(stricter, never weaker). No expected value was changed to pass.

| Sub-check | it3 fails (scenarios) | Cause | Kind | Fix |
|---|---|---|---|---|
| C1.retype, C1.retypeTwice | 8 (3) | the same balance typed again changed later figures | app | balanceMoment `lateAnswerOf`/`sameDayAnswerOf` (newest answer by when it was given or changed) and `insideOf` (a newer answer No holds for the earlier balances) |
| C4.persist | 271 (262) | the stored answer was changed by the person's own "Change" (changeSameDay, 269) or "Skip it anyway?" reversal (2) | check stale vs P-13 | end value must equal the answers with exactly those reversals applied in order; `sameDayChanged` must list exactly those keys |
| C4.stored | 13 (13) | 12: the item was settled by an earlier answer Yes (as changed by "Change") and not asked again; 1: settled before the balance by a pay Quick add saved for that occurrence | check stale vs D19 point 3 / P-13; harness | settled-by-Yes items must have no answer stored at K (asserted); an occurrence the app saved an entry for before K is exempt as D19 point 1 already exempts a tick |
| C5.synthLegit | 328 (314) | 320: a deleted pay tick for late pay (due before K's day): Exp stays unchanged, the pay is in question at K (P-4); 4: the occurrence was answered Yes at a balance, so deleting the tick moves nothing; 2: P-6 "Part of it" (split) answers | check stale vs P-4, D19 point 3, P-6 | the exact deltas: late and unanswered: Exp 0; answered Yes: Rcv/Exp (Due/L) 0; split counts as an older debt as "Older debt" does |

## App fix 1: the newest answer (README D19 point 3, §8.5 P-13)

`balanceMoment.lateAnswerOf` and `sameDayAnswerOf` took "the newest asking
balance's answer" by the balance's moment. When an answer was changed with
"Change" (P-13) after a newer balance had been typed (one that, at the
time, did not ask about the item because a Yes settled it), the newer,
unanswered balance outranked the person's change: the pay read "in
question" instead of "No". The newest answer is now the one given last:
an answer changed on purpose counts from when it was changed
(`sameDayChanged[id]`). Seed 762764649 #25601 (Auckland) and #50314
(Honolulu): the balance typed again moved Exp by 28,069 and B by 168,029
minor units.

## App fix 2: an answer No holds for the balance it was given with (README D19 point 3, §8.5 P-4)

`balanceMoment.insideOf` followed a balance's own answer only when that
balance was the newest asking one. With the same balance typed again (an
identical, newer balance that asked again and was also answered No), the
older one fell back to D7's cautious reading of unanswered income
(inside), so `lateTicksOnDueDays` moved the later tick back to its due
day, into the previous month: April's Received fell by the whole pay
(seed 762764649 #694, New York: 695,675 minor units). Now an answer No given with
this balance or after it was made says the money had not come by this
balance: a tick made after it is not inside it.

## Tests

tests/regressionsSixChecksR3.test.mts: R3-SC-1 and R3-SC-2 (hand-worked
scenarios for the two app fixes, four zones; both fail on the it3 code and
pass with the fix), R3-SC-3 to R3-SC-6 (the updated checks on the
generated scenarios where they failed: each must evaluate and pass).

## Round 2 of this stage (2026-12-22): no loosening, duplicate ticks

**The three loosenings of the first pass are removed.** Each is now an exact assertion:
- C5.synthLegit, a deleted pay tick whose occurrence a balance holds an answer for (none Yes): the newest answer of the balances that ask about it (later days of its month; an answer changed on purpose counts from when it was changed) decides: No, Exp moves by the scheduled pay; not answered by the newest, Exp does not move (in question, P-4).
- C5.synthLegit with P-6 "Part of it" (split): C must move exactly as the reference model (model.ts) moves it for the same change (the older-debt portion stays as answered, the rest is a card credit). Without a model the check is an error, never skipped.
- C4.stored: no exemption for an entry saved for the occurrence; #25012 is now an app fix (below) and passes as stored.

**App fix 3: the same pay typed again the day it was ticked (Q-A).** `recurring.settledMatchOf` made a pay typed again for a settled occurrence a possible duplicate only when that occurrence was due on the entry's day, whenever a later open occurrence also fitted. A pay ticked late (Dec 15's, ticked Dec 17) and typed again in Quick add the same day (Dec 17) was linked to the next pay (Dec 22) as received early, which is the case Q-A describes ("Today the app links your entry to the *next* Salary"). Now a tick made on the entry's own day also makes it a possible duplicate: held until answered (requirement 4). Rent typed on Dec 28 with December's rent ticked on Dec 1 is still January's rent paid early (D10), never asked.

**Adapter (tests/money/toApp.ts), as the app works:** a "Which amount is right?" answer that names an entry answered "Different", in the app or in the scenario, is never asked (TickConflictAsker lists linked entries only; round3-design §1.5). Nothing is re-linked or deleted by hand for it.

**Reference calculators:** r3-34 and r3-35 (model.ts), in model-changes.md with their rules and hand figures. A wider r3-35 (an amount typed again that fits nothing settled read as an ordinary entry in both models) was tried and withdrawn: the app saves such an entry either as ordinary income or, when D10 finds a later open occurrence, linked to it as that pay received early, so no single reading matches it, and it split the saving shares three ways (#4922, #6264, #7751, #3838, #3868).

**Tests:** R3-DUP-1, -2 and -4, each hand-worked in four zones and asserted in the app, model.ts and model2.ts: pay and bill typed again, unanswered, "Same one" and "Different"; "Different" followed by a D11 answer. R3-DUP-1 and -4 fail on the it3 code. R3-DUP-2 pins behaviour that was already right.

## Round 3 of this stage: Q-B and D10 owed first (rules already decided)

- **Q-B (r3-36, r3-37).** Income entered ahead, answered "not yet" at its day's balance, then confirmed after a later balance of its month, is inside that later balance until D7 is answered, in both calculators as in the app (round3-design §2). Fixes 20261216 #1647 (model2.ts raised B) and 762764649 #2379 (model.ts raised B, ordering by the confirmation's own time).
- **D10 owed first (r3-38, r3-39).** A payment typed for an occurrence already settled, with exactly one open occurrence that fits and is due by its day, pays that one, in both calculators as in the app. Fixes 20261216 #1030 (Due one rent apart, app vs both calculators). The generator is unchanged.
- **Due in the comparisons.** Due is already a compared field in every comparison: the two-calculator comparison (moneyOracles FIELDS), P2 (properties SCALAR_FIELDS), the customer check C7 (FIELDS) and C5.synthModel. #1030 could only show in the app-against-calculator checks because both calculators read it the same way. Nothing to add.
- **Found by the comparison while doing it, fixed before the final run:** the first owed-first pass also renamed the other person's circle on an occurrence already ticked (the app enters nothing for it, D11), which split the two calculators on 4 scenarios and reopened the locked saved failure P8_verdict@most_partnerDuplicateTick; and model2.ts's Q-B posting was still ordered by when the confirmation was made (4 scenarios, model.ts agreeing with the app). Both are corrected in r3-37 and r3-38/r3-39.
- **Tests:** R3-QB-1 (unanswered, unanswered with the confirmation dated before the balance, answered No) and R3-D10-1, hand-worked in four zones and asserted in the app, model.ts and model2.ts. Both fail on the it3 calculators.

## Round 4 of this stage: pay typed again the same day (the user's decision of 2026-12-23)

- **App:** recurring.settledMatchOf (via payTickedThatDay) makes pay typed again the day a tick of that occurrence was made a possible duplicate whatever its amount; billLinkOf then never links it ahead. (Corrected after customer #508: "that day" is the day it is typed, and a pay still owed comes first; see below.) duplicates.ts: `samePairKeepOf`, `needsAmountChoice`, `withDupKeep`; countedEntries counts the chosen record of the same person's "Same one" pay (not chosen: the smaller). AddTransactionScreen: after "Yes" with another amount, D11's "Which amount is right?" (existing text); after "No" for pay, no D10 run (never linked ahead).
- **Adapter:** a D11 answer naming either record of the same person's "Same one" pay sets the amount chosen (`dupKeep`).
- **Calculators:** r3-40 to r3-43 (model-changes.md).
- **Translation keys:** none new. The question is the existing `dup.question_tick`; the amount choice is the existing `home.tick_conflict_question` with the two amounts as buttons.
- **Tests:** R3-PAY-1 (unanswered; Yes with the amount not chosen, each amount chosen, and typed lower; No; Yes then Change to No) and R3-PAY-2 (ordinary income and a later-day retype are never asked), four zones, app and both calculators for R3-PAY-1. R3-PAY-1 fails on the it3 code.

## Open (not changed here): need a decision

Two-calculator comparison after round 3 of this stage (10,000 scenarios × 2 seeds): 66 + 5 = 71 disagreements in 4 scenarios (it3: 162 in 8). Three are the documented gaps (#4378 R-4, #6328 same-day share order, #6126 part-paid bill on a released-app balance's day). One, #5844, was with the user and is now built (round 4). bin/oracls.cjs labels by a fixed list, so this classification was done by hand.

1. **Pay typed again with an amount that fits nothing settled (20261216 #5844).** recurring.settledMatchOf calls it a possible duplicate only at the scheduled amount or the first payment's. Otherwise the app saves an ordinary income entry, or, when D10 finds a later open occurrence within 7 days, links it to that occurrence as received early, the reading Q-A set out to stop. model.ts reads it as a second tick of the same occurrence (the smaller amount counts once); model2.ts as a plain tick. Decision needed: should the possible-duplicate test for pay cover any amount (e.g. $1,990.00 against a $2,000.00 paycheck ticked that day), or should D10 not link it ahead?
2. *(Done in round 3 of this stage.)* **Q-B: income entered ahead, answered "not yet" at its day's balance, confirmed after a later balance (20261216 #1647, 762764649 #2379).** The app reads it inside the later balance until D7 is answered (balanceMoment `insideOf`, round3-design §2 default). model2.ts raises B in #1647 (a confirmed amount different from the one entered); model.ts raises B in #2379 (a confirmation dated before the later balance but entered after it). Both calculators need the §2 rule written in; not done here.
3. *(Done in round 3 of this stage.)* **App vs both calculators, not in this comparison: D10 links a typed bill to an unpaid earlier occurrence (20261216 #1030).** "Rent" typed Dec 11 is linked to November's unpaid rent (money owed), while the scenario names December. B agrees in all three; Due differs by one rent. The generator or both calculators need D10's "owed first" rule.

## it4 customer regression: 20261217 #508 (2026-12-23)

**Symptom.** From Feb 2 2029 08:00 the app's B, R and L were 471,746 below model.ts, model2.ts and the bank (60 failures; 1 on it3).

**Root cause.** src/services/recurring.ts `settledMatchOf` (round 4): `payTickedThatDay(ticks, day)` used `day`, the new entry's *date*, not the day it was typed; and the round-4 line `if (owed && !(type === "income" && found?.sameDay)) return undefined` let the same-day rule override money owed. Salary twice a month (30th, 31st): Jan 30's was ticked on Jan 31; Jan 31's was typed on Feb 2, dated Jan 31. The Jan 30 tick was made on Jan 31, the day the new entry is dated, so it read as "ticked that day", and the override held it as a possible duplicate of Jan 30's although Jan 31's pay was open and due. Both calculators only look at ticks of the same occurrence, so they counted it.

**Fix.** `MatchInput.madeAt` (when typed): the same-day test uses that day (QuickAddScreen and AddTransactionScreen pass now, an opened entry its createdAt, duplicateFieldsOf the entry's createdAt, the adapter the scenario's moment). Money owed comes first again (`if (owed) return undefined`), so D10 asks which pay it is. The calculators follow (r3-44, r3-45): typing day, and no same-day duplicate while another occurrence of the pay is owed.

**Test.** R3-PAY-3, two hand-worked shapes in four zones, app and both calculators: B $5,100.00. #508's shape fails on the it4 code.
