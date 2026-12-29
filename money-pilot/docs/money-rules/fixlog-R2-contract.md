# Fix log, round 2: contract stage (2026-12-17)

**Stage:** contract. **Owns:** `tests/money/types.ts` and `tests/money/gen.ts`.
**Task:** extend the scenario contract and the generator for D19–D23 (README §8.4, §10, §11), so that the oracles, the adapter and the properties can be built.
**Other files touched:** `model.ts` and `model2.ts` (marked guards only, no logic), `toApp.ts` (minimal mappings where the app already has the feature, marked stubs elsewhere), and the new test file `tests/moneyContract.test.mts`.

## Checks at the end

- `npx tsc --noEmit`: clean.
- `npm test`: 795 tests, 726 pass, 0 fail, 69 todo. At the start it was 789 / 721 / 0 / 68; the difference is the new contract test file (5 pass, 1 todo).
- `tests/moneyOracles.test.mts` at its default of 500 scenarios: 0 disagreements.
- At 5,000 scenarios the two models disagree on #3918, #4378 and #4418 only. These are the same three as the baseline generator.
- The `tests/money/` files were also type-checked with a scratch config that includes them (the project tsconfig excludes `tests/`). The only errors are the same 14 as in the baseline (missing node types in `run.ts`, and one at `toApp.ts` `link`).
- Translations: none (no strings added).

## The contract (types.ts)

Every new field is optional. Older saved scenarios (for example `tests/money/found/`) still read the same way.

| Shape | README | Meaning |
|---|---|---|
| `SameDayAnswer` = `{ templateId, occurrence, inBalance }` or `{ eventIndex, inBalance }` | §11, D19 | One D19 answer. An item due that day that is missing from the list is unanswered |
| `updateBalance.sameDay?: SameDayAnswer[]` | §11 | The answers given on that balance screen |
| `updateBalance.v1Phone?: true` | §10.2 M3, P-8 | The balance was saved after the migration by a partner's phone still on version 1. It has no D19 answers. Its D6 tick is still made, because the released app asked D6 |
| `Scenario.migratedAt?: Moment` | §11, D20 | When version 2 first opened the budget. It is set exactly when `rolloverFrom` is, and falls in that month. Events entered before it carry no D7, D19 or D21 answers. When absent on an older legacy scenario, it is the first minute of the `rolloverFrom` month |
| `Scenario.migrationRuns?: Moment[]` | D20 point 8, §10.6 | Later moments when the steps run again. Each run must write nothing and change no number. On a budget made by version 2, the steps must write nothing at all |
| `Scenario.openingSameDay?` | D19 ("Setup … asks about items due on the setup day") | Setup's own answers (template form only). Never present on a legacy budget |
| `{ type: "edit"; eventIndex; amount }` | D22 | An earlier entry edited in place. Only its amount changes; its date, method and creation time stay the same. Targets: spend, cardSpend, income, refund, tickBill |
| `Rhythm` monthly `interval?: 1 \| 3 \| 12`, `anchorMonth?` | D23 point 5 | A quarterly or yearly item. Absent means every month |

## The generator (gen.ts)

**Determinism and the existing seeds.** All new decisions draw from a second stream, `rngR2(seed, index)`. The first stream draws exactly as before, in the same order. Checked on 2,000 scenarios of seed 20261216 against the baseline generator:

- Templates, opening balance and goal are identical in 2,000 of 2,000 scenarios.
- 992 scenarios have identical events.
- Average events per scenario: 102.50 before, 102.71 after.
- The same seed and index give byte-identical scenarios.
- Generation takes about 0.5 ms per scenario (0.43 ms before).

**Events that differ, and why.** This is unavoidable: each change is required by a decision.

- **Gone: 406 tickBill and 3 skip.** At version-2 balances, half of the old D6 entries are left to the D19 question instead (D19).
- **Gone: 478 wasInBalance and 121 cardExcessIs.** Two reasons:
  - The released app had neither question (README §11; checked: commit 53c6481 has no `inBalance` or `cardExcess`), so answers entered before `migratedAt` are not given.
  - A D7 answer on a tick whose item was answered by D19 gives way to the stored D19 answer (D19 point 5).
