import { useCallback } from "react";
import { useAuth } from "./useAuth";
import { useData } from "../contexts/DataContext";
import { updateRecurringTransaction } from "../services/userData";
import { deleteRecurringTransaction } from "../services/transactionService";

/**
 * Saves changes to a repeating item. The list updates straight away and the
 * write follows; if the write fails the list is reloaded and the error is
 * passed on.
 */
export const useRecurring = () => {
  const { user } = useAuth();
  const {
    recurringTransactions,
    updateRecurringTransactionsOptimistically,
    refreshRecurringTransactions,
  } = useData();

  const apply = useCallback(
    async (next: any[], write: (uid: string) => Promise<void>) => {
      if (!user?.uid) return;
      updateRecurringTransactionsOptimistically(next);
      try {
        await write(user.uid);
      } catch (error) {
        refreshRecurringTransactions().catch(() => {});
        throw error;
      }
    },
    [
      user?.uid,
      updateRecurringTransactionsOptimistically,
      refreshRecurringTransactions,
    ]
  );

  const saveTemplate = useCallback(
    (template: any) =>
      apply(
        recurringTransactions.map((item) =>
          item.id === template.id ? template : item
        ),
        (uid) =>
          updateRecurringTransaction({
            ...template,
            // An empty list or object must be written as a removal.
            skippedMonths: template.skippedMonths?.length
              ? template.skippedMonths
              : null,
            monthOverrides:
              template.monthOverrides &&
              Object.keys(template.monthOverrides).length
                ? template.monthOverrides
                : null,
            userId: uid,
          })
      ),
    [apply, recurringTransactions]
  );

  const removeTemplate = useCallback(
    (template: any) =>
      apply(
        recurringTransactions.filter((item) => item.id !== template.id),
        (uid) => deleteRecurringTransaction(template.id, uid)
      ),
    [apply, recurringTransactions]
  );

  const findTemplate = useCallback(
    (entry: any) => {
      const id =
        entry?.recurringTransactionId ||
        (entry?.isRecurring ? entry.id : undefined);
      return id
        ? recurringTransactions.find((item) => item.id === id)
        : undefined;
    },
    [recurringTransactions]
  );

  return { findTemplate, saveTemplate, removeTemplate };
};
