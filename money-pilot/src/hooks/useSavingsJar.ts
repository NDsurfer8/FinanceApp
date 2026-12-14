import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "./useAuth";
import { useData } from "../contexts/DataContext";
import { queuePending, sendPending, tempIdOf } from "../services/outbox";
import { removeTransaction, saveTransaction, updateTransaction } from "../services/userData";
import { toCents } from "../services/monthSummary";
import { showToast } from "../components/Toast";

/**
 * Money in and out of the savings jar (see services/savings, savingsJar).
 * Moving in is an entry marked `toSavings`: out of what can be spent today,
 * like spending. Taking out is an entry marked `fromSavings`: back into the
 * month, shared over its days left, like money that comes in. Either can be
 * changed or removed afterwards. New ones are saved the way Quick add saves
 * an entry: kept on the phone first, shown at once, then sent (see
 * services/outbox).
 */
export const useSavingsJar = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { transactions, updateTransactionsOptimistically } = useData();

  const add = useCallback(
    (amount: number, direction: "in" | "out") => {
      const value = toCents(amount);
      if (!user?.uid || !(value > 0)) return false;
      const uid = user.uid;
      const now = Date.now();
      const transaction = {
        description: t(direction === "in" ? "savings.moved_desc" : "savings.taken_desc"),
        amount: value,
        category: "Savings",
        type: (direction === "in" ? "expense" : "income") as "expense" | "income",
        date: now,
        userId: uid,
        createdAt: now,
        updatedAt: now,
        isManual: true,
        ...(direction === "in" ? { toSavings: true } : { fromSavings: true }),
      };
      const { outboxId, stored } = queuePending(uid, transaction);
      const tempId = tempIdOf(outboxId);
      updateTransactionsOptimistically((current) => [...current, { ...transaction, id: tempId }]);
      sendPending(uid, { outboxId, tx: transaction }, { save: saveTransaction, remove: removeTransaction }, stored)
        .then((id) =>
          updateTransactionsOptimistically((current) =>
            id
              ? current.map((entry) => (entry.id === tempId ? { ...entry, id } : entry))
              : current.filter((entry) => entry.id !== tempId)
          )
        )
        .catch(() => {
          // Not lost: it stays on the phone and is sent again later.
          showToast({ message: t("quick.kept_on_phone"), kind: "offline" });
        });
      return true;
    },
    [t, user?.uid, updateTransactionsOptimistically]
  );

  /** A different amount for one already moved in or taken out. */
  const change = useCallback(
    (id: string, amount: number) => {
      const value = toCents(amount);
      const before = transactions.find((tx: any) => tx.id === id);
      if (!before || !(value > 0)) return false;
      const after = { ...before, amount: value, updatedAt: Date.now() };
      updateTransactionsOptimistically((current) => current.map((tx) => (tx.id === id ? after : tx)));
      updateTransaction(after).catch(() => {
        // Put back what is really saved.
        updateTransactionsOptimistically((current) => current.map((tx) => (tx.id === id ? before : tx)));
        showToast({ message: t("errors.server_error"), kind: "problem" });
      });
      return true;
    },
    [t, transactions, updateTransactionsOptimistically]
  );

  /** Takes one back, as if it had not happened. */
  const remove = useCallback(
    (id: string) => {
      const before = transactions.find((tx: any) => tx.id === id);
      if (!before || !user?.uid) return false;
      updateTransactionsOptimistically((current) => current.filter((tx) => tx.id !== id));
      removeTransaction(user.uid, id).catch(() => {
        updateTransactionsOptimistically((current) => [...current, before]);
        showToast({ message: t("errors.server_error"), kind: "problem" });
      });
      return true;
    },
    [t, transactions, user?.uid, updateTransactionsOptimistically]
  );

  return {
    moveIn: (amount: number) => add(amount, "in"),
    takeOut: (amount: number) => add(amount, "out"),
    change,
    remove,
  };
};
