# Fix log: round 2, stage "rules" (2026-12-17)

Owned: the documents in `docs/money-rules/`. This stage changed no code, no test, no model and no locale.

## What was done

The user's five decisions, and the graph instruction (D24), were written into [README.md](README.md) as rules exact enough to build the two reference models from. Every affected section was revised.

| Item | Status | Where |
|---|---|---|
| D19: same-day pay and bills | done | README §8.4 D19. Also §2.3 (new row "in question"), §3 (Rcv, Exp, SaveM, result(m), SaveNow share with pay in question), §4.2 (cash(t) excludes pay in question), D6 and D7 notes, the "D7 for ticks" ruling note |
| D20: versioned migration | done | README §8.4 D20, §10 (rewritten: §10.1–10.6, steps M1–M4, the released app's rule for legacy months, netting), §3 (R, S, check H: LB retired), the "legacy months" ruling note |
| D21: card refunds and credits | done | README §8.4 D21, D15 (default withdrawn), §2.3 card rows, §3 C |
| D22: the typed balance stays authoritative | done | README §8.4 D22, §3 B and corrections(m), §2.3 correction row, D7 notes |
| D23: horizon | done | README §8.4 D23, §4.2 (H with E_min, Cap and d*; cash(t) up to Cap; the reason the window is long enough), §1 "scope of principle 9", D2 note, §5.1 note; [numbers.md](numbers.md) H |
| D24: graph | done | README §5.5 (rewritten), §8.4 D24; [numbers.md](numbers.md) graph formula; a note in [validation-report.md](validation-report.md) P7 and in [fixlog-E4.md](fixlog-E4.md) Risks |
| Storage contract | done | README §11 |
| MR-28 | done | README §8.5. L = 3,800.00 under D3, by hand. The test's last line must change; row below |
| Classes D, F, G | done | README §8.5: what the README requires, and PROPOSED P-1, P-2, P-3 and P-7 |
| Appendix "Readings awaiting the user's review" | done | README Appendix A (A.1–A.6) |
| Worked examples | done | [examples.md](examples.md) E70–E80. E72 is a migration run twice. E75–E79 cover weekly, biweekly, twice-monthly, monthly and irregular pay |

**Checking the arithmetic.**
- The cash series in E70 and E75–E79 were rechecked with a throwaway calculator in the scratchpad. It only adds dated amounts and knows nothing of the app or the models. Every figure matched the hand work.
- npm test, as it already runs, shows the app's figure for the MR-28 setup as 380000. That agrees with the D3 hand calculation in §8.5.

## End state

- `npx tsc --noEmit`: clean.
- `npm test`: 789 tests, 721 pass, 0 fail, 68 todo. Unchanged: this stage edited only documents.
- `node scripts/verify-i18n-consistency.js`: all 10 locales in sync. No keys were added.
- Nothing committed or deployed.

## Files changed

- `docs/money-rules/README.md`
- `docs/money-rules/examples.md` (E70–E80 appended; the intro line mentions them)
- `docs/money-rules/numbers.md` (the H formula; the graph formula)
- `docs/money-rules/validation-report.md` (a P7 note, and a pointer under §5)
- `docs/money-rules/fixlog-E4.md` (one "superseded by D24" note on a risk)
- `docs/money-rules/fixlog-R2-rules.md` (this file)

## Tests added or activated

None: this stage owns no tests. The tests the rules require are listed below.

## NEEDS FROM OTHER STAGES

**1. Reference models** (`tests/money/model.ts`, `model2.ts`). Each change is justified by the README section named, and must be logged in `model-changes.md` with a hand calculation. Never read `src/` while editing them.
- **a. D19.**
  - An unanswered item due on a balance's own day: pay (direct deposit included) is **in question**. It is not in Rcv and not in Exp, it is in SaveM's pay, its share is held, and it adds nothing to B. A later tick puts it in Rcv, cautiously inside the balance.
  - This replaces "a deposit is already in" (validation-report §6, row 2), which put it in Rcv.
  - An unanswered autopay is still due and is paid at the end of the day.
  - Answers come from `updateBalance.sameDay` and later `wasInBalance` (README §11).
- **b. D20.**
  - LB ≡ 0.
  - Legacy months are netted: V = Σ v1(m), S_legacy = max(V, 0) + Moved_legacy, R_legacy = min(V, 0) (README §10.3). This replaces the per-month split.
  - Support `Scenario.migratedAt`.
- **c. D21.** An unanswered extra above max(C, 0), measured after refunds, is a **credit**. This replaces the older-balance default. MR-33's example gives C = −3000 (E73).
- **d. D22.** B is anchored at every balance's typed figure (README §8.4 D22). The models appear to do this already (class E was an app gap). Please confirm and log "no change" if so.
- **e. D23.** H, A and cash(t) as README §4.2: E_min = P ⊕ 1 month, Cap = (today ⊕ 13 months) − 1 day, d*, E, H = E + 1. The §5.1 window becomes [today, H − 1].
- **f. P-1 (class D) is PROPOSED only.** Do not change the models' within-day order until the user confirms it. Class D stays a known difference until then.

**2. Framework** (`types.ts`, `gen.ts`, `toApp.ts`, `properties.ts`):
- the shapes of README §11: `updateBalance.sameDay`, `Scenario.migratedAt`, and `Numbers.LB` always 0;
- gen: answer most same-day items; leave some unanswered, as older-app or partner balances; generate legacy budgets with `migratedAt` and version-1 balances;
- a property that runs the migration twice and compares every number (D20 idempotency);
- **P7 (D24):** days before the dragged day d must equal the graph before the drag, and day d and later days must equal the world with the purchase **made on day d**. The current P7 says "every day = entering it now".

**3. App** (`src/`), by owner:
- **D19.**
  - Every balance screen (Setup, Update balance, Catch up) asks each item due that day, one per screen, with no skip.
  - Store `sameDayIn` (and `sameDayBy`) on the balance entry.
  - Implement the in-question status and the later-tick rules.
  - The existing key `home.in_balance_question`, shown under the item's name, may be enough, so possibly no new string.
- **D20.**
  - Write `rulesVersion` and `legacy`, and steps M1–M4, with "only if absent" writes. M3 needs one transaction per entry.
  - Remove the update-month bridge (stage F11's "bridge before the update month").
  - Database rules for `budgetPlan/rulesVersion`, `budgetPlan/legacy` and the new entry fields need a deploy, which the user must approve.
- **D21.**
  - In `creditCard.ts`, an absent `cardExcess` must mean credit. Today it is `extra > 0 && cardExcess !== "credit"` → older.
  - Measure the extra after refunds.
  - The existing keys `home.card_excess_question` / `home.card_excess_older` / `home.card_credit` can stay. Ordering "credit" first in the question is a UI choice.
- **D22.**
  - Work out each correction from `balanceAnchor` (and the third part of each step) when read.
  - Write `balanceAnchor` = `adjustmentTo` on save.
  - M3 for older corrections.
- **D23.**
  - The horizon and cap in `cashInHand` / `monthFigures` / `deadlineRun`.
  - Check the time per reading: up to about 400 days, against today's 31–62.
- **D24.**
  - `graphDays` / `daysAhead` / `withTriedSpend`: a tried spend is a purchase made on day d, and days before d are unchanged.
  - TodayScreen keeps using the same function.

**4. Tests, with rows for test-changes.md:**
- **`tests/regressions4.test.mts`, "MR-28: card debt from before card tracking …"**
  - old: the last line expects `300000`, todo;
  - new: `380000`, with the premise "rules from November (new budget)" stated, plus a second assertion of `300000` for the same entries with rolloverFrom = December (legacy November);
  - decision: D3 (approved 2026-12-16), with D20 for the legacy line;
  - why: the test passes the released app's netted carry as savings without saying the budget is legacy. Under D3 November's 800 is rollover (README §8.5 hand calculation). The added legacy assertion strengthens the test. The app already gives 380000 under the current setup, so the todo can then be activated.
- **`tests/regressions.test.mts`, "a spend tried on a coming day shows what entering it would …"**
  - old: `onlyLater.amount === 195.45`;
  - new: `200` (and the original name "a spend tried on a coming day changes the days after it, and nothing else");
  - decision: D24;
  - why: a dragged day never moves an earlier day (README §5.5, E80). The other values (150, 250, 95, 250) are unchanged.
- **`tests/allowanceD13.test.mts`, "spending exactly what is shown every day keeps every deadline funded"**
  - old: the 07:00 setup balance has no D19 answer for the pay due Dec 1, which is ticked later that day;
  - new: give the answer "not yet in this balance" for that pay (`sameDayIn` false). No expected value changes;
  - decision: D19;
  - why: unanswered, the pay is in question and its later tick is cautiously inside the 500 balance. The test means the pay came after the balance.
- **New regression tests**, each failing first with `REGRESSION_STRICT=1`:
  - E70 (Y, N, U1, U2), E71, E72 (run twice, plus the two later edits), E73, E74, E75–E79 (A and H), E80 (every drag row).
  - Also the D24 user report: dragging tomorrow leaves today unchanged.

**5. Validation and reporting:** rerun the 110,000 (same seeds) and 100,000 (fresh seeds) after the stages above. The time-zone runs must include Pacific/Honolulu, Pacific/Auckland, America/New_York and UTC.

## Risks

- **D23 makes A much lower for budgets with no repeating pay** (E79: short 18,150.00). It is the literal reading of the decision, and it is flagged as PROPOSED P-5 for the user.
- **D23 front-loads holding.** When a yearly bill dips cash, today's money is held, and later months are not smoothed (no sinking funds, §8.3). This is safe but can feel abrupt.
- **D20 can lower A for existing users on the day of the update.** Legacy savings stop counting as cash (LB = 0). This is required by decision 2, and How Today should make it visible.
- **Mixed versions in a shared budget** (PROPOSED P-8). A version-1 phone keeps writing difference-only corrections and reading legacy savings as cash. M3 anchors them later, at the figure they had when a version-2 phone first sees them.
- **Budgets used with pre-release builds of this branch.** The developer's own budgets may hold answers and jar moves that the released app never wrote. "Version 1" means the released app, so those budgets can differ slightly after M3 (inBalance readings).
- **`balanceAnchor` and `adjustmentTo` are not encrypted fields**, the same as `adjustmentTo` today. There is no change in protection, and none is claimed.
- **The P-1, P-2, P-3, P-4, P-5, P-6, P-7 and P-8 proposals** are not approved. Classes D, F and G stay open until the user decides.

## Translations

None added. Every string the rules need either exists (`home.in_balance_question`, `home.card_excess_question`, `home.card_excess_older`, `home.card_credit`, `home.short_until`) or belongs to a PROPOSED item that is not approved (P-5's "short X" without a date, P-8's update notice).
