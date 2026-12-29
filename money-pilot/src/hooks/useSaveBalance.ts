import { useMemo, useRef } from "react";
import { Alert } from "react-native";
import { useTranslation } from "react-i18next";
import { useAuth } from "./useAuth";
import { useSavingsGoal } from "./useSavingsGoal";
import { carryOf, useCarryOverSetting } from "./useCarryOver";
import { useToday } from "./useToday";
import { useData } from "../contexts/DataContext";
import { planCorrection } from "../services/correction";
export { aheadTodayOf, answersOf, historyTicksFor, overdueOf, paymentsFor, setupTicksOf, startsTicked } from "../services/correction";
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
 * the two save a balance the same way. The balance keeps its typed figure
 * and what was inside it (README D22: its correction is worked out again
 * when an earlier entry changes) and the answers about today's pay and
 * bills (D19, `sameDayIn`).
 */
export const useSaveBalance = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { transactions, recurringTransactions, savingsPlan, updateTransactionsOptimistically, refreshTransactions } =
    useData();
  const { goal } = useSavingsGoal();
  // What earlier months left over is in the bank balance too: for the
  // month it is now (worked out again when the day changes, and again when
  // a balance is saved, so a screen left open into a new month cannot take
  // the month just ended for a difference to correct).
  const { carryStart } = useCarryOverSetting();
  const today = useToday();
  // Split as Today has it (rollover, savings, U and LB: README D3, §10), so
  // the figures shown here are Today's.
  const carriedAt = (now: Date) =>
    carryOf(transactions, recurringTransactions, savingsPlan, carryStart, now.getFullYear() * 12 + now.getMonth(), now);
  const carried = useMemo(
    () => carriedAt(new Date()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, recurringTransactions, savingsPlan, carryStart, today]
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
   * Saves `balance`, ticking `payments` first. `sameDayIn`: the answers to
   * "Already in this balance?" for what is due today (answersOf; an item
   * left out is not answered, README D19). False when it could not start.
   */
  const saveBalance = (balance: number, payments: any[] = [], sameDayIn: Record<string, boolean> = {}, lateAsked?: string) => {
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
    const { entry: changed, pin } = planCorrection({
      transactions: withPayments,
      recurringTransactions,
      goal,
      now,
      balance,
      carried: carriedAt(now),
      uid,
      sameDayIn,
      lateAsked,
      date: atNoon(now.getTime()),
      // Round 4 decision 4 (the user's, 2026-12-24): a balance lower than
      // expected is a balance adjustment, not spending, whichever way it
      // goes; the same name both ways.
      labels: {
        less: t("home.catch_up_income"),
        more: t("home.catch_up_income"),
      },
    });

    // Nothing to correct still keeps the balance given (see correction.ts).
    const entry = changed ?? pin;
    const tempId = `temp-catchup-${Date.now()}`;
    // Earlier balances of the month stay: only the newest counts
    // (countedBalances), so deleting this one brings the last one back.
    const paidTemps = payments.map((_, index) => `temp-paid-catchup-${tempId}-${index}`);
    updateTransactionsOptimistically((current) => [
      ...current,
      ...payments.map((payment, index) => ({ ...payment, id: paidTemps[index] })),
      ...(entry ? [{ ...entry, id: tempId }] : []),
    ]);
    successFeedback();

    pending = pending
      .then(async () => {
        // Bills marked as already paid are ticked first: the correction was
        // worked out with them paid.
        for (let index = 0; index < payments.length; index++) {
          const paidId = await saveTransaction(payments[index]);
          updateTransactionsOptimistically((current) =>
            current.map((tx) => (tx.id === paidTemps[index] ? { ...payments[index], id: paidId } : tx))
          );
        }
        const id = entry ? await saveTransaction(entry) : null;
        live.clear();
        if (id) live.add(id);
        if (!id) return;
        // Swap the placeholder for the saved entry.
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
