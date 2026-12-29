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
  dayKeyOf,
  isAutoPaid,
  isOccurrence,
  paidForOf,
  tickIdOf,
  withAutoPay,
} from "../services/recurring";
import { withBalanceAnswer } from "../services/entryQuestions";
import { askInBalance } from "../utils/entryAlerts";
import { useRecurring } from "./useRecurring";
import { successFeedback, tapFeedback, warningFeedback } from "../utils/feedback";

const monthKey = (date: number) => {
  const value = new Date(date);
  return `${value.getFullYear()}-${value.getMonth()}`;
};

/**
 * The month of the occurrence an entry pays: the one it names (`paidFor`,
 * D10), else the day it was due (a tick made in another month), else its
 * own date.
 */
const occurrenceMonthOf = (item: any) => {
  const named = paidForOf(item);
  if (named) {
    const [year, month] = named.split("-").map(Number);
    return `${year}-${month - 1}`;
  }
  const due = Number(item?.scheduledFor);
  return monthKey(due > 0 ? due : item.date);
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
  const { t, i18n } = useTranslation();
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
      const month = occurrenceMonthOf(bill);
      const key = `${templateId}-${month}${day ? `-${day}` : ""}`;
      const tempId = `temp-paid-${key}`;
      const inThisSlot = (item: any) =>
        item.recurringTransactionId === templateId &&
        occurrenceMonthOf(item) === month &&
        (!day || (paidForOf(item) ?? item.occurrenceKey) === day);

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
        const now = new Date();
        const ticked = {
          description: bill.description,
          amount: bill.amount,
          category: bill.category,
          type: (bill.type === "income" ? "income" : "expense") as
            | "income"
            | "expense",
          // Dated the day it was confirmed (paid or received), never moved
          // to another day, also for an occurrence of another month (last
          // month's bill paid late, D8; next month's pay arrived early,
          // README §2.3): it names the occurrence it settles (`paidFor`),
          // and the day it was scheduled for is kept apart (MR-07, MR-30).
          date: atNoon(now.getTime()),
          scheduledFor: bill.date,
          userId: uid,
          recurringTransactionId: templateId,
          // The occurrence it pays, by its day (D10), whatever day it is
          // dated.
          paidFor: day || dayKeyOf(bill.date),
          ...(day ? { occurrenceKey: day } : {}),
          ...(bill.paymentType ? { paymentType: bill.paymentType } : {}),
          // The row of what is still to pay of a partly paid bill: paying the
          // rest adds up with what was paid, whoever paid it (README §3
          // rulings, D10), never the same payment again (D11).
          ...(bill.partlyPaid ? { paidRest: true } : {}),
          isManual: true,
          paidByCheck: true,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };

        const tick = (entry: typeof ticked & { inBalance?: boolean }) => {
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
            // (The rest of a partly paid bill is a payment of its own: the
            // part already paid does not make it saved.)
            const saved = getTransactions().find(
              (item) =>
                inThisSlot(item) &&
                item.paidByCheck &&
                !String(item.id).startsWith("temp-") &&
                (entry.paidRest !== true || item.paidRest === true)
            );
            if (saved) {
              apply((current) => current.filter((item) => item.id !== tempId));
              return;
            }
            // One record per occurrence (README D11): two phones ticking it
            // write the same key, not two payments.
            // The rest of a partly paid bill gets a record of its own, so the
            // part already paid is kept.
            const id = await saveTransaction(
              (entry.paidRest === true ? { ...entry } : { ...entry, key: tickIdOf(templateId, entry.paidFor) }) as any
            );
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
        };

        // D7: a bill or pay due before the last balance given, ticked after
        // it: asked once whether the balance already had it. Until then the
        // cautious reading holds (a bill is not in it, pay is).
        withBalanceAnswer(ticked, getTransactions(), (givenAt) =>
          askInBalance(t, i18n.language, givenAt, bill.description)
        )
          .then(tick)
          .catch(() => tick(ticked));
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
        paidFor: _paidFor,
        paidRest: _rest,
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
      i18n.language,
      apply,
      getTransactions,
      refreshTransactions,
      findTemplate,
      saveTemplate,
    ]
  );

  return { isPaid, togglePaid };
};
