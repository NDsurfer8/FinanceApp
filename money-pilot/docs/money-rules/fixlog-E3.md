# Fix log: stage E3 (today's number, How Today, Can I afford it, calendar)

Files changed:
- `src/services/monthSummary.ts`: the spendableToday engine and its helpers (rolling, spentSince, spentEachDay, arrivalsEachDay, the new deadline run), readingOn, monthFigures and writeBalanceSteps; the card option in cashInHand and cashWithoutPay (MR-69)
- `src/services/afford.ts`
- `src/services/explainToday.ts`
- `src/services/monthDays.ts`
- `src/screens/TodayScreen.tsx`, `src/screens/HowTodayScreen.tsx`, `src/screens/AffordScreen.tsx`
- `src/components/FirstNumber.tsx`
- the 10 locale files (one new key)

`DayMood.tsx` and `useToday.ts` needed no change.

Each regression test below was run with `REGRESSION_STRICT=1` before the fix:
- These eight failed on this stage's starting tree: MR-09, 20, 40, 42, 48, 64, 65 and 69.
- MR-23, 41 and 58 already passed there, fixed by earlier tracks. Each of them fails on the pre-fix commit e93047b (checked in a temporary worktree with the current regression files).
- All 11 pass now. Each is **activated**: only its todo wrapper was removed, and no expected value was changed.
- MR-10 was already active (stage G) and still passes.

## Per bug

| MR | Status | What changed (file:function) | Proof (activated) |
|---|---|---|---|
| MR-09 | fixed | monthSummary.ts:spendableToday. Today's amount is never more than A (README §5.4). The new D13 deadline run takes a refund as new money only after it has made up a shortfall. | regressions1 "MR-09" |
| MR-10 | fixed (Today part by stage G; reminders open) | TodayScreen: a month with no income that is short now shows its shortfall, not the "add your income" card. HowTodayScreen: a month that is over shows "Over by" / "Into your savings by", not "Nothing to show yet". | regressions2 "MR-10" (already active) |
| MR-20 | fixed | spendableToday's `hand` basis gains `refunds`, `takenOut`, `moved` and `cardCredit`. explainToday shows them as lines ("Refund", "Savings", "Credit on card"), and "Spent" no longer includes moves into savings. With a balance given, the lines are bank − (protected savings − LB + U) − max(C, 0) − bills before − bills later − saving, adding up to A (check H), and the "Spent" filler is only for an unexplained difference. | regressions3 "MR-20" |
| MR-23 | fixed | afford.ts:affordCheck is never blank (README §6): nothing left gives `{ kind: "no", most: 0 }`. | regressions3 "MR-23" |
| MR-40 | fixed | afford.ts:affordCheck. most = max(0, min(L, A)) exactly, in minor units, from `monthFigures().most`. The binary search is gone. "Yes" if the price ≤ today's left, "Yes, if you go easier" if it is ≤ most, else "Not right now". | regressions5 "MR-40" |
| MR-41 | fixed (by D1/MR-03 and the engine) | No change needed: the typed 4,800 is new money from its day, and late pay re-spreads (below). | regressions5 "MR-41" |
| MR-42 | fixed | monthSummary.ts:readingOn (`asThen`). Pay ticked after the day being read is put back as a late, unticked occurrence on its due day (`awaitsConfirming`). Legacy pay keeps counting from its own day. | regressions5 "MR-42" |
| MR-48 | fixed | monthSummary.ts:writeBalanceSteps. Only balances given on the same day are merged, and only beyond 31 steps; every day keeps its own step. The zero check is one minor unit (`toCents(change) !== 0`), no longer 0.005. | regressions6 "MR-48" |
| MR-58 | fixed (engine by E1; display here) | How Today, and the first-number slide when short, show a "Money runs out" row: the date and bill name, or "Overdrawn" (`waiting.runsOut`). | regressions7 "MR-58" |
| MR-64 | partial: the refund part is fixed; "a bill settled lower" is not | monthSummary.ts: a refund nets only against its own day's spending (never below 0). What it gives beyond that is new money on that day (`refundExcessEachDay`, `refundExcessToday`, fed into `arrivalsEachDay`), shared from that day on in both the month run and the deadline run (D16). "A bill settled lower" needs the occurrence's planned amount on the tick (NEEDS 6). | regressions8 "MR-64" |
| MR-65 | fixed | spendableToday's basis is `hand` whenever A < L (or nothing is in hand), so How Today and the first-number slide total min(A, L) headed "Left until payday · date" (D4). | regressions8 "MR-65" |
| MR-69 | fixed in monthFigures (afford, reminders, the calendar); the hooks must pass it (NEEDS 1) | cashInHand and cashWithoutPay take `card` (C). A credit (C < 0) is taken off cash: max(C, 0) is held. spendableToday, readingOn and daysAhead take `card` as a new last argument. monthFigures passes cardOwed's C and returns `card`, `available` (A, signed) and `most`. | regressions8 "MR-69" |

