import { useEffect, useRef } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "./useAuth";
import { useData } from "../contexts/DataContext";
import { billReminderService } from "../services/billReminders";
import { budgetReminderService } from "../services/budgetReminders";

// How long the budget must stay unchanged before reminders are written
// again: a quick run of edits writes them once.
const SETTLE_MS = 3000;

/**
 * Keeps bill and budget reminders in step with the budget. Their words and
 * days are written when they are scheduled, so any change to the budget
 * (an entry added, edited or deleted, a bill skipped, stopped or moved,
 * autopay switched, the saving changed, a partner's edit, joining or
 * leaving a shared budget) writes them again. Done here, from the data,
 * so no screen has to remember to.
 */
export const useRemindersFollowBudget = () => {
  const { user } = useAuth();
  const { transactions, recurringTransactions, budgetPlan, isLoading } =
    useData();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const uid = user?.uid;
    if (!uid || isLoading) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      AsyncStorage.getItem("notification_bill-reminders")
        .then((enabled) =>
          enabled === "true"
            ? billReminderService.scheduleAllBillReminders(uid)
            : undefined
        )
        .catch(() => {});
      budgetReminderService
        .updateBudgetRemindersOnTransactionChange(uid)
        .catch(() => {});
    }, SETTLE_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [user?.uid, transactions, recurringTransactions, budgetPlan, isLoading]);
};
