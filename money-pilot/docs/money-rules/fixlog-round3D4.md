# Round 3, part D4: the graph (2026-12-22)

[← Money rules](README.md) · verification in [graph-verification.md](graph-verification.md)

## What was asked

Verify each graph warning against the approved month-plus-bill-deadlines rule (P-5 daily spread, 2026-12-21) before P7 changes. The preview must equal recording the identical purchase under identical conditions. Don't weaken P7. Keep permanent tests for:
- D24;
- preview = purchase;
- bill deadlines;
- conservation;
- rounding;
- no change to saved data.

## Changes

**App**
- `src/services/monthSummary.ts`:
  - `monthOnDays` and `monthOnDaysFor` (new; MR-92);
  - `daysAhead` and `graphDays` take the per-day month (`onDay`): each later day reads its own month when an entry dated ahead has reached it, and pay arrival and the tried spend apply on top;
  - `dayShownOf` reads `waiting ?? held` (MR-93).
- `src/hooks/useBudgetMonth.ts`: `monthOnDay`, from the same pieces as `month`, `setAside` and `left`.
- `src/screens/TodayScreen.tsx` and `src/components/FirstNumber.tsx`: pass it to the chart and the after-payday forecast.

No screen text changed.

**Validation**
- `tests/money/properties.ts`: P7 with `graphWorld`, `todayShown` and the `recorded`, `forecast` and `deadline` sub-checks, plus the two rule-tied changes (test-changes.md D4-1).
- `tests/money/toApp.ts`: `appNoPayday`, and `appTriedSpend` passes `monthOnDaysFor`.
- `tests/regressionsGraph.test.mts` (new, 10 tests).

## Results

See graph-verification.md for each of the 57 checks, the forecast measurement and the tests. The checks on the final tree are in the D4 report and in release-readiness.md.
