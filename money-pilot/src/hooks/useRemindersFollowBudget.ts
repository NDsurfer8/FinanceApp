import { useEffect, useRef } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useTranslation } from "react-i18next";
import { useAuth } from "./useAuth";
import { useData } from "../contexts/DataContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { billReminderService } from "../services/billReminders";
import { budgetReminderService } from "../services/budgetReminders";

// How long the budget must stay unchanged before reminders are written
// again: a quick run of edits writes them once.
const SETTLE_MS = 3000;

// One rewrite at a time: each cancels and schedules again, so two running
// at once could leave both sets behind.
let turn: Promise<void> = Promise.resolve();

/**
 * Keeps bill and budget reminders in step with the budget. Their words and
 * days are written when they are scheduled, so any change to the budget
 * (an entry added, edited or deleted, a bill skipped, stopped or moved,
 * autopay switched, the saving changed, a partner's edit, joining or
 * leaving a shared budget), or to the currency or language they are
 * written in, writes them again: all of them, the weekly check and the
 * category alert included. Done here, from the data, so no screen has to
 * remember to.
 */
export const useRemindersFollowBudget = () => {
  const { user } = useAuth();
  const { transactions, recurringTransactions, budgetPlan, isLoading } =
    useData();
  const { selectedCurrency } = useCurrency();
  const { i18n } = useTranslation();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const uid = user?.uid;
    if (!uid || isLoading) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      turn = turn
        .then(async () => {
          const bills = await AsyncStorage.getItem("notification_bill-reminders");
          if (bills === "true") {
            await billReminderService.scheduleAllBillReminders(uid);
          }
          await budgetReminderService.scheduleAllBudgetReminders(uid);
        })
        .catch(() => {});
    }, SETTLE_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [
    user?.uid,
    transactions,
    recurringTransactions,
    budgetPlan,
    isLoading,
    selectedCurrency,
    i18n.language,
  ]);
};
