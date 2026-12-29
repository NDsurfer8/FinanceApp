# Fix log: MR-84, the startup figure of a budget not yet migrated (2026-12-21)

**Trigger.** On the user's simulator (dev build, the user's own account; only the widget's stored figure and the plan cache's version fields were read), one cold open at 11:11 wrote the widget "−46,100.00 · Short until Jan 1". Every open after it wrote "1,093.28 · Left to spend today". The plan cache showed rulesVersion 2 and rolloverFrom = Dec 21 2026 11:11:17: the migration had landed during that open, minutes after the database rules of this branch were deployed. Before that, the live rules (the released app's) refused version 2's plan fields, so no open could migrate.

**Reproduction (synthetic only).** `scratchpad/m46`: legacy budgets of seed 20261216 (tests/money/gen.ts), stored as the released app stores them (no version-2 fields), opened through the app's real startup services (DataContext's load, savingsPlanStore.settle, the migration, the shared-budget listener, reminders) against an in-memory database with the old rules ("dec": the plan refuses rolloverFrom, rulesVersion, legacy; entries refuse the anchor fields) and with this branch's rules ("new"). Each budget was opened twice under the old rules and twice under the new rules.

| | Budgets | Any change across the four opens | Change within one open | The first new-rules open ends on a figure that the next open changes |
|---|---|---|---|---|
| Before the fix | 282 (222 owner, 60 shared/partner) | 7 | 0 | 7 |
| With the fix | 282 | **0** | 0 | **0** |

Example #50 (Honolulu, USD): old rules −758.96, −758.96; first new-rules open −758.96 through every step (load, currency link, migration, reminders); next open 332.93. With the fix: 332.93 at every step of every open.

**Root cause.** The figures read the stored entries (DataContext `transactions`; budgetReminders reads the database directly). A balance the released app saved has no `balanceAnchor` (M3) and no `balanceInside` (M3i) until the migration's writes are read back. Version 2 then reads it as a bare difference with its own rules: a number that is neither the released app's nor the migrated one. migrationsSync writes the entries but does not put them back into the session's state, so the open that migrates still shows that number.