- **Changed: cardExcessIs answers.** They now tell the truth about the real card, measured against the app's C under D21, where an unanswered extra is a credit. Before, they were measured against the D15 bookkeeping.
- **Changed: cardSet figures (107).** After a refund to the card made from the second stream, the card app's figure includes that refund.
- **New:** the events of each feature below.
- **New check moments:** about 23% of scenarios gain one or more, on days not yet checked. They come after the migration, after each migration run, and after each D22 change. The first stream's check moments are unchanged.

**Features added, all in combination with the existing ones.**

| Decision | What is generated (rate) |
|---|---|
| D19 | **Every version-2 balance** (Setup included) answers each item due on its own day that nothing settled before it: pay, direct deposit, bill, autopay, and spending or income entered ahead for that day. The answer is truthful about the real bank about 75% of the time, wrong 5%, and missing 20%.<br>**Yes settles the item.** An item answered No or left unanswered is asked again at a later balance the same day.<br>**A later tick of an item left unanswered** gets one "was it in that balance?" answer per item: about 60% for pay, 40% for bills, and never a second one on a partner's duplicate tick.<br>**Apple Pay and partner ticks** of items that were asked about are covered. |
| D20 | **Every legacy budget has `migratedAt`.** Half fall at the first minute of the month (the old reading), half later in the month.<br>**About 10% of balances** after the migration are `v1Phone`.<br>**`migrationRuns`:** the steps run again 1–240 minutes after the migration, plus a second run later in half of the budgets. About 8% of new budgets also get one run. |
| D21 | **At each card payment:**<br>- a refund to the card dated 5 minutes to 3 days before it (20% of payments; 35% of those are entered after the payment);<br>- a refund after it (15%), which often leaves a credit.<br>Together these give payments above the verified debt, answered "credit" or "older debt", or left unanswered, and payments made while the card is in credit. |
| D22 | **A duplicate** typed before a balance and deleted after it (15% of scenarios).<br>**A real purchase** deleted after a balance (5%).<br>**Pending "edit":** an entry typed wrong before a balance and edited to the right amount after it (15%).<br>None of these moves the real bank, so no typed balance changes. |
| D23 | **Every pay schedule is already generated:** none (irregular), weekly, biweekly, twice-monthly, monthly, and several sources. Large monthly bills appear with each of them.<br>**Pending "annual":** a yearly bill (15%, 0.4–2× monthly income) and a quarterly bill (8%). They are kept apart from the first stream's `bills`. |

**Pending features.** `PENDING_FEATURES` is read from the env variable `MONEY_GEN_PENDING`, set to `edit`, `annual` or `all`, and is off by default. While it is off, `npm test` exercises only what the models can read. With it on, both models throw the marked "not implemented" errors. The stage that implements a feature flips its default in `gen.ts`.

**Helpers exported** for the other stages:
- `templateDays` and `templateSchedule` (interval-aware days and schedule);
- `eventRefsOf` and `withEventRefs` (every reference, D19 entry answers included, and renumbering);
- `rngR2`.

**Coverage counters** (`coverageOf`). Each item counts the scenarios, out of 3,000 of seed 20261216, that exercise it.

**D19, the same-day question:**
- pay: yes 146, no 87, unanswered 66;
- direct deposit: yes 319, no 45, unanswered 146;
- bill: yes 142, no 552, unanswered 230;
- autopay: yes 400, no 25, unanswered 109;
- entered ahead: spend yes 109 / no 129, income yes 40 / no 69;
- at Setup: bill no 284 / yes 22, direct deposit yes 96 / no 3;
- asked again the same day 48; wrong answer 162; auto item left to the question 492;
- later tick of an item that was asked 847, of which Apple Pay 129 and partner 178; later answer 159.

