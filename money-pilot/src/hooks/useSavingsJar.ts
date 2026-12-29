import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "./useAuth";
import { useCarry, useCarryOverSetting } from "./useCarryOver";
import { useData } from "../contexts/DataContext";
import { queuePending, sendPending, tempIdOf } from "../services/outbox";
import { removeTransaction, saveTransaction, updateTransaction } from "../services/userData";
import { monthFigures, toCents } from "../services/monthSummary";
import { canDeleteMove, isFromSavings, jarAfterRemoving, savingsSetEntry } from "../services/savings";
import { moneyDigits } from "../utils/money";
import { showToast } from "../components/Toast";

/**
 * Money in and out of the savings jar (see services/savings, savingsJar).
 * Moving in is an entry marked `toSavings`: out of what can be spent today,
 * like spending. Taking out is an entry marked `fromSavings`: back into the
 * month, shared over its days left, like money that comes in. Either can be
 * changed or removed afterwards. Never more can be taken out than the
 * savings total holds (README D9): that is refused. New ones are saved the
 * way Quick add saves an entry: kept on the phone first, shown at once, then
 * sent (see services/outbox).
 */
export const useSavingsJar = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { transactions, recurringTransactions, savingsPlan, updateTransactionsOptimistically } = useData();
  const carry = useCarry(new Date());
  const { carryStart } = useCarryOverSetting();

  /** The savings total now (D9): max(S, 0) + SaveHeld. */
  const totalNow = useCallback(
    () => monthFigures(transactions, recurringTransactions, savingsPlan, new Date(), carry).savingsTotal,
    [transactions, recurringTransactions, savingsPlan, carry]
  );
  /** More than the total by at least one minor unit. */
  const beyond = (amount: number, total: number) => toCents(amount - total) >= 10 ** -moneyDigits();

  /** Saves a move in or out the way Quick add saves an entry. */
  const save = useCallback(
    (transaction: any) => {
      const uid = user?.uid;
      if (!uid) return false;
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

  const add = useCallback(
    (amount: number, direction: "in" | "out") => {
      const value = toCents(amount);
      if (!user?.uid || !(value > 0)) return false;
      // Only what savings hold can be taken out (D9).
      if (direction === "out" && beyond(value, totalNow())) return false;
      const now = Date.now();
      return save({
        description: t(direction === "in" ? "savings.moved_desc" : "savings.taken_desc"),
        amount: value,
        category: "Savings",
        type: (direction === "in" ? "expense" : "income") as "expense" | "income",
        date: now,
        userId: user.uid,
        createdAt: now,
        updatedAt: now,
        isManual: true,
        ...(direction === "in" ? { toSavings: true } : { fromSavings: true }),
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, user?.uid, save, totalNow]
  );

  /**
   * Sets savings to `amount` (README D18): what the savings total really
   * is. The difference is taken out of savings, or moved in, from or to what
   * is left to spend (rollover), so an earlier overspend is kept and the
   * bank figure does not change. `total` is the savings total the person
   * saw in the confirmation.
   */
  const setTo = useCallback(
    (amount: number, total: number) => {
      if (!user?.uid) return false;
      const entry = savingsSetEntry(total, amount, new Date(), user.uid, { transactions, carryStart });
      if (!entry) return true;
      return save({ ...entry, description: t("savings.set_desc") });
    },
    [t, user?.uid, save, transactions, carryStart]
  );

  /** A different amount for one already moved in or taken out. */
  const change = useCallback(
    (id: string, amount: number) => {
      const value = toCents(amount);
      const before = transactions.find((tx: any) => tx.id === id);
      if (!before || !(value > 0)) return false;
      // More taken out, or less moved in: never beyond what savings hold.
      const was = Number(before.amount) || 0;
      const more = isFromSavings(before) ? value - was : was - value;
      if (more > 0 && beyond(more, totalNow())) return false;
      const after = { ...before, amount: value, updatedAt: Date.now() };
      updateTransactionsOptimistically((current) => current.map((tx) => (tx.id === id ? after : tx)));
      updateTransaction(after).catch(() => {
        // Put back what is really saved.
        updateTransactionsOptimistically((current) => current.map((tx) => (tx.id === id ? before : tx)));
        showToast({ message: t("errors.server_error"), kind: "problem" });
      });
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, transactions, updateTransactionsOptimistically, totalNow]
  );

  /** Takes one back, as if it had not happened. */
  const remove = useCallback(
    (id: string) => {
      const before = transactions.find((tx: any) => tx.id === id);
      if (!before || !user?.uid) return false;
      // A move in whose money was taken out since can't go: the jar would
      // fall below zero (the user's decision of 2026-12-27). The Savings
      // screen says so before it gets here.
      if (before.toSavings === true && !canDeleteMove(jarAfterRemoving(transactions, recurringTransactions, savingsPlan, carryStart, id, new Date())))
        return false;
      updateTransactionsOptimistically((current) => current.filter((tx) => tx.id !== id));
      removeTransaction(user.uid, id).catch(() => {
        updateTransactionsOptimistically((current) => [...current, before]);
        showToast({ message: t("errors.server_error"), kind: "problem" });
      });
      return true;
    },
    [t, transactions, recurringTransactions, savingsPlan, carryStart, user?.uid, updateTransactionsOptimistically]
  );

  return {
    moveIn: (amount: number) => add(amount, "in"),
    takeOut: (amount: number) => add(amount, "out"),
    setTo,
    change,
    remove,
  };
};
