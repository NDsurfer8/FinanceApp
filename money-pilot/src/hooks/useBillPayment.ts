import { useCallback, useRef } from "react";
import { Alert } from "react-native";
import { useTranslation } from "react-i18next";
import { useAuth } from "./useAuth";
import { useData } from "../contexts/DataContext";
import {
  removeTransaction,
  saveTransaction,
  updateTransaction,
} from "../services/userData";
import {
  atNoon,
  isAutoPaid,
  isOccurrence,
  withAutoPay,
} from "../services/recurring";
import { useRecurring } from "./useRecurring";
import { successFeedback, tapFeedback, warningFeedback } from "../utils/feedback";

const monthKey = (date: number) => {
  const value = new Date(date);
  return `${value.getFullYear()}-${value.getMonth()}`;
};

/**
 * A repeating item (a bill, or income such as a paycheck) is settled for a
 * month when an entry linked to it exists in that month: the bill was paid,
 * the paycheck arrived. Ticking creates that entry; unticking removes it
 * (or, when the entry was an expense the user logged, just unlinks it).
 *
 * Every tap takes effect on screen at once. The database work for one bill
 * runs strictly in order, and each step looks at what the user wants *now*,
 * so tapping quickly, ticking several bills in a row, or a refresh landing
 * mid-save can never leave a tick in the wrong state.
 */
export const useBillPayment = () => {
  const { user } = useAuth();
  const { t } = useTranslation();
  const { getTransactions, updateTransactionsOptimistically, refreshTransactions } =
    useData();
  const { findTemplate, saveTemplate } = useRecurring();

  // Every change is applied to the newest list (shared with every other
  // screen that saves), including changes React has not rendered yet.
  const apply = updateTransactionsOptimistically as (
    change: (current: any[]) => any[]
  ) => void;

  // Per bill and month: whether the user wants it paid, and the queue of
  // database work still running for it.
  const wanted = useRef(new Map<string, boolean>());
  const queues = useRef(new Map<string, Promise<void>>());

  const isPaid = useCallback(
    (bill: any) =>
      !!bill?.recurringTransactionId &&
      (!isOccurrence(bill) || isAutoPaid(bill)),
    []
  );

  const togglePaid = useCallback(
    (bill: any) => {
      if (!user?.uid || !bill?.recurringTransactionId) return;
      // Paid by autopay (or pay on direct deposit): there is no tick to
      // take back. If it did not go through, autopay is switched off from
      // this occurrence on, which leaves it to be ticked by hand; what was
      // counted before it stays counted.
      if (isAutoPaid(bill)) {
        tapFeedback();
        const template = findTemplate(bill);
        if (!template) return;
        const income = bill.type === "income";
        Alert.alert(
          t(income ? "home.auto_received_title" : "home.auto_paid_title"),
          t(income ? "home.auto_received_message" : "home.auto_paid_message"),
          [
            { text: t("common.cancel"), style: "cancel" },
            {
              text: t(income ? "home.auto_received_off" : "home.auto_paid_off"),
              style: "destructive",
              onPress: () => {
                saveTemplate(withAutoPay(template, false, bill.date)).catch(
                  (error) => {
                    console.error("Error switching autopay off:", error);
                    Alert.alert(t("common.error"), t("errors.server_error"));
                  }
                );
              },
            },
          ]
        );
        return;
      }
      const uid = user.uid;
      const templateId = bill.recurringTransactionId;
      // An item that comes every week or two has several occurrences in a
      // month; each is ticked on its own, known by its day.
      const day: string | undefined = bill.occurrenceKey;
      const month = monthKey(bill.date);
      const key = `${templateId}-${month}${day ? `-${day}` : ""}`;
      const tempId = `temp-paid-${key}`;
      const inThisSlot = (item: any) =>
        item.recurringTransactionId === templateId &&
        monthKey(item.date) === month &&
        (!day || item.occurrenceKey === day);

      const enqueue = (work: () => Promise<void>) => {
        const run = (queues.current.get(key) ?? Promise.resolve())
          .then(work)
          .catch((error) => {
            console.error("Error updating bill payment:", error);
            warningFeedback();
            wanted.current.delete(key);
            refreshTransactions().catch(() => {});
            Alert.alert(t("common.error"), t("errors.server_error"));
          });
        queues.current.set(key, run);
      };

      if (isOccurrence(bill)) {
        // Tick: show it paid now, save the payment behind the scenes.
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
          // Pay ticked after its day most likely came on its day: dated so,
          // so what was paid in between is set against it. Ticked early,
          // it counts from today, when it was said to have arrived.
          date:
            bill.type === "income" && bill.date <= now.getTime()
              ? bill.date
              : sameMonth
              ? atNoon(now.getTime())
              : bill.date,
          userId: uid,
          recurringTransactionId: templateId,
          ...(day ? { occurrenceKey: day } : {}),
          ...(bill.paymentType ? { paymentType: bill.paymentType } : {}),
          isManual: true,
          paidByCheck: true,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        wanted.current.set(key, true);
        successFeedback();
        apply((current) => [
          ...current.filter((item) => item.id !== tempId),
          { ...entry, id: tempId },
        ]);

        enqueue(async () => {
          // Unticked again before the save began: nothing to write.
          if (wanted.current.get(key) !== true) return;
          // Already saved by an earlier tap (for example a refresh briefly
          // showed it unpaid and it was tapped again): do not save it twice.
          const saved = getTransactions().find(
            (item) =>
              inThisSlot(item) &&
              item.paidByCheck &&
              !String(item.id).startsWith("temp-")
          );
          if (saved) {
            apply((current) => current.filter((item) => item.id !== tempId));
            return;
          }
          const id = await saveTransaction(entry);
          if (wanted.current.get(key) === true) {
            // Swap the placeholder for the saved entry (or put it back if a
            // refresh dropped the placeholder in the meantime).
            apply((current) => [
              ...current.filter((item) => item.id !== tempId && item.id !== id),
              { ...entry, id },
            ]);
          } else {
            // Unticked while it was saving: take it back out.
            apply((current) =>
              current.filter((item) => item.id !== tempId && item.id !== id)
            );
            await removeTransaction(uid, id);
          }
        });
        return;
      }

      // Untick.
      tapFeedback();
      wanted.current.set(key, false);

      if (String(bill.id).startsWith("temp-")) {
        // Still being saved: hide it now; the save step above removes it.
        apply((current) => current.filter((item) => item.id !== bill.id));
        enqueue(async () => {});
        return;
      }

      if (bill.paidByCheck) {
        // Remove every tick-made payment for this bill in this month, so a
        // stray duplicate can never keep it looking paid.
        const doomed = getTransactions().filter(
          (item) => inThisSlot(item) && item.paidByCheck
        );
        apply((current) => current.filter((item) => !doomed.includes(item)));
        enqueue(async () => {
          await Promise.all(
            doomed
              .filter((item) => !String(item.id).startsWith("temp-"))
              .map((item) => removeTransaction(uid, item.id))
          );
        });
        return;
      }

      // An expense the user logged: keep it, it just stops counting as this
      // bill's payment.
      const {
        recurringTransactionId: _link,
        occurrenceKey: _day,
        ...entry
      } = bill;
      apply((current) =>
        current.map((item) => (item.id === bill.id ? entry : item))
      );
      enqueue(async () => {
        await updateTransaction({ ...entry, userId: uid });
      });
    },
    [
      user?.uid,
      t,
      apply,
      getTransactions,
      refreshTransactions,
      findTemplate,
      saveTemplate,
    ]
  );

  return { isPaid, togglePaid };
};
