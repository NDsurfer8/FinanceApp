import { useCallback, useMemo } from "react";
import { useAuth } from "./useAuth";
import { useData } from "../contexts/DataContext";
import {
  changeFrom,
  goalFor,
  monthIndexOf,
  withChange,
} from "../services/savingsPlan";
import { saveSavingsGoal } from "../services/savingsPlanSync";

/**
 * The monthly saving: kept back before the daily number is worked out, the
 * same way bills are, so saving happens first instead of being whatever is
 * left. It is part of the budget (shared with a partner, kept with the
 * account) and can differ from month to month; see services/savingsPlan.
 */
export const useSavingsGoal = () => {
  const { user } = useAuth();
  const { savingsPlan, updateSavingsPlan } = useData();
  const thisMonth = monthIndexOf(new Date());

  /** This month's saving. */
  const goal = useMemo(
    () => goalFor(savingsPlan, thisMonth),
    [savingsPlan, thisMonth]
  );

  /** The saving for the month `date` is in. */
  const goalIn = useCallback(
    (date: Date) => goalFor(savingsPlan, monthIndexOf(date)),
    [savingsPlan]
  );

  /**
   * Saves `amount` a month from the month `from` is in (never earlier than
   * this month: months gone by keep what they had). Shown at once; it is
   * kept on the phone until the budget has it.
   */
  const setGoal = useCallback(
    async (amount: number, from: Date = new Date()) => {
      const uid = user?.uid;
      if (!uid) return;
      const month = Math.max(monthIndexOf(from), monthIndexOf(new Date()));
      const at = Date.now();
      const { key, change } = changeFrom(month, amount, at, uid);
      const show = () =>
        updateSavingsPlan((current) => withChange(current, key, change));
      show();
      try {
        await saveSavingsGoal(uid, month, amount, at);
      } finally {
        // A refresh that landed before the phone had stored the change
        // would have put the older plan back on screen: show it again.
        show();
      }
    },
    [user?.uid, updateSavingsPlan]
  );

  return { plan: savingsPlan, goal, goalIn, setGoal };
};