**D20, the migration:**
- migrated at the month start 244, mid-month 222;
- version-1 balances 360; version-1 entries in the migration month 174; `v1Phone` balance 102;
- rerun 363, rerun twice 168, rerun on a new budget 221.

**D21, card refunds and payments:**
- refund before a payment 469, entered after it 187; refund after a payment 347; refund beyond what was owed 381;
- payment above the verified debt: credit 477, older debt 172, unanswered 453;
- payment while in credit 185; card credit 774.

**D22, changes after a balance:**
- a duplicate deleted after a balance 372;
- deleted after a balance, by kind: spend 244, income 47, setGoal 43, … (11 kinds);
- with `edit` pending: edited after a balance, spend 263, cardSpend 73, tickBill 23, income 13, refund 8.

**D23, income schedules and obligations:**
- income: irregular 229, weekly 314, biweekly 681, twice-monthly 605, monthly 750, several 421;
- a large monthly bill, with every schedule: 76–213 each;
- with `annual` pending: a yearly bill with every schedule (36–123), a quarterly bill (18–57).

**Also counted:** months 1 / 2 / 3 / 4: 753 / 744 / 741 / 762; partner entries 2,742; Apple Pay entries 2,854.

## Failures found while building

1. **Generator bug, fixed here.**
   - What happened: two contradictory "was it in the balance" answers were given for one occurrence, one on the tick and one on a partner's duplicate tick.
   - Effect: the models disagreed on seed 20261216 #1117 and #2860, the only new disagreements at 5,000 scenarios.
   - Fix: one later answer per item, none when any tick of it already has one.
   - Permanent test: the contract invariant "at most one answer per occurrence" in `tests/moneyContract.test.mts`.
2. **App, D19 + D22.**
   - What happens: an autopay due on the balance's own day, left unanswered, is taken again after the balance. With a typed 4,166.29, B shows 3,332.58.
   - Source: seed 20261216 #32, P3 `balanceB`, shrunk by hand.
   - Permanent regression test: `tests/moneyContract.test.mts`, "an unanswered autopay due on the balance's day leaves B at the typed figure". It is todo and fails with `REGRESSION_STRICT=1` (actual 333258, expected 416629). Same rule as E71.
3. **Property, outdated: P3 `cardPayL`.**
   - P3 still expects D15: "a payment X above what was owed lowers L by X".
   - Under D21 an unanswered extra is a credit and L does not change.
   - The card refunds now make this sub-check fail in 26 of 330 quick-run scenarios. It is not an app failure (see NEEDS).

Quick property run (`MONEY_SCENARIOS=300`), baseline generator → this generator, in failing scenarios:

| Property | Baseline | Now | Change |
|---|---|---|---|
| P2 | 130 | 161 | +31 |
| P3 | 11 | 45 | +34 (`cardPayL` 26, `balanceB` 17) |
| P5 | 5 | 7 | +2 |
| P8 | 25 | 34 | +9 |

P4, P6 and P7 are unchanged. The new failures come from the new D19/D21/D22 content, which the app and the models do not implement yet.

## Item status

| Item | Status |
|---|---|
| Same-day answers, pay and bills, Yes / No / unanswered | done |
| Legacy budgets migrated, migration run twice | done (`migratedAt`, `migrationRuns`) |
| Card refunds before and after payments | done |
| Payments above the verified debt, with and without confirmation | done |
| Add, edit and delete of entries dated before a typed balance | add and delete: done; edit: done, behind `MONEY_GEN_PENDING=edit` |
| Weekly, biweekly, twice-monthly, monthly and irregular income with large monthly and annual obligations | monthly obligations: done; annual and quarterly: done, behind `MONEY_GEN_PENDING=annual` |
| Shared budgets, Apple Pay, multi-month sequences | done (in combination; counters added) |
| Coverage counters for every new event kind and field | done |
| D24 (graph) | nothing to store or generate (§11): P7 picks its own drags. See NEEDS |

## NEEDS FROM OTHER STAGES

