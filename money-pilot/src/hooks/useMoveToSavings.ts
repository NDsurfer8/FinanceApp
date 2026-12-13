import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "./useAuth";
import { useData } from "../contexts/DataContext";
import { queuePending, sendPending, tempIdOf } from "../services/outbox";
import { removeTransaction, saveTransaction } from "../services/userData";
import { toCents } from "../services/monthSummary";
import { showToast } from "../components/Toast";

/**
 * Moving money into the savings jar (see services/savings, savingsJar): an
 * entry marked `toSavings`, out of what can be spent today, like spending,
 * and into the jar. It is saved the way Quick add saves an entry: kept on
 * the phone first, shown at once, then sent (see services/outbox).
 */
export const useMoveToSavings = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { updateTransactionsOptimistically } = useData();

  return useCallback(
    (amount: number) => {
      const value = toCents(amount);
      if (!user?.uid || !(value > 0)) return false;
      const uid = user.uid;
      const now = Date.now();
      const transaction = {
        description: t("savings.moved_desc"),
        amount: value,
        category: "Savings",
        type: "expense" as const,
        date: now,
        userId: uid,
        createdAt: now,
        updatedAt: now,
        isManual: true,
        toSavings: true,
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
          showToast({ message: t("quick.kept_on_phone") });
        });
      return true;
    },
    [t, user?.uid, updateTransactionsOptimistically]
  );
};
