import { useCallback } from "react";
import { Alert } from "react-native";
import { useTranslation } from "react-i18next";
import { useAuth } from "./useAuth";
import { useData } from "../contexts/DataContext";
import { removeTransaction, saveTransaction } from "../services/userData";
import { showToast } from "../components/Toast";
import { TransactionActionsService } from "../services/TransactionActionsService";
import { TransactionBusinessService } from "../services/TransactionBusinessService";
import { successFeedback, warningFeedback } from "../utils/feedback";

/**
 * Deletes a transaction from a list row. A one-off entry goes straight away
 * and can be brought back from the toast; a recurring one asks first, because
 * it also removes future months.
 */
export const useDeleteTransaction = () => {
  const { user } = useAuth();
  const { t } = useTranslation();
  const {
    transactions,
    updateTransactionsOptimistically,
    refreshTransactions,
    refreshRecurringTransactions,
  } = useData();

  return useCallback(
    (transaction: any) => {
      if (!user?.uid || !transaction?.id || transaction.isVirtual) return;
      const uid = user.uid;

      const fail = (error: unknown) => {
        console.error("Error deleting transaction:", error);
        warningFeedback();
        refreshTransactions().catch(() => {});
        Alert.alert(
          t("common.error"),
          t("add_transaction.error_failed_to_delete")
        );
      };

      const isRecurring =
        !!transaction.isRecurring ||
        !!transaction.recurringTransactionId ||
        String(transaction.id).startsWith("projected-");

      if (!isRecurring) {
        updateTransactionsOptimistically(
          transactions.filter((item) => item.id !== transaction.id)
        );
        successFeedback();
        const removal = removeTransaction(uid, transaction.id);
        removal.catch(fail);
        showToast({
          message: t("home.deleted"),
          actionLabel: t("common.undo"),
          onAction: async () => {
            try {
              // Wait for the delete so the restored copy is not removed by it.
              await removal;
              const { id: _id, ...entry } = transaction;
              await saveTransaction({ ...entry, userId: uid });
              await refreshTransactions();
            } catch (error) {
              console.error("Error restoring transaction:", error);
              warningFeedback();
              refreshTransactions().catch(() => {});
            }
          },
        });
        return;
      }

      const futureMonth = TransactionActionsService.isFutureMonth(
        transaction.date
      );
      const monthKey =
        TransactionActionsService.generateMonthKey(transaction.date) || "";

      Alert.alert(
        t("add_transaction.delete_recurring_confirmation"),
        futureMonth
          ? t("add_transaction.delete_this_month_custom")
          : t("add_transaction.delete_recurring_message"),
        [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("common.delete"),
            style: "destructive",
            onPress: async () => {
              try {
                const recurringId =
                  transaction.recurringTransactionId || transaction.id;
                updateTransactionsOptimistically(
                  transactions.filter(
                    (item) =>
                      item.recurringTransactionId !== recurringId &&
                      item.id !== transaction.id
                  )
                );
                const result =
                  await TransactionBusinessService.deleteRecurringTransaction(
                    transaction,
                    uid,
                    futureMonth,
                    monthKey
                  );
                if (!result.success) throw new Error(result.message);
                await Promise.all([
                  refreshTransactions(),
                  refreshRecurringTransactions(),
                ]);
                successFeedback();
              } catch (error) {
                fail(error);
              }
            },
          },
        ]
      );
    },
    [
      user?.uid,
      t,
      transactions,
      updateTransactionsOptimistically,
      refreshTransactions,
      refreshRecurringTransactions,
    ]
  );
};
