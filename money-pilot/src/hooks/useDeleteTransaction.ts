import { useCallback } from "react";
import { Alert } from "react-native";
import { useTranslation } from "react-i18next";
import { useAuth } from "./useAuth";
import { useRecurring } from "./useRecurring";
import { useData } from "../contexts/DataContext";
import { removeTransaction, saveTransaction, updateTransaction } from "../services/userData";
import { occurrenceIdOf, reversedSameDayAnswers, standingYesOf } from "../services/balanceMoment";
import {
  isOccurrence,
  periodDays,
  isByDays,
  slotKeyOf,
  stoppedBefore,
  withSkippedMonth,
  withoutSkippedMonth,
} from "../services/recurring";
import { showToast } from "../components/Toast";
import { successFeedback, warningFeedback } from "../utils/feedback";

/**
 * Deletes an entry. A one-off entry goes straight away and can be brought
 * back from the toast. A repeating one asks whether to remove just this month
 * or this month and every month after it; earlier months always stay.
 */
export const useDeleteTransaction = () => {
  const { user } = useAuth();
  const { t } = useTranslation();
  const { findTemplate, saveTemplate, removeTemplate } = useRecurring();
  const { updateTransactionsOptimistically, refreshTransactions, getTransactions } = useData();

  return useCallback(
    (transaction: any, onDone?: () => void) => {
      if (!user?.uid || !transaction?.id) return;
      const uid = user.uid;
      const saved = !isOccurrence(transaction);
      // An expense the user logged that happened to settle a bill is still
      // just an expense: deleting it removes that entry (with Undo) and the
      // bill goes back to unpaid. Only a bill row itself, or a payment made
      // by ticking it, asks about the repeating series.
      const loggedPayment =
        saved && !!transaction.recurringTransactionId && !transaction.paidByCheck;
      const template = loggedPayment ? undefined : findTemplate(transaction);

      const fail = (error: unknown) => {
        console.error("Error deleting transaction:", error);
        warningFeedback();
        refreshTransactions().catch(() => {});
        Alert.alert(
          t("common.error"),
          t("add_transaction.error_failed_to_delete")
        );
      };

      // Removes the saved entry (if there is one) from the list and the server.
      const removeSaved = (): Promise<void> => {
        if (!saved) return Promise.resolve();
        updateTransactionsOptimistically((current) =>
          current.filter((item) => item.id !== transaction.id)
        );
        return removeTransaction(uid, transaction.id);
      };

      if (!template) {
        if (!saved) return;
        const removal = removeSaved();
        removal.catch(fail);
        successFeedback();
        onDone?.();
        showToast({
          message: t("home.deleted"),
          actionLabel: t("common.undo"),
          onAction: async () => {
            // Back in the list at once; saving it again follows.
            updateTransactionsOptimistically((current) =>
              current.some((item) => item.id === transaction.id)
                ? current
                : [...current, transaction]
            );
            try {
              // Wait for the delete so the restored copy is not removed by
              // it. If the delete itself failed, the entry was never gone.
              const deleted = await removal.then(
                () => true,
                () => false
              );
              if (deleted) {
                // The database refuses fields without a value.
                const entry = Object.fromEntries(
                  Object.entries(transaction).filter(
                    ([key, value]) => key !== "id" && value !== undefined
                  )
                );
                await saveTransaction({ ...entry, userId: uid } as any);
              }
              await refreshTransactions();
            } catch (error) {
              console.error("Error restoring transaction:", error);
              warningFeedback();
              refreshTransactions().catch(() => {});
              Alert.alert(
                t("common.error"),
                t("add_transaction.error_failed_to_save")
              );
            }
          },
        });
        return;
      }

      // One occurrence of the series: a month, or for an item that comes
      // every week or two, a single day.
      const key = slotKeyOf(template, transaction);
      const period = periodDays(template);
      // One known by its day (every week or two, or twice a month).
      const byDays = isByDays(template);

      // README §8.5 P-13: skipping is not reversing an answer. An item a
      // balance's screen answered "Yes, already in this balance" is skipped
      // only after "Skip it anyway?"; Skip it is the explicit reversal (the
      // answer becomes No, with when it changed), Keep it skips nothing.
      const occurrenceId = occurrenceIdOf({ ...transaction, recurringTransactionId: template.id });
      const answeredBy = occurrenceId ? standingYesOf(getTransactions(), occurrenceId) : null;

      const skipMonth = async (reversed: any[]) => {
        try {
          const skipped = withSkippedMonth(template, key);
          successFeedback();
          onDone?.();
          if (reversed.length) {
            const byId = new Map(reversed.map((tx) => [String(tx.id), tx]));
            updateTransactionsOptimistically((current) => current.map((item) => byId.get(String(item.id)) ?? item));
            await Promise.all(reversed.map((tx) => updateTransaction({ ...tx, userId: tx.userId ?? uid })));
          }
          await Promise.all([removeSaved(), saveTemplate(skipped)]);
          if (!saved) {
            showToast({
              message: t("home.deleted"),
              actionLabel: t("common.undo"),
              onAction: async () => {
                try {
                  await saveTemplate(withoutSkippedMonth(skipped, key));
                  // Undo brings the answer back too: nothing was changed.
                  if (answeredBy && reversed.length) {
                    updateTransactionsOptimistically((current) =>
                      current.map((item) => (String(item.id) === String(answeredBy.id) ? answeredBy : item))
                    );
                    await updateTransaction({ ...answeredBy, userId: answeredBy.userId ?? uid });
                  }
                } catch (error) {
                  console.error("Error restoring month:", error);
                  warningFeedback();
                }
              },
            });
          }
        } catch (error) {
          fail(error);
        }
      };

      const thisMonthOnly = () => {
        if (!answeredBy || !occurrenceId) return skipMonth([]);
        const day = new Date(Number(answeredBy.createdAt) || Number(answeredBy.date) || Date.now());
        Alert.alert(
          transaction.description || template.name,
          t("skip.answered_confirm", {
            name: transaction.description || template.name,
            date: day.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
          }),
          [
            { text: t("skip.keep"), style: "cancel" },
            {
              text: t("skip.skip"),
              style: "destructive",
              onPress: () => skipMonth(reversedSameDayAnswers(getTransactions(), occurrenceId, Date.now())),
            },
          ]
        );
      };

      const thisAndFuture = async () => {
        try {
          const ended = stoppedBefore(template, transaction);
          successFeedback();
          onDone?.();
          await Promise.all([
            removeSaved(),
            ended ? saveTemplate(ended) : removeTemplate(template),
          ]);
        } catch (error) {
          fail(error);
        }
      };

      Alert.alert(
        transaction.description || template.name,
        period === 7
          ? t("home.delete_repeating_weekly")
          : period === 14
          ? t("home.delete_repeating_biweekly")
          : byDays
          ? t("home.delete_repeating_semimonthly")
          : t("home.delete_repeating_message"),
        [
          {
            text: byDays
              ? t("home.delete_this_one")
              : t("home.delete_this_month"),
            onPress: thisMonthOnly,
          },
          {
            text: byDays ? t("home.delete_later") : t("home.delete_future"),
            style: "destructive",
            onPress: thisAndFuture,
          },
          { text: t("common.cancel"), style: "cancel" },
        ]
      );
    },
    [
      user?.uid,
      t,
      findTemplate,
      saveTemplate,
      removeTemplate,
      updateTransactionsOptimistically,
      refreshTransactions,
      getTransactions,
    ]
  );
};
