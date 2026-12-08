import { useCallback } from "react";
import { Alert } from "react-native";
import { useTranslation } from "react-i18next";
import { useAuth } from "./useAuth";
import { useData } from "../contexts/DataContext";
import {
  removeTransaction,
  saveTransaction,
  updateTransaction,
} from "../services/userData";
import { isOccurrence } from "../services/recurring";
import { successFeedback, tapFeedback, warningFeedback } from "../utils/feedback";

/**
 * A repeating item (a bill, or income such as a paycheck) is settled for a
 * month when an entry linked to it exists in that month: the bill was paid,
 * the paycheck arrived. Ticking creates that entry; unticking removes it
 * (or, when the entry was an expense the user logged, just unlinks it).
 */
export const useBillPayment = () => {
  const { user } = useAuth();
  const { t } = useTranslation();
  const { transactions, updateTransactionsOptimistically, refreshTransactions } =
    useData();

  const isPaid = useCallback(
    (bill: any) => !!bill?.recurringTransactionId && !isOccurrence(bill),
    []
  );

  const togglePaid = useCallback(
    async (bill: any) => {
      if (!user?.uid || !bill?.recurringTransactionId) return;
      if (String(bill.id).startsWith("temp-")) return; // still being saved
      const uid = user.uid;

      try {
        if (isOccurrence(bill)) {
          const due = new Date(bill.date);
          const now = new Date();
          const sameMonth =
            due.getMonth() === now.getMonth() &&
            due.getFullYear() === now.getFullYear();
          const entry = {
            description: bill.description,
            amount: bill.amount,
            category: bill.category,
            type: (bill.type === "income" ? "income" : "expense") as
              | "income"
              | "expense",
            date: sameMonth ? now.getTime() : bill.date,
            userId: uid,
            recurringTransactionId: bill.recurringTransactionId,
            isManual: true,
            paidByCheck: true,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          const tempId = `temp-${Date.now()}`;
          updateTransactionsOptimistically([
            ...transactions,
            { ...entry, id: tempId },
          ]);
          successFeedback();
          const id = await saveTransaction(entry);
          updateTransactionsOptimistically([
            ...transactions,
            { ...entry, id },
          ]);
        } else if (bill.paidByCheck) {
          tapFeedback();
          updateTransactionsOptimistically(
            transactions.filter((item) => item.id !== bill.id)
          );
          await removeTransaction(uid, bill.id);
        } else {
          // An expense the user logged: keep it, it just stops counting as
          // this bill's payment.
          tapFeedback();
          const { recurringTransactionId: _link, ...entry } = bill;
          updateTransactionsOptimistically(
            transactions.map((item) => (item.id === bill.id ? entry : item))
          );
          await updateTransaction({ ...entry, userId: uid });
        }
      } catch (error) {
        console.error("Error updating bill payment:", error);
        warningFeedback();
        refreshTransactions().catch(() => {});
        Alert.alert(t("common.error"), t("errors.server_error"));
      }
    },
    [
      user?.uid,
      t,
      transactions,
      updateTransactionsOptimistically,
      refreshTransactions,
    ]
  );

  return { isPaid, togglePaid };
};
