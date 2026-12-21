# Round 3, Part A (2026-12-21): P-1, P-2, P-11, P-12, P-13, P-14

[← Money rules](README.md) · decisions: [decisions-needed.md](decisions-needed.md) · design: [round3-design.md](round3-design.md)

The user's decisions of 2026-12-21, built in the app and both reference calculators. Rules: README §8.5 (the round 3 block), §11 (round 3 fields). Calculator changes and their reasons: [model-changes.md](model-changes.md) r3-1 to r3-7. Test changes: [test-changes.md](test-changes.md). Nothing committed or deployed.

## What changed

**P-1 (card order within a day).**
- App `src/services/creditCard.ts` `baseKey`: a refund typed on another day is at the end of its day (was: the start), with a set and then a payment (RANK). `cardEvents`: a no-time refund or payment entered after a set of its own day is placed just before that set (cautiously in it, the card's D7 ruling, MR-82), unless answered "not in it".
- Models: r3-1, r3-2.
- Effect: only around answers ("older debt") and sets. Under D21 with no answer, C does not depend on the order.

**P-2 (scheduled, actual and confirmed dates).**
- App `balanceMoment.moneyDayOf`: `actualDay` decides. `lateTicksOnDueDays`: an entry with `actualDay` is never moved; a typed payment's date stands when it is on or before the holding balance; otherwise (a circle tick, or a typed date after the holding balance) a tick a balance holds counts on its due day, as before.
- `AddTransactionScreen`: for a tick the date row reads "Paid on" / "Received on"; changing it saves `actualDay` (removed if the entry is unlinked). No new question.
- B is unchanged (D7, D22).
- Not built: Apple Pay's `actualDay` (an import is already dated its purchase day and is never linked by the importer, so it would change nothing); `rv: 3` stamping (Part C, P-8): the app's reading already equals the fallback, so no version gate is needed for P-2.
- Models: r3-3, r3-4 (the calculators now use what the app is told, never the generator's hidden money minute).

**P-12 (the rest of a part-paid bill on a version-1 balance's day).**
- App `balanceMoment.legacyRestsOwed` (new): finds such rests from the migration on (rolloverFrom known). `monthSummary.dueFromEarlier`: the rest still unpaid is owed (Due). `savings.carryOf` (legacy months): the month keeps the whole bill in its total, and the rest is rollover.
- Example #749 (BHD): B 146.867, Due 141.995 (rest 52.352 + January's 89.643), S 94.515, R 52.352, L −89.643, A unchanged. After paying the rest: B 94.515, Due 89.643, S 94.515, L −89.643.
- Models: r3-5, r3-6. The six R-6 oracle files now agree (app = model.ts = model2.ts).

**P-13 (dismissing is not reversing).**
- App `recurring.withStandingYes` (new, read-only): a skip never erases a standing "Yes, already in this balance" (answers the migration recorded as the released app's, `sameDayBy` v1, do not count). Used in `summarizeMonth` and `billLinkOf`.
- `balanceMoment.standingYesOf` and `reversedSameDayAnswers` (new).
- `useDeleteTransaction`: skipping an occurrence answered Yes asks "You said {{name}} was already in your balance of {{date}}. Skip it anyway?" with **Keep it** / **Skip it**. Skip it stores No and `sameDayChanged`, then skips; Undo restores both.
- Database rules: `sameDayChanged` (a number per occurrence, not in the future). **Deploy is the user's.**
- Not built: the "Already in this balance: Yes · Change" list on a balance entry (round3-design §9 "Change answer"). The Skip it path is the explicit reversal in this part.
- Models: r3-7. #10750: without the reversal B 1,946.214 (the Yes stands); with it B 1,933.155.

**P-11, P-14:** no change. Pinned: P-11 (in question, B stays), P-14 KWD −88.304 and USD −88.31 exactly. E79 (−18,150) stays pinned by "D23 (E79)" until Part B.

**Generator** (`tests/money/gen.ts`): about a third of late ticks by hand carry `actualDay`, and about half the skips carry `reversal`. Both are chosen from the event's own data, so the random stream, and with it every other event, is unchanged.

**Adapter** (`tests/money/toApp.ts`): `actualDay` saved as the "Paid on" edit does; a `reversal` skip applies `reversedSameDayAnswers` first.

## A reading settled with the concurrent legacy-balance work
A payment typed with the item's name: its typed date is its actual day when it is on or before the balance that holds it (and when no balance holds it). A typed date after the holding balance cannot be when its money moved (it was in that balance), so it counts on its due day (triage-2 R2 keeps passing). Before the migration, a payment typed after a version-1 balance was counted on top of it (§10.2 M3 (a)) at its own date (#1685). A circle tick of that era was stored on its due day by the released app (#1620 stays as it was; its adapter dating is Part D).
