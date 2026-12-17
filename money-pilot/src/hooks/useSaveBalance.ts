import { useMemo, useRef } from "react";
import { Alert } from "react-native";
import { useTranslation } from "react-i18next";
import { useAuth } from "./useAuth";
import { useSavingsGoal } from "./useSavingsGoal";
import { carryInto, useCarryOverSetting } from "./useCarryOver";
import { useToday } from "./useToday";
import { useData } from "../contexts/DataContext";
import { planCorrection } from "../services/correction";
export { answersOf, overdueOf, paymentsFor, setupTicksOf, startsTicked } from "../services/correction";
import { removeTransaction, saveTransaction } from "../services/userData";
import { atNoon } from "../services/recurring";
import { successFeedback, warningFeedback } from "../utils/feedback";

// Balances are written to the database one at a time, in the order they
// were given, even if the screen is closed and reopened in between.
let pending: Promise<void> = Promise.resolve();
// Ids of corrections saved since the list was last seen.
const live = new Set<string>();

/**
 * Giving the bank balance: one correction saved for the difference, with
 * any bills or pay marked as already paid ticked first. Shown at once; the
 * writes follow. Used by Update balance and by the bank step of setup, so
 * the two save a balance the same way.
 */
export const useSaveBalance = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { transactions, recurringTransactions, updateTransactionsOptimistically, refreshTransactions } =
    useData();
  const { goal } = useSavingsGoal();
  // What earlier months left over is in the bank balance too: for the
  // month it is now (worked out again when the day changes, and again when
  // a balance is saved, so a screen left open into a new month cannot take
  // the month just ended for a difference to correct).
  const { carryStart } = useCarryOverSetting();
  const today = useToday();
  const carriedAt = (now: Date) =>
    carryInto(transactions, recurringTransactions, carryStart, now.getFullYear() * 12 + now.getMonth(), now);
  const carried = useMemo(
    () => carriedAt(new Date()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, recurringTransactions, carryStart, today]
  );
  const busy = useRef(false);

  // The ids of saved corrections among `list`; the list on screen is
  // updated before the database is.
  const savedIds = (list: any[]) =>
    list.map((tx: any) => String(tx.id)).filter((id: string) => !id.startsWith("temp-"));
  // Removing one that is already gone (deleted from the Expenses list in
  // the meantime) is not a failure: gone is what was wanted.
  const removeIfThere = (uid: string, id: string) =>
    removeTransaction(uid, id).catch((error) => {
      if (!/not found|no transactions/i.test(String(error?.message))) throw error;
    });
  const fail = (error: unknown) => {
    console.error("Error saving balance:", error);
    warningFeedback();
    refreshTransactions().catch(() => {});
    Alert.alert(t("common.error"), t("errors.server_error"));
  };

  /**
   * Saves `balance`, ticking `payments` first. `notInBalance`: today's
   * autopay and direct deposit the bank has not moved yet (see
   * planCorrection). False when it could not start.
   */
  const saveBalance = (balance: number, payments: any[] = [], notInBalance?: string[]) => {
    if (!user?.uid || busy.current || !Number.isFinite(balance)) return false;
    busy.current = true;
    const uid = user.uid;
    const now = new Date();
    const withPayments = [
      ...transactions,
      ...payments.map((entry, index) => ({ ...entry, id: `temp-paid-catchup-${index}` })),
    ];
    // One reading of the clock for all of it: which corrections are
    // replaced and the month the new one belongs to cannot disagree.
    const { entry: changed, pin, replaced: old } = planCorrection({
      transactions: withPayments,
      recurringTransactions,
      goal,
      now,
      balance,
      carried: carriedAt(now),
      uid,
      notInBalance,
      date: atNoon(now.getTime()),
      labels: {
        less: t("home.catch_up_expense"),
        more: t("home.catch_up_income"),
      },
    });

    // Nothing to correct still keeps the balance given (see correction.ts).
    const entry = changed ?? pin;
    const tempId = `temp-catchup-${Date.now()}`;
    const toRemove = savedIds(old);
    const paidTemps = payments.map((_, index) => `temp-paid-catchup-${tempId}-${index}`);
    updateTransactionsOptimistically((current) => [
      ...current.filter((tx) => !old.includes(tx)),
      ...payments.map((payment, index) => ({ ...payment, id: paidTemps[index] })),
      ...(entry ? [{ ...entry, id: tempId }] : []),
    ]);
    successFeedback();

    pending = pending
      .then(async () => {
        // Corrections saved by one still running when this one was given
        // are removed too, so only one is ever left.
        const ids = [...new Set([...toRemove, ...live])];
        // Bills marked as already paid are ticked first: the correction was
        // worked out with them paid.
        for (let index = 0; index < payments.length; index++) {
          const paidId = await saveTransaction(payments[index]);
          updateTransactionsOptimistically((current) =>
            current.map((tx) => (tx.id === paidTemps[index] ? { ...payments[index], id: paidId } : tx))
          );
        }
        // The new one is saved before the old ones are removed, so a save
        // that fails leaves the earlier correction in place, not none.
        const id = entry ? await saveTransaction(entry) : null;
        live.clear();
        if (id) live.add(id);
        await Promise.all(ids.map((oldId) => removeIfThere(uid, oldId)));
        updateTransactionsOptimistically((current) => current.filter((tx) => !ids.includes(String(tx.id))));
        if (!id) return;
        // Swap the placeholder for the saved entry, unless a newer one has
        // already replaced it (that one removes this entry in its turn).
        updateTransactionsOptimistically((current) =>
          current.some((tx) => tx.id === tempId)
            ? current.map((tx) => (tx.id === tempId ? { ...entry, id } : tx))
            : current
        );
      })
      .catch(fail)
      // Free for the next one once this is written (or has failed): setup
      // stays open, and its balance can be given again.
      .finally(() => {
        busy.current = false;
      });
    return true;
  };

  /** Takes the correction back out: the entries alone decide again. */
  const resetBalance = () => {
    if (!user?.uid || busy.current) return false;
    busy.current = true;
    const uid = user.uid;
    const old = planCorrection({ transactions, recurringTransactions, goal, now: new Date() }).replaced;
    const toRemove = savedIds(old);
    updateTransactionsOptimistically((current) => current.filter((tx) => !old.includes(tx)));
    successFeedback();
    pending = pending
      .then(async () => {
        const ids = [...new Set([...toRemove, ...live])];
        live.clear();
        await Promise.all(ids.map((id) => removeIfThere(uid, id)));
      })
      .catch(fail)
      .finally(() => {
        busy.current = false;
      });
    return true;
  };

  return { saveBalance, resetBalance, goal, carried };
};