**1. Oracles** (`model.ts`, `model2.ts`):
- Replace the two marked guards with the rules:
  - `edit` (D22): a new amount from the edit's moment; the creation time stays, so an entry inside K stays inside K, and correction(K) changes by the opposite amount;
  - monthly `interval` (D23 point 5): use `anchorMonth`, or the same cycle test as `gen.ts` `inCycle`.
- Read `updateBalance.sameDay`, `openingSameDay`, `v1Phone` and `migratedAt`, including mid-month: events before it get the M3 readings and carry no answers.
- `migrationRuns` needs no model logic.
- Then flip `PENDING_FEATURES`' default in `gen.ts`.
- The models already agree on all new content at 5,000 scenarios, except the three pre-existing ones. Both currently ignore D19/D20 fields, so that agreement says nothing about the rules yet.

**2. Adapter** (`toApp.ts`). Stubs are marked "CONTRACT R2":
- D19 answers for non-automatic items and for entries made ahead (when the app stores `sameDayIn`);
- `migrationRuns` (run the app's M1–M4 when they exist);
- `edit` is mapped minimally, as the amount changed in place.

**3. Properties and shrinking** (`properties.ts`, `shrink.ts`):
- `withoutEvents` / `refOf` must renumber `sameDay[].eventIndex`. Use `withEventRefs` and `eventRefsOf` from `gen.ts`; today a shrunk scenario can carry a stale entry answer.
- `shrink.ts` step 5 must drop `migratedAt` (and `migrationRuns`' meaning) together with `rolloverFrom`.
- Add `"edit"` to `BARRIERS`.
- P3 `cardPayL` must follow D21: an unanswered extra is a credit, L unchanged; "older" lowers L by the extra.
- Add the D20 idempotency property, reading `migrationRuns`.
- P7 must follow D24: days before the dragged day equal the graph before the drag. This is the user's own report: "pulling the next day down must not pull the previous day down".
- `properties.ts:617/622` and `run.ts:214/232/236` use days.ts `rhythmDays`. It must learn `interval` (or use `templateDays`) before `annual` is on.

**4. days.ts** (owner: framework): `rhythmDays` / `scheduleOf` should apply `interval` itself, so that `templateDays` can become a re-export.

**5. App fix stages:**
- D19 default for an unanswered autopay (B stays X; the regression test above);
- D21 credit default (P3 `cardPayL` then reads correctly).

**6. Validation stage:** run the 110,000 and the fresh 100,000 with `MONEY_GEN_PENDING=all` once stages 1–3 are done, or after the default is flipped. Otherwise edits and annual bills are not exercised.

## Risks

- **Stale entry answers after shrinking.** Shrinking can leave an entry-form D19 answer pointing at the wrong event until NEEDS 3 lands. The models and the adapter ignore entry answers today, so no figure changes yet.
- **Annual bills and take-outs.** Annual bills are not in the generator's savings estimate (adding them would change the first stream), so a take-out may be refused in such a scenario. The rules cover refused take-outs.
- **Unanswered older debt under D21.** When a payment's extra is part older debt and part credit, the generator answers "credit" (all or nothing; P-6 is not approved).
- **Changed events in existing seeds.** About half of the seeds now have a slightly different event list (see above). Comparisons with the previous 110k run must be read per feature, not per seed.

## Files changed

- `tests/money/types.ts`: the contract above.
- `tests/money/gen.ts`: the second stream, the features, the helpers and the coverage counters.
- `tests/money/model.ts`: `validateScenario` guards (marked).
- `tests/money/model2.ts`: `compute` guards (marked).
- `tests/money/toApp.ts`:
  - header note;
  - `migratedAt` used as the rolloverFrom moment;
  - quarterly and yearly templates;
  - Setup and Update balance D19 answers for automatic items;
  - `edit`.
- `tests/moneyContract.test.mts`: new (5 tests, 1 todo regression).
- `docs/money-rules/model-changes.md`: new, with the two guard rows.
- `docs/money-rules/fixlog-R2-contract.md`: this file.