**App Store 1.1.1 against version 2** (L at the update moment, 222 legacy budgets of seed 20261216 #0–#2999; the released code from git 86b2dd4 run on the same stored budget):
- Anchored (fix) vs fully migrated: 0 differ.
- Unanchored (before the fix) vs fully migrated: 7 differ. In 5, the unanchored figure equals neither the released app's nor the migrated one (#50: 1,209.43 / −758.96 / 332.93; #1995: 973.28 / −2,916.06 / −1,780.30).
- Released app vs migrated: 87 of 222 differ. This is the documented one-time change at the update (§10.5, D1–D24 apply from the update), not MR-84.

**Other startup states examined (same 222 budgets, Today's figure at the update moment):**
- rolloverFrom stamped, entries not anchored yet (the migrating session): equal to the pre-update reading in all 222. The D3 split itself changes nothing in the update month.
- `rolloverFrom` at its module default (null, D3 from the start): differs in 193. Not reachable on screen: useCarryOverSetting sets it from the plan in the render before any figure, and every plan read sets it (savingsPlanSync.noted).
- `incomeConfirmedFrom` at its default (null): differs in 49. Not reachable: DataContext sets it from the plan in the same render, and before the plan loads there are no entries.
- No repeating items loaded yet: differs in 222. Not reachable: loadAllData and the refresh read entries, repeating items and the plan in one Promise.all. The shared-budget listener replaces each list from the server only after the first load, with the same data (60 partner opens: 0 changes).
- Repeated migrations (two new-rules opens): no change with the fix.
- Refused writes (old rules): the figure is the same on every open; with the fix it is the migrated one.

**Fix.**
- `src/services/migrations.ts` `withBalancesAnchored(data, now)`: M3 then M3i applied in memory. It returns the same list when nothing is missing.
  - With `rolloverFrom` stamped: run with that moment as the rule, exactly as the migration runs.
  - Not stamped yet: every balance counts as before the update (`now`), anchored with the figures' own rule until then (the legacy rule).
  - A first version used `now` as the rule moment as well. That anchored a balance of the update's own month with version 2's readings of that month, not the released app's (regressionsResidue "legacy month (#72)": B −496,295 against 352,973). It was corrected before any run below was counted.
- `src/contexts/DataContext.tsx`: `transactions` (what every figure reads) is that reading; `storedTransactions` is the stored list.
- `src/hooks/useBudgetMonth.ts`: the migration reads `storedTransactions`.
- `src/services/budgetReminders.ts`: the reminders' figures read the same.
- Nothing is clamped or hidden. A real shortfall shows as before.

**Tests.** `tests/regressionsStartup.test.mts`:
1. #50: the anchored reading equals the migrated figures, before and after the stamp (L 332.93; the unanchored −758.96 documented).
2. Every legacy budget of seed 20261216 #0–#899 (61): equal figures (L, A, B, Today), the in-memory fields equal the migration's writes field by field, and the reading is idempotent.

Both fail on the frozen code `008f20c6…` (6 figure differences in 61 budgets) and pass now.

**Not changed (noted).** After the migration's writes succeed, the session's stored list still lacks them until the next load. The migration therefore re-runs on later changes in that session and writes nothing (writes only where absent). This is as before the fix; the figures are already the migrated ones.

**Still open.** The user's report "the daily figure jumps a second after opening, on every open" (before this fix) is not reproduced by any replay: no replay changed the figure within one open. The replays model DataContext's load, the migration, ImportLinker, the currency link, the shared-budget listener and reminders. The TestFlight build's code is not known here.

**Checks on the tree after the fix (2026-12-21):**
- `npx tsc --noEmit`: clean.
- `npm test`: 1,140 tests, 1,071 pass, 0 fail, 69 todo. After fix-3 it was 1,138 / 1,068 / 0 / 70: +2 new tests, and one todo now passes (found `P5_noShortfall_cardRefundD21.json`).
- Strict (REGRESSION_STRICT=1 per regression file, plus MONEY_STRICT=1 found/): 60 failing, after fix-3 61. Only `P5_noShortfall_cardRefundD21.json` changed; nothing newly fails.
- found/: 356 replayed, 47 open, 309 pass, 309 locked (+1).
- i18n: synchronized.
- functions: 50 / 50.
- Rules emulator (`FIREBASE_EMULATORS_PATH=<writable dir> PATH=/opt/homebrew/opt/openjdk@21/bin:$PATH npm run test:rules`): 26 / 26.

**Sample** (seed 20261216; 2,000 New York + 200 Auckland; failing scenarios / failed checks):

| Property | Frozen `008f20c6…` | After fix-3 | After MR-84 |
|---|---|---|---|
| P1 | 0 / 0 of 271,935 | 0 / 0 | 0 / 0 |
| P2 | 472 / 11,921 of 664,730 | 472 / 11,921 | **469 / 11,742** |
| P3 | 306 / 772 of 264,537 | 306 / 772 of 264,536 | 306 / 772 of 264,536 |
| P4 | 0 / 0 of 91,672 | 0 / 0 | 0 / 0 |
| P5 | 10 / 46 of 27,748 | 10 / 46 of 27,758 | **9 / 52** of 27,758 |
| P6 | 0 / 0 of 67,312 | 0 / 0 | 0 / 0 |
| P7 | 26 / 28 of 132,935 | 26 / 28 | 26 / 28 of 132,966 |
| P8 | 83 / 97 of 11,228 | 83 / 97 | **82 / 96** |
| P9 | 54 / 96 of 5,305 | 54 / 96 | 54 / 96 |
| P10 | 180 / 379 of 75,104 | 180 / 379 | 180 / 379 |
| P11 | 0 / 0 of 2,128 | 0 / 0 | 0 / 0 |

P2 fell on every number (B 244 → 236 scenarios, A 356 → 352, L 335 → 330, Short 210 → 206, most 203 → 197, runOut 57 → 52), with no new failing scenario.

P5, run with and without the reading on all 313 legacy budgets of the sample, changed in three:
- #1077 is fixed (`cardRefundD21`).
- #1620 (`migratedMidMonth`, KWD) fails on Dec 9, before its Dec 18 update, and passes on Jan 18.
- #1685 (`partnerDuplicateTick` / P-3, USD) fails on Mar 9, 21 and 22, before its Apr 1 update.

In both, the figure the app now shows before the update is the one it already showed after it: #1620 S 512,968 against the model's 1,132,624 (619,656 to L, the category's maximum in runs-r2-categories.md); #1685 B +172,397, which becomes R 172,396 after the update. Before the fix, the unanchored reading of those days happened to equal the model's. So these are the open D20 categories reached earlier, not a new difference. **Lead for the open D20 question:** in both, it is M3's anchoring with the released app's readings (here M3 (a), a partner's later tick counted on top) that departs from the models.