## D13: the allowance engine (README §5.1), as built

`spendableToday` now takes the lower of two terms, as §5.1 says:

1. **The month term** (s_month): the month run (`rolling`, unchanged in kind).
2. **The deadline term**: `deadlineRun`, new. It walks the run from its first day (the last payday, the late-pay day, or the count start), in minor units, with an exact share `s`:
   - s is set only at a re-spread: s = min over t in [that day, H − 1] of (cash then(t) − ρ) ÷ (t − that day + 1).
   - Between re-spreads, a day's leftover rolls into the next day in full. So today = min over t of cash(t) − s × (t − today), rounded once.
   - cash then(t) is cash(t) now with what went out or came in since put back: the net spending of each day, balances given and new money.

Re-spread triggers (§5.1):
- **Run start.** ρ is the leftover the day before payday showed (`readingOn`), kept whole.
- **Pay that goes late (D1).** New: the run restarts on the late pay's due day with nothing carried in. This matches examples E8 (17.14, then 51.43 on Dec 17) and E48 (279 ÷ 14).
- **New money**, with ρ = what earlier days left. New money is income nobody planned for, a refund beyond its day's spending, a take-out, or a balance above the entries.
- **Spending past the day's amount** by one minor unit or more. The next day re-spreads with ρ = 0.
- **A balance below the entries** that takes more than earlier days left: ρ = 0.
- **Rollover that the deadlines cannot keep whole**: treated as an overspend (ρ = 0), shared kindly, not handed out on one day.

Other changes:
- The old "hand" pay-period run (A spread to P − 1) is used only when no cash series exists. Removing it from the minimum changed no test result.
- Thresholds in `rolling` are half a minor unit of the active currency (spending the shown amount is never an overspend; one unit more always is), replacing 0.005.
- monthDays.dayReader reads past days as Today read them: the D3 split (`carryOf`), the months after (`later`, D2) and the card that day. readingOn takes `card`.

## UI changes, and why

- **How Today.**
  - D4 total: min(A, L), with the right heading.
  - MR-20 lines: refunds, savings in and out, card credit; older card balance on its own "Older balance" line (D15, stage G NEEDS).
  - When short, a "Money runs out" row (MR-58).
  - When the month is over, its shortfall instead of "Nothing to show yet".
  - Positive rollover from earlier months is labelled "From earlier months", not "Earlier months overspent" (E2 NEEDS 4).
- **First-number slide.**
  - The same D4 total and label.
  - The run-out row when short.
  - Icons for the new line keys.
  - Its slices are still days × today's amount, so with D13 they no longer add up to the total exactly.
- **Today.**
  - A month with no income that is short shows its shortfall ("Over by …") instead of "Add your income". The + and the dock show then too.
  - The "tell me your balance" hint no longer shows when savings explain the money from earlier months (E2 NEEDS 9).
- **Can I afford it.** Never blank. On the month's last day a "Yes, if you go easier" answer shows no before/after amounts, because tomorrow belongs to a new month.
- **New string:** `how.runs_out` in all 10 locales: "Money runs out" / "El dinero se acaba" / "L’argent s’épuise" / "Geld geht aus" / "O dinheiro acaba" / "Деньги закончатся" / "钱将用完" / "お金が尽きる日" / "पैसे खत्म होंगे" / "ينفد المال". The 9 non-English strings are unreviewed. `node scripts/verify-i18n-consistency.js`: in sync.

## Existing-test changes

All are logged in test-changes.md (stage E3), 17 rows:
- afford.test ×3: README §6 / MR-40 / MR-23.
- regressions.test ×9:
  - D13: 471, the payday carry-over tests ×4, the two gift tests.
  - D4: "pay still to come" and "the first number".
- rollover.test ×4: D13.
- savingsAlwaysOn.test ×1: D3. The input gains a jar move so the take-out is real savings; no expected value changed.

New permanent tests in `tests/allowanceD13.test.mts` (5):
- E8 late-pay re-spread: 17.14 and 51.43.
- Sustainability over a month, spending exactly what is shown.
- Full rollover.
- How Today lines adding up to min(A, L) with a D3 split and a balance.
- Afford on the month's last day.

## Framework P4 / P5 at 2,000 scenarios (seed 20261216, plus 200 in Auckland)

| | P4 | P5 |
|---|---|---|
| Repo framework, now | 1308 pass, 133 fail, 759 skip (committed 120, B 13) | 1909 pass, 291 fail |
| With toApp's Today rule mirroring the new TodayScreen (scratch copy, NEEDS 3) | unchanged | 2002 pass, 198 fail |
| 300 scenarios, start of this stage → now | 14 → 15 fail | 35 → 35 (24 with the mirror) |

