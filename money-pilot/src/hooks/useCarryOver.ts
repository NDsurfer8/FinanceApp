import { useCallback, useMemo } from "react";
import { useData } from "../contexts/DataContext";
import { carryStartOf } from "../services/savingsPlan";
import { usePlanEdit } from "./useSavingsGoal";

// Leftover always goes into savings when a month ends (there is no switch).
// The value is the first month whose leftover counts, as year * 12 +
// month: the month before the budget first had it, or the month savings
// was last reset to. Earlier history is left out on purpose, so old months
// that were never fully tracked cannot distort today's numbers.
//
// It is part of the budget (see services/savingsPlan), so a partner on a
// shared budget has the same setting and the same savings figure.

const lastMonth = () => {
  const now = new Date();
  return now.getFullYear() * 12 + now.getMonth() - 1;
};

/** From which month leftover money goes into savings, and resetting it. */
export const useCarryOverSetting = () => {
  const { budgetPlan } = useData();
  const edit = usePlanEdit();
  // Worked out again when the calendar month changes.
  const thisMonth = lastMonth();
  const start = useMemo(
    () => carryStartOf(budgetPlan, new Date()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [budgetPlan, thisMonth]
  );

  /** Moves the month carry-over counts from, dropping everything before. */
  const setCarryStart = useCallback(
    (value: number) => {
      edit({ kind: "carry", value });
    },
    [edit]
  );

  return {
    carryStart: start,
    setCarryStart,
  };
};

export { carryInto } from "../services/savings";
import { carryInto } from "../services/savings";

export const useCarryInto = (month: Date): number => {
  const { carryStart } = useCarryOverSetting();
  const { transactions, recurringTransactions } = useData();
  const target = month.getFullYear() * 12 + month.getMonth();
  // A month becomes savings when it ends, so the figure is worked out
  // again when the calendar month changes while the app stays open.
  const now = new Date();
  const thisMonth = now.getFullYear() * 12 + now.getMonth();

  return useMemo(
    () => carryInto(transactions, recurringTransactions, carryStart, target),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [carryStart, target, transactions, recurringTransactions, thisMonth]
  );
};
