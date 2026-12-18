import { useCallback, useMemo } from "react";
import { useData } from "../contexts/DataContext";
import { carryStartOf, rolloverFrom, rolloverFromOf, setRolloverFrom } from "../services/savingsPlan";
import { usePlanEdit } from "./useSavingsGoal";

// What earlier months hand on is counted from a first month, as year * 12 +
// month: the month before the budget first had it, or the month savings was
// last reset to by an older version. Earlier history is left out on purpose,
// so old months that were never fully tracked cannot distort today's numbers.
// New resets set savings to an amount instead (README D18, SavingsScreen).
//
// It is part of the budget (see services/savingsPlan), so a partner on a
// shared budget has the same setting and the same savings figure.

const lastMonth = () => {
  const now = new Date();
  return now.getFullYear() * 12 + now.getMonth() - 1;
};

/** From which month earlier months are counted, and changing it. */
export const useCarryOverSetting = () => {
  const { budgetPlan } = useData();
  const edit = usePlanEdit();
  // From when a month's result is split into kept saving and rollover
  // (README D3, §10): the budget's, or the legacy rule until it is known.
  // Also set wherever the plan is read (savingsPlanSync).
  const from = rolloverFromOf(budgetPlan);
  if (rolloverFrom() !== from) setRolloverFrom(from);
  // Worked out again when the calendar month changes.
  const thisMonth = lastMonth();
  const start = useMemo(
    () => carryStartOf(budgetPlan, new Date()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [budgetPlan, thisMonth]
  );

  /**
   * Moves the month counting starts from, dropping everything before.
   * Only older versions' "Reset savings" did this; savings are now set to
   * an amount (D18), which keeps the history.
   */
  const setCarryStart = useCallback(
    (value: number) => {
      edit({ kind: "carry", value });
    },
    [edit]
  );

  return {
    carryStart: start,
    /** See savingsPlan.setRolloverFrom: figures worked out with it change when it does. */
    rolloverFrom: from,
    setCarryStart,
  };
};

export { carryInto, carryOf } from "../services/savings";
import { carryOf } from "../services/savings";
import type { Carry } from "../services/savings";

/**
 * What finished months hand on to the month `month` is in, split into
 * rollover, savings and U (see savings.carryOf; the legacy bridge is 0
 * since rules version 2, README D20), with
 * each month's saving from the budget's plan.
 */
export const useCarry = (month: Date): Carry => {
  const { carryStart, rolloverFrom: from } = useCarryOverSetting();
  const { transactions, recurringTransactions, savingsPlan } = useData();
  const target = month.getFullYear() * 12 + month.getMonth();
  // A month's leftover is split when it ends, so the figure is worked out
  // again when the calendar month changes, or the day (D19 answers and
  // late entries are read by the day).
  const now = new Date();
  const today = now.getFullYear() * 10000 + now.getMonth() * 100 + now.getDate();

  return useMemo(
    () => carryOf(transactions, recurringTransactions, savingsPlan, carryStart, target, new Date()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [carryStart, target, transactions, recurringTransactions, savingsPlan, today, from]
  );
};

/**
 * The same, for screens that pass it on as "money from earlier months":
 * every money function takes it (see monthSummary.Carried), and where it is
 * read as a plain number it is carryInto's total.
 */
export const useCarryInto = (month: Date): number => useCarry(month) as unknown as number;