Every failure in New York at 2,000 was classified by comparing the app's own L and A with the model's on the failing day.

P4:
- **Engine.** Spending exactly the app's amount never took the app's own A below 0 in any of the 2,000 scenarios (self-check).
- **114 failures are upstream.**
  - All of them have protected savings S > 0, and the app's L or A is above the model's.
  - The carry split counts savings as spendable rollover. Example: seed #36, 2027-01-31: carryOf total 3,476.55 with saved 0 and movedBefore 0, while the jar and the model hold 3,515.02 as savings.
  - Passing the app's own `carryOf` split to monthFigures makes no difference (NEEDS 4).
- **7 failures come from the rules** (#430, #623, #667, #813, #1288, #1357, #1712).
  - App and model agree on every number.
  - The budget has weekly or biweekly pay, or several pay streams, and a monthly rent larger than the pay before H.
  - README §4.2's horizon (the later of next month's first payday and the first payday after P) can end a day or a week after P. The rent comes into view only when H moves, by which time earlier pay has been offered (NEEDS 5).

P5:
- **102 failures are fixed in the app; the adapter still needs to follow.** In these months with no income, Today showed "add your income" while short. TodayScreen now shows the shortfall; toApp.appTodayAmount still returns "none" for them (NEEDS 3).
- **164 failures are upstream.** The app's L or R differs from the model's (carry split, NEEDS 4).

## NEEDS FROM OTHER TRACKS

1. **useBudgetMonth.ts** (owner: E1/E2):
   - Pass `card.owed` as spendableToday's new last argument (MR-69). Today, How Today and the first-number slide still count a card credit as cash until then. Then TodayScreen's and FirstNumber's `daysAhead(…, b.later)` should pass `b.card.owed` too (left out on purpose, so the graph matches Today).
   - Work out `today` also when the month has no income but has money from earlier months (D3 rollover) or a shortfall. It returns null today when totalIncome ≤ 0.
2. **useTodayWidget.ts, QuickAddScreen.tsx (left-today toast), correction.ts (figures/leftToSpend):** pass the card owed to spendableToday / cashInHand (`card`), so Update balance, the widget and the toast agree with Today (MR-69, P7).
3. **Framework tests/money/toApp.ts (FW):**
   - appTodayAmount: `month.totalIncome <= 0` → `month.totalIncome <= 0 && !shortfallOf(left, saving)`, mirroring TodayScreen. P5 at 2,000: 291 → 198 (verified in a scratch copy).
   - handOf's cashInHand call: add `card: figures.card`.
   - Read A, most, R and S from `monthFigures()`: `available`, `most`, `rollover`, `savings`.
4. **Savings track (savings.ts carryOf / carryFromHistory, E2):**
   - The D3 split disagrees with the model whenever protected savings exist. Earlier months' moves and kept savings end up as rollover (#36: total 3,476.55, saved 0, movedBefore 0).
   - `monthFigures().savings` (1,229.74 in #42) differs from `savingsJar().total` (6,655.79).
   - This is behind all 114 upstream P4 and 164 upstream P5 failures.
5. **Rules decision (owner).** README §4.2's horizon H is too short for weekly, biweekly or several pay streams with a monthly bill larger than the pay before H (7 P4 failures; app and model agree). One option: H at least one month past P. Until decided, the engine follows the README.
6. **summarizeMonth / recurring (stage G / RM):** give a bill tick its occurrence's planned amount (for example `planned`). Then spendableToday can share "a bill settled lower" as new money from the tick's day (D16, README §5.1; the open half of MR-64).
7. **Reminders (budgetStatus.ts, MR-05):** the "short X until P" wording when `today.waiting.short` > 0 (MR-10's reminder part).

## Risks

- **D13 changes today's number for many budgets.**
  - The share now checks every deadline to the horizon H, across month end. Today is lower whenever next month (or the next pay period) is leaner than this one.
  - The last day of a month no longer offers the whole leftover; it rolls into the next month as R.
  - Several older tests changed for this, as logged.
  - README §7's 621.86 for E48 predates D13. Under D13 that day is 279 + 200 = 479; MR-41 only asserts ≤ 621.86.
- **The pay-goes-late re-spread uses ρ = 0**, following examples E8 and E48. README §5.1's general wording ("ρ = the rollover kept whole") would keep the earlier days' leftover instead.
- **The deadline run reconstructs past days with today's knowledge of the future.** New money, balances and spending are put back exactly. A bill added or a template edited later is seen as if it had always been known: the run absorbs it through its share rather than as a drop on its own day.
- **monthSummary.ts now imports `cardOwed` from creditCard.ts.** Like the existing imports, it is used only inside functions (circular import).
- **The calendar's `dayReader` calls cardOwed once per day read.** The streak (up to 366 days) took about 21 ms on the sample budget.
