import { useCallback, useMemo } from "react";
import { useData } from "../contexts/DataContext";
import { carryStartOf } from "../services/savingsPlan";
import { usePlanEdit } from "./useSavingsGoal";

// Carry-over ("Put leftover into savings") is on unless switched off in
// Settings. When on, the value is the first month whose leftover counts, as
// year * 12 + month: the month before it was switched on, or for someone
// who never touched the switch, the month before the budget first had it.
// Earlier history is left out on purpose, so old months that were never
// fully tracked cannot distort today's numbers.
//
// It is part of the budget (see services/savingsPlan), so a partner on a
// shared budget has the same setting and the same savings figure.

const lastMonth = () => {
  const now = new Date();
  return now.getFullYear() * 12 + now.getMonth() - 1;
};

/** The Settings switch for carrying leftover money into the next month. */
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

  const toggleCarryOver = useCallback(() => {
    edit({ kind: "carry", value: start === null ? lastMonth() : "off" });
  }, [edit, start]);

  /** Moves the month carry-over counts from, dropping everything before. */
  const setCarryStart = useCallback(
    (value: number) => {
      edit({ kind: "carry", value });
    },
    [edit]
  );

  return {
    carryOver: start !== null,
    carryStart: start,
    toggleCarryOver,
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
