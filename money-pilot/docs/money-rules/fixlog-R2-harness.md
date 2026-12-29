# Fix log, round 2: harness stage (2026-12-17)

**Stage:** harness. **Owns:** `tests/money/run.ts`, `tests/money/properties.ts`, `tests/money/shrink.ts`, `tests/moneyProperties.test.mts`, `tests/moneyFound.test.mts`, `tests/moneyOracles.test.mts` (unchanged).
**Also written:** `tests/money/found/fixed.json` (new, the lock), 13 new files in `tests/money/found/`, rows in `test-changes.md`, this log.
No model, adapter, generator or app file was edited. Nothing committed or deployed.

## Checks at the end

- `npx tsc --noEmit`: clean.
- Harness files type-checked with a scratch config that includes `tests/money/*.ts`: only the old `toApp.ts` `link` error remains (not mine).
- `npm test`: 920 tests, 772 pass, **3 fail**, 145 todo, 37 s.
  - The 3 failures are in `tests/regressionsFound.test.mts` (P2 A #117, P2 LB #50, P2 C #101).
  - They fail the same way with the old `properties.ts` and `run.ts` put back (checked in a scratch copy of the working tree). They come from the oracle stage's model changes (D20 LB = 0, D21 card credit, D23 horizon) that the app does not follow yet. They are listed under NEEDS.
- No strings were added, so there are no translations.

## (g) Performance: same results, faster

**What changed** (`properties.ts`):
- **One shared replay per scenario** gives:
  - the states at the check days (P2, P3, P5, P7, P8);
  - the state after each Update balance (P3 `balanceB`, which used to replay the whole scenario again);
  - a copy of the replay just before each purchase P6 varies. Each entry method then replays only from that purchase on. The scenario's own method reuses the check-day states.
- **P3 variants** (add-then-delete, entry order) start from a copy of the replay at the first event they change. Check days before that point reuse the scenario's own states.
- **The model's numbers at a check day** are worked out once and shared by P2, P5 and P8.
- **Equal moments share one state object**, so a read is done once.

Every copy is checked (its replay order must start the same way) and falls back to a whole replay otherwise.

**Proof that nothing changed:**
- Seed 20261216, 2,000 scenarios plus 200 in Auckland. Old `run.ts` both times, `MONEY_SHRINK=0`, 8 threads, on a frozen copy of the code.
- The old and new `properties.ts` give an **identical report JSON once timing is removed** (13,805 bytes).
- Per scenario, the full `PropertyRun` of every property was also byte-identical on 100 scenarios.

**Speed** (another stage's 10-thread scans were running at the same time, load average 100–180, so these numbers are noisy):

| Measure | Before | After | Speed-up |
|---|---|---|---|
| 2,000-scenario run, wall | 656 s | 434 s | **1.51×** |
| 2,000-scenario run, user CPU | 1,812 s | 1,393 s | 1.30× |
| CPU per scenario, one thread, 60 scenarios | 37.1 s | 29.2 s | 1.27× |
| P6 | | | 1.8× |
| P3 | | | 1.17× |
| P5 | | | free (shares P2's work) |
| P8 | | | 1.2× |

**The 2× target is NOT met by harness changes alone.** After these changes, the profile is almost all app code:
- `planCorrection` 38% inclusive (inside the replays' Update balance and inside every reading of B);
- `summarizeMonth` 29%;
- `startOfDay` (monthSummary.ts:343) 13.6% self time;
- `roundMoney` 9% self time.

`planCorrection` → `figures` repeats the `summarizeMonth` and `laterMonthsOf` that `monthFigures` already did for the same entries and moment. The harness cannot memoise inside `src/`. See NEEDS 4.

Two other things cut wall time without changing results:
- the new runner keeps every thread busy to the end with a queue of chunks;
- deterministic shrinking is bounded by tries, not seconds.

## (a) Checkpoint and resume

**How it works** (`run.ts`):
- Scenarios are run in chunks. Each scenario's result depends only on the seed, index, time zone and code, and the chunks are added up in index order.
- So the report is the same whatever the number of threads, the order chunks finish in, or the chunk size. The report's keys are also put in a fixed order.
- With `MONEY_RUN_DIR`, every finished chunk and every finished shrink is written to the run directory atomically (temporary file, then rename).
- A run started again takes them back.
- A manifest refuses to mix runs. It checks the seed, indices, zone, properties, shrink settings and chunk size, plus a fingerprint of `src/` and `tests/money/`. `MONEY_RESUME_ANY_CODE=1` overrides the fingerprint check.
- A resumed run keeps its chunk size even with another thread count.

**Proof:**
- Same 2,000 + 200 scenarios, chunks of 250, shrinking on.
  - Run A: uninterrupted.
  - Run B: killed with `kill -9` when 4 of 9 chunks were on disk, then resumed with **5 threads instead of 8**.
- Result: **identical report JSON** (652,351 bytes once timing and the thread count are removed), including 438 categories, their histograms and the shrunk examples.
- A power loss costs at most the chunks that were running (default chunk size: about a third of a thread's share, at most 1,000).

## (b) Time zones

`MONEY_TZ` takes a comma list, and `MONEY_TZ_SPLIT` gives the scenarios per zone: one number for every zone, or a list.

When `MONEY_TZ` is unset or names one zone, the old run is kept exactly: the main zone, plus a tenth of the same indices in Pacific/Auckland. The original 100k + 10k therefore gets the same indices and zones.

**Check run:**
- `MONEY_TZ=America/New_York,Pacific/Auckland,Pacific/Honolulu,UTC`, `MONEY_TZ_SPLIT=100`, on the working tree.
- Every zone was applied and nothing crashed.
- Every count is a multiple of 4 (for example P5: 40 fail; P3: 332), consistent with all four zones giving the same results. The report merges the zones, so this was not checked zone by zone.

## (c) Measures and exact denominators

**What is recorded for every failed check, not a sample:**
- the sub-check and the field;
- the app's value and the reference value: the model's in P2, otherwise what the rule says;
- the signed difference app − reference, in minor units;
- whether the app OVERSTATES or UNDERSTATES the money there is to spend:
  - overstates: a higher L, A, most, today, B or graph day, or a lower Due, C, Short or saving;
  - understates: the opposite;
  - "neither": identity gaps, days, and model self-checks.
- P4, P5 and P8 have explicit measures:
  - P4: the amount the bank went below 0, which is overstated;
  - P5: the amount shown, or the hidden shortfall;
  - P8: a more generous verdict is "over", and there is no amount.

**P2 counting change:** P2 used to count a field that mismatched at several moments as one failed check per scenario, and counted the later moments as passes. Every mismatching moment now counts as a failed check (logged in `test-changes.md`).

**What the report gives per property:**
- scenarios: evaluated, skipped (by reason), failing;
- checks made and failed.

**Per sub-check, and per sub-check + cause:**
- checks, failed checks, scenarios and failing scenarios;
- over / under / neither, both for checks and for scenarios;
- an exact histogram of |difference|, from which max, median and p95 come (in `describeProperty`, and in `MONEY_REPORT_JSON` as `summary`).

## (d) Causes for every failing scenario

- `causeOf` now runs on **every** failing scenario and sub-check, on the scenario cut at its first failing moment. It is no longer a sample from shrunk scenarios.
- New causes for D19–D24 read gen.ts coverage tags: `horizonD23`, `d22Edit`, `d22Delete`, `v1PhoneBalance`, `migratedMidMonth`, `cardCreditD21`, `cardRefundD21`, `d19Unanswered`, `d19WrongAnswer`, `d19No`, `d19Yes`, `d19Setup`, `annualBill`, the P7 D24 causes, and causes for P9, P10 and P11.
- `unclassified` is its own category.

**Shrunk examples:**
- `MONEY_SHRINK=all` shrinks the smallest failing scenario of every property + sub-check + cause, within a tries budget (`MONEY_SHRINK_TRIES`, default 120).
- The example must keep the same cause.
- Each category records:
  - the shrink status: `shrunk`, `budget` (tries ran out), `lost`, `error` or `off`;
  - the cause after shrinking;
  - `notShrunk`, the failing scenarios in it that were not shrunk.

## (e) New properties

- **P9 (D20, §10.6).**
  - On a legacy budget:
    - one run of M1–M4 sets rulesVersion 2;
    - it overwrites no existing entry and keeps B, S and R;
    - a second run writes nothing and never lowers the version.
  - At every `migrationRuns` moment: nothing is written and no number changes.
  - The model's numbers do not depend on the runs.
  - The app has no M1–M4 and `toApp.ts` exports no `appMigrate`, so P9 **fails with `notBuilt`** (a todo) on every scenario with a migration or a run. It is not skipped.
- **P10 (D22).**
  - A delete or edit, after a version-2 balance K, of an entry inside K:
    - B does not move, in the app (`B`) or in the model (`modelB`).
    - Every figure moves in the app exactly as in the model (`delta:<field>`).
  - The `delta` check also covers entries added after K for a moment before it.
- **P11 (D19 points 2, 4 and 5).**
  - A tick of a pay or bill due on a version-2 balance's own day, or the confirmation of income entered ahead for that day, moves B by the D19 table:

    | Item | B moves by |
    |---|---|
    | Answered Yes | 0 |
    | Pay answered No | +a |
    | Pay unanswered | 0 |
    | Bill answered No | −a |
    | Bill unanswered | −a |

  - Checked in the app (`B`) and in the model (`modelB`).
- **Readings, four-zone run of 400 scenarios on the working tree:**
  - P9: 96 / 96 `notBuilt`.
  - P10: 104 of 248 fail.
    - `B`: 32 of 56 checks, all overstating; max 41,319, median 6,324.
    - `delta`: 392 failed checks.
  - P11: 28 of 116 fail (`B`: payYes, billYes, income ahead).
  - The model passes P10 `modelB` and P11 `modelB` everywhere.

## (f) The found/ lock

- `tests/money/found/fixed.json` lists the **158** saved failures that pass now.
- A listed one that fails again is a **hard FAIL** in every run, `MONEY_STRICT` or not.
- `MONEY_FOUND_LOCK=update` only adds to the list.
- An approved decision can only add a `reopened` entry (file, decision, why).
- A test checks that every listed file exists, is listed once, and that every reopening names a decision.
- **Proof:** with an old code version, 8 listed files plus one deliberately listed failing file all failed hard; on the working tree all 158 pass.

## (i) P7 under D24

- Dragging day d tries a purchase made on day d:
  - today and every day before d must equal the graph before the drag (`before`);
  - day d = its amount − x (`dayD`);
  - the later days carry x less, or lose between 0 and x when x was past the day's amount (`after`);
  - dragging today still equals entering it today (`dragToday`).
- A second drag past day d's amount is tried at a quarter of the moments.
- The 16 older saved P7 files (`day+N`) are read under D24 by the replay (files unchanged). They now fail as `before`.
- **Result:** the app pulls earlier days down in **352 of 356** scenarios that drag a coming day (`before`: 672 failed checks, all understating; max 3,622,627, median 44,746, p95 1,113,076). This is the user's report, and it is back in the app since stage E4.
- Smallest example: `found/P7_before_graphEarlierDayMoves.json`, a budget with no events at all:
  - read 2028-02-15;
  - drag day +2 by 10,330;
  - today shows 9,848 instead of 15,191.

## (h) Logged

12 rows in `test-changes.md`:
- P7 / D24 and the reading of the old P7 found files;
- P3 `cardPayL` / D21;
- the P2 counting;
- the old uOf / lbOf NaN → 0 change, logged now;
- `edit` as a barrier;
- the `withoutEvents` D19 renumbering;
- P4 `templateDays`;
- shrinking bounded by tries;
- the causes;
- the lock;
- the new P9–P11.

## Contract NEEDS taken

All of the contract stage's NEEDS 3 is done:
- `withoutEvents` renumbers with `withEventRefs`;
- shrink drops `migratedAt` with `rolloverFrom`, drops migration runs, and drops a removed template's D19 answers;
- `edit` is a barrier;
- `cardPayL` follows D21;
- the D20 property is P9;
- P7 follows D24;
- `templateDays` is used in P4 and `causeOf`.

## New permanent regression files (found/, all todo until the app is fixed)

- `P7_before_graphEarlierDayMoves`, `P7_dayD_graphDraggedDay`, `P7_after_graphDraggedDay`
- `P9_notBuilt_migrationNotBuilt`
- `P10_B_d22Delete`, `P10_delta_d22Delete`, `P10_delta_d22Add`
- `P11_B_d19-payYes`, `-billYes`, `-payNo`, `-payUnanswered`, `-incomeAheadYes`, `-incomeAheadUnanswered`

## NEEDS FROM OTHER STAGES

1. **App (graph, D24):** `graphDays` / `daysAhead` / `withTriedSpend` must treat a tried spend as made on day d. Today and the earlier days must not move. This fixes P7 `before` and the 16 found files.
2. **Adapter (`toApp.ts`):**
   - export `appMigrate(state, at): AppSnapshot`, which runs the app's M1–M4 on the stored data and returns the new state (P9);
   - map D19 answers into the app's `sameDayIn` once it exists (P11 `B`).
3. **App fixes:**
   - D21 credit default (P3 `cardPayL`, 332 of 400);
   - D22 anchored corrections (P10 `B`);
   - D19 sameDayIn (P11).
4. **Performance, app side** (needed for the 2× target):
   - `planCorrection` should reuse `monthFigures`' summary for the same entries and moment, instead of calling `summarizeMonth` and `laterMonthsOf` again;
   - `startOfDay` (monthSummary.ts:343) creates Date objects on a very hot path.
5. **Oracle and app stages:** `tests/regressionsFound.test.mts` P2 A #117, LB #50 and C #101 fail now, from model changes in progress (D23, D20, D21).
6. **Validation stage:** to keep every chunk on resume, run the 110k and the fresh 100k with `MONEY_RUN_DIR=…`. Use `MONEY_SHRINK=all` for a shrunk example of every category, and a 4-zone `MONEY_TZ` list for the zone checks.

## Risks

- **Causes** are a heuristic on features present before the failing moment, so a scenario with several features goes to the first rule that matches. The shrunk example records the cause after shrinking, so drift is visible.
- **P10 and P11** leave out changes that share their minute with another entry, because readings are per minute. The skip reason is counted.
- **The lock** hard-fails `npm test` when an in-progress change in another stage breaks a fixed failure. That is intended. An approved change of expectation needs a `reopened` entry.
- **cash:** `cash` length differences count as "neither" (no money difference).
