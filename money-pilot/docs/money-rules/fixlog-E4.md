# Fix log: stage E4 (graph, calendar cell, Quick add toast, "Moved to savings")

Files changed (all owned by this stage, plus tests, locales and docs):
- `src/services/monthSummary.ts`: `daysAhead`, `withTriedSpend` (unchanged), new `graphDays`, new `dayShownOf` / `DayShown`, and two added fields on `readingOn`'s result (`short`, `until`)
- `src/services/explainToday.ts`: `today.moved`; `today.spent` is spending only
- `src/components/DayPath.tsx`: short and over days
- `src/screens/CalendarScreen.tsx`: short days in the cell and the day detail
- `src/screens/QuickAddScreen.tsx`: the "left today" toast only (`tellSaved`)
- the 10 locale files: two new keys
- tests: `tests/graphDays.test.mts` (new, 5 tests); `tests/regressions.test.mts` (one older test, logged in test-changes.md); `tests/regressions3.test.mts` and `tests/regressions5.test.mts` (todo wrappers removed for MR-21 and MR-44)

Each regression test was run with `REGRESSION_STRICT=1` before the fix, and all three failed:
- MR-21: days 11–14 showed 0, not −100.
- MR-44: "Spent today" was 50.
- MR-60: `cell.short` was undefined.

## Per bug

| MR | Status | What changed (file:function) | Proof |
|---|---|---|---|
| MR-21 | fixed in the engine. Today's screen must still switch to `graphDays` (NEEDS 2). | monthSummary.ts:`dayShownOf` (new) is what Today shows for a day reading. It returns one of three states: what is left after the day's entered spending; short before payday as −short (`short: true`, `until` = P); or the month over as −shortfall (`over: true`). `daysAhead` sets every coming day from it. The tried spend is now applied to every day, as entering it would be, and is no longer subtracted a second time. Spending already entered for a coming day is taken off that day. The card can be given per day (`(day) => cardOwed(…, day).owed`). `graphDays` (new) is today followed by the coming days, all from the same sum. Today is included, so a spend tried on a later day also changes today's point, as entering it does (D13: it is in L and in Due). | regressions3 "MR-21": **activated**, passes strictly. New tests in graphDays.test.mts. |
| MR-44 | fixed in explainToday. HowTodayScreen needs one row (NEEDS 3). | explainToday.ts:`explainToday`. `today.moved` is the money moved into savings today, counted the same way spentTodayOf counts the day (after a balance given that day) and never more than spentToday. `today.spent` is spentToday − moved. `left` is unchanged. | regressions5 "MR-44": **activated**, passes strictly. |
| MR-60 | partial: done in my files; blocked on a two-line pass-through in `monthDays.ts`, which this stage does not own (NEEDS 1) | monthSummary.ts:`readingOn` returns `short` (0 when not short) and `until` (P or null). These come from `dayShownOf`, so they are Today's `waiting.short` / `waiting.until` for that day. CalendarScreen shows them once the day figures carry them (below). The Quick add toast now works out Today with the entry included and says "short X until P" when Today would. | regressions7 "MR-60" **left todo**. It passes strictly with a scratch copy of monthDays.ts that has the pass-through. |

## UI changes and why

- **Graph (DayPath).**
  - A short day sits below zero by the shortfall. A day when the month is over sits below zero by the month's shortfall. Before, both showed $0.
  - Opening a short or over bubble shows "Short until \<date\>" (existing key `home.short_until`) or "Over by" (`home.over_by`), plus any pay and spending, instead of share / from-earlier.
  - A coming day with spending already entered shows what is left after it, and its opened bubble lists the spending.
  - Why: README §5.5, the graph shows what Today will show.
- **Calendar.**
  - On a day that was short, the cell shows −short, amber, never allowance − spent.
  - The day detail shows "Short until \<date\>  −X" in place of the share, spent and leftover lines.
  - Why: README §4.2. It shows once monthDays passes the fields on (NEEDS 1).
- **Quick add toast.**
  - The toast now reads Today with the entry in, by the same sum Today uses, plus the card owed (MR-69). It used to show the earlier reading minus the amount.
  - Short: "Coffee $5 · $210 short until Dec 25" (new key `quick.saved_short`).
  - Otherwise "· X left today" or "· over today by X", as before. When the month is over it just says "saved".
- **How Today.** A new key, `how.moved_today` ("Moved to savings"), for the row HowTodayScreen must add (NEEDS 3).

## Older tests changed

- `tests/regressions.test.mts`, "a spend tried on a coming day …" (renamed). Two values changed: 200 → 150 and 200 → 195.45. The decision is README §5.5 / MR-21; the details are in test-changes.md.

## Framework

- **Repo framework at 300 scenarios** (its adapter is unchanged): P1 and P6 pass. P2, P3, P4, P5, P7 and P8 fail on 305, 315, 15, 35, 194 and 162 scenarios, the same counts as at this stage's start. The repo adapter still copies the old TodayScreen graph, so P7 cannot change until NEEDS 4 is done.
- **P7 at 2,000 scenarios** (+200 Auckland), with a scratch copy of the framework, adapter changed as NEEDS 4 describes: **2,200 pass, 0 fail** (103,559 checks). At 300: 330 pass, 0 fail.
  - The adapter changes: `graphDays` with the split carry and the card per day; the graph shown whenever the month has income or a shortfall; P7's `want = e[d].amount`.
  - The repo's P7 formula, `want = e[d].amount − x` on the tried day, assumes a coming day's figure is before its own spending. That subtracts the spend twice now that a coming day shows its entered spending (BUG-GRAPH-AHEAD). With the old formula and the new adapter, 301 of 330 fail, every one on the tried day.
