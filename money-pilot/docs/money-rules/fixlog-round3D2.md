# Round 3, Part D2 (2026-12-21): the legacy-balance decision

The user's decision: "Preserve the original reconciled bank balance and all verified historical financial facts. Apply the updated financial rules to derived calculations, including available spending, bill reservations, payday protection and daily allowances. Do not preserve incorrect legacy calculations simply for backward compatibility." Worked cases: [legacy-balance-cases.md](legacy-balance-cases.md). Nothing committed or deployed.

## What changed
1. **§10.2 M3 (a)** (`src/services/migrations.ts`, `countedOnTopAtUpdate`, `ownDayOf`): an unanswered entry made after a balance the released app saved is marked "on top" (`inBalance: false`, `inBalanceBy: "v1"`) only for money out (or no bank effect), and for money in whose own date (P-2: `actualDay`, or a typed entry's date; a tick has none) is a later day than the balance's. Other money in stays unanswered: D7's cautious reading holds it inside. (Changes 1 and 2 of legacy-balance-cases.md §3.)
2. **Models** r3-18 to r3-20 (`model.ts` `absorbed`, `tickMoney`; `model2.ts` `countsAfter`, tick moment), logged in model-changes.md.
3. **Change 3 (V from the re-read correction): no code needed.** The #1685 Mar 1 variant's hand figures come out as they are: since MR-84 the legacy months read the correction through the balance's anchor.
4. **Step M5, rules version 3** (`RULES_VERSION = 3`; `v1MarksToClear`, `M5`): on a budget migrated at version 2, the "v1" marks on money in that the decision reads as inside are taken off once (`inBalance`/`inBalanceBy` cleared only where they still read `false`/`"v1"`). A user's answer and money out are never touched; a second run writes nothing; `withBalancesAnchored` applies M5 in memory until its write lands. The user's own account (migrated 2026-12-21 11:11) will get it on the next open. Rules emulator: version 3 accepted, back to 2 refused; the entry written back without its mark accepted (no rule change).
5. **Adapter** (`tests/money/toApp.ts`, circle tick): a tick made before a legacy budget's update for another month's occurrence is dated its due day, as App Store 1.1.1 did (`useBillPayment` at 86b2dd4).
6. **Plan writes** (`savingsPlanSync.ts` `commit`): a PERMISSION_DENIED with the plan's revision unchanged is the rules refusing the change itself: stop after one refusal (was 5 per load). A refusal because the revision moved (a partner wrote first) is still retried on top.
7. **`budgetReminders.ts`**: `import { …, type BudgetStatus }`; the startup-coverage loader's test-only rewrite is gone.

## Tests
- `tests/regressionsLegacyBalance.test.mts`: all 7 active and passing; the 3 former todos fail before D2.
- `tests/regressionsRound3D2.test.mts` (new): 4 active (2 fail before D2, 2 guards) and 3 todos (MR-85 to MR-87, below).
- `tests/regressionsStartupCoverage.test.mts`: new "Plan writes (D2)" test (5 refusals before D2, 1 after; a real conflict lands); the 6 startup tests still pass.
- Expected values changed by the decision (D2-1 to D2-6 in test-changes.md): model tests 81 and 93, the model-2 M3 (a) example, the version (2 → 3) in four places, MR-84 #50's migrated figure (332.93 → −758.96: the Dec 10 pay of 1,091.89 ticked after the released app's Dec 11 balance of 474.00 is inside it), and P9's literal version.
- 3 saved examples now pass and are locked (329 listed).

## Open findings of D2's sample (todo tests, not fixed)
- **MR-85** (#225): income entered ahead and confirmed after a released-app balance is read on top by the app's month rows; the decision and both models read it inside. The anchor alone does not carry it (an attempt to read the confirmation "as of the balance" in `balanceJustAfter` changed the anchor but no figure, and was reverted). For real 1.1.1 data there is also no `confirmedAt`, so the app cannot tell a confirmation before the balance from one after it.
- **MR-86** (#691, and most of the other new sample failures): exposed by the adapter's faithful 1.1.1 dating. A circle tick of another month's occurrence, made before the update and not held by a balance, is dated its due day by 1.1.1; the app counts it in that legacy month (savings), P-2's fallback (and both models) count it when it was confirmed. A pre-existing gap with real 1.1.1 data, invisible while the adapter wrote version-2 dates.
- **MR-87** (#1032; #771 the same shape in P8): with the decision's reading, A becomes negative while Today's amount stays positive (P2 agrees on A at the check days).

## Checks (final tree)
- tsc clean; npm test 1,206 tests, 1,160 pass, 0 fail, 0 skipped, 46 todo; i18n in sync; functions 50/50; rules emulator 28/28.
- Strict: regression files 9 failing (all todos; was 9: −3 legacy todos activated, +3 D2 open findings); saved examples 28 still failing of 357 (was 31), 329 locked.
- Calculators: 0 field disagreements in 500 scenarios (6,992 check moments).
- Replay harness (MR-84 style, seed 20261216, 222 legacy owner + 60 shared opens, old rules then new, two opens each): with the app's reading, 0 figure changes across opens and 0 within an open.
- Sample (seed 20261216, 2,000 New York + 200 Auckland), pre-D2 → D2, failing scenarios / failed checks: P1 0/0 → 0/0; P2 342/8,340 → 352/8,826; P3 306/772 → 306/772; P4 0 → 0; P5 6/28 → 8/18; P6 0 → 0; P7 26/57 → 26/57; P8 68/76 → 67/71; P9 48/89 → 345/449 (345 scenarios were P9's literal "version 2", now fixed to RULES_VERSION; the history sub-check 89 → 104 checks, 48 → 59 scenarios, not classified one by one); P10 43/131 → 43/133; P11 0 → 0. P2's new failures: #225 (MR-85) and the MR-86 class; P2 also lost #1620 and #1685 (the legacy cases) among others.
