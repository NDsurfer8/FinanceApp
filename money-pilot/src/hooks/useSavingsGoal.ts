import { useCallback, useMemo } from "react";
import { Alert } from "react-native";
import i18next from "i18next";
import { useAuth } from "./useAuth";
import { useData } from "../contexts/DataContext";
import { applyEdit, goalFor, monthIndexOf } from "../services/savingsPlan";
import type { PlanEdit } from "../services/savingsPlan";
import { saveBudgetPlanEdit } from "../services/savingsPlanSync";

/**
 * Makes a change to the budget's plan (the monthly saving, or leftover into
 * savings). It shows at once; the budget's own answer replaces it when it
 * comes. Offline it is kept on the phone and sent later.
 */
export const usePlanEdit = () => {
  const { user } = useAuth();
  const { updateBudgetPlan } = useData();
  return useCallback(
    async (edit: PlanEdit) => {
      const uid = user?.uid;
      if (!uid) return;
      updateBudgetPlan((current) => applyEdit(current, edit, uid));
      try {
        const result = await saveBudgetPlanEdit(uid, edit);
        updateBudgetPlan(() => result.plan);
        if (result.conflict) {
          Alert.alert(
            i18next.t("home.savings"),
            i18next.t("home.plan_conflict")
          );
        }
      } catch (error) {
        console.error("Error saving a budget setting");
      }
    },
    [user?.uid, updateBudgetPlan]
  );
};

/**
 * The monthly saving: kept back before the daily number is worked out, the
 * same way bills are, so saving happens first instead of being whatever is
 * left. It is part of the budget (shared with a partner, kept with the
 * account) and can differ from month to month; see services/savingsPlan.
 */
export const useSavingsGoal = () => {
  const { savingsPlan } = useData();
  const edit = usePlanEdit();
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
   * this month: months gone by keep what they had).
   */
  const setGoal = useCallback(
    (amount: number, from: Date = new Date()) =>
      edit({
        kind: "saving",
        month: Math.max(monthIndexOf(from), monthIndexOf(new Date())),
        amount,
      }),
    [edit]
  );

  return { plan: savingsPlan, goal, goalIn, setGoal };
};