- **Extra scratch check: a graph day equals Today read on that day.** For every check moment, each coming day k ≤ 6 before any pay still to come was compared with monthFigures read on day k. 1,000 scenarios, 35,253 day checks: **0 mismatches**. Before the per-day card there were 2 of 4,518, from a card payment entered for a coming day.

## NEEDS FROM OTHER TRACKS

1. **src/services/monthDays.ts** (stage E3's file). In `DayFigures` add `short: number` and `until: number | null`, and in `read()` add `short: reading.short, until: reading.until` (future days: `short: 0, until: null`). Then remove MR-60's todo in regressions7. With exactly this change it passes strictly. CalendarScreen already reads the fields.
2. **src/screens/TodayScreen.tsx**:
   - Replace `pathWith`'s hand-built today point and its `daysAhead` call with `graphDays(b.income, b.expenses, left, now, b.month.usedBefore, b.setAside, b.carriedNow, 31, pretend && { ahead: pretend.index, amount: pretend.amount }, b.later, card)`. The result already has today first (`isToday`).
   - Show the graph whenever this month has a budget: `if (nothingYet || !b.isThisMonth) return null`. Drop `!today` and `tight`, so a short or over today and short or over days are drawn below zero, as P7's "graphShown" check expects.
   - `card`: pass `(day) => cardOwed(transactions, recurringTransactions, day).owed` in the same change that makes useBudgetMonth pass `card.owed` to spendableToday (E3's NEEDS 1). Until then leave it out, so the graph matches Today.
3. **src/screens/HowTodayScreen.tsx**: after the "Spent today" row, add `{how.today.moved > 0 && <Row label={t("how.moved_today")} value={money(-how.today.moved)} />}`. Until it is added, the rows shown on a day with a move add up to less than "Left to spend today" by the move. The total is still right.
4. **tests/money/toApp.ts, tests/money/properties.ts** (FW):
   - `appTriedSpend`: return null only when `month.totalIncome <= 0 && !shortfallOf(left, saving)`. Otherwise return `graphDays(month.income, month.expenses, left, now, month.usedBefore, saving, figures.carry, 31, pretend, figures.later, (day) => cardOwed(st.transactions, st.recurringTransactions, day).owed)` mapped to `{ day, amount, short }`. `figures.carry` is the split; the bare `carried` total gives different days (scenario #4).
   - In P7, `const want = e[d].amount;` for every d.
   - Verified in a scratch copy: P7 has 0 failures at 2,000.
5. **useBudgetMonth.ts** (E1/E2): E3's NEEDS 1 (pass `card.owed`). The Quick add toast now holds the card, as README §4.2 and MR-69 require. Until Today does too, the two can differ by what is owed on the card.

## Translations

Two new keys in all 10 locales. The 9 non-English strings are **unreviewed**:

| key | en | es | fr | de | pt | ru | zh | ja | hi | ar |
|---|---|---|---|---|---|---|---|---|---|---|
| quick.saved_short | {{name}} {{amount}} · {{short}} short until {{date}} | {{name}} {{amount}} · te faltan {{short}} hasta el {{date}} | {{name}} {{amount}} · il manque {{short}} jusqu’au {{date}} | {{name}} {{amount}} · bis {{date}} fehlen {{short}} | {{name}} {{amount}} · faltam {{short}} até {{date}} | {{name}} {{amount}} · до {{date}} не хватает {{short}} | {{name}} {{amount}} · 到 {{date}} 前还差 {{short}} | {{name}} {{amount}} · {{date}} まで {{short}} 不足 | {{name}} {{amount}} · {{date}} तक {{short}} की कमी | {{name}} {{amount}} · ينقصك {{short}} حتى {{date}} |
| how.moved_today | Moved to savings | Pasado a ahorros | Mis de côté en épargne | In die Ersparnisse verschoben | Passado para a poupança | Переведено в накопления | 转入储蓄 | 貯金に移動 | बचत में डाला गया | نُقل إلى المدخرات |

`node scripts/verify-i18n-consistency.js`: all 10 in sync.

## End state

- `npx tsc --noEmit`: clean.
- `npm test`: 696 tests, 619 pass, 0 fail, 77 todo.
- Strict: MR-21 and MR-44 pass. MR-60 waits for NEEDS 1.
- Nothing committed.

## Risks

- *(Superseded for tried spends by the user's decision D24, 2026-12-17, README §5.5: a dragged day never moves today or earlier days. Entered spends are unchanged.)* **A tried or entered spend for a later day now also lowers the days before it, today included.** This is how Today already treats it: the spend is in L and in Due (D13). People may notice the graph's earlier days move while they drag a later one.
- **TodayScreen still builds today's point itself** until NEEDS 2. In the meantime:
  - A spend tried on a later day leaves today's point unchanged; entering it changes it.
  - The graph is still hidden when today is short.
  - The coming days are already right.
- **The toast and Today can disagree** while a card balance is owed, until NEEDS 5 is done.
- **`moved` is capped at spentToday.** On a day when a refund is larger than the day's spending, part of a move can go unlabelled (spentTodayOf nets refunds against everything). The total stays right.
- **The graph costs more.** Each drag step runs one more spendableToday (today), and with a per-day card it calls cardOwed once per coming day. Measured at about 5–14 ms per graph on framework budgets with up to 108 entries.
