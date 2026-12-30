import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import * as Notifications from "expo-notifications";
import { useTranslation } from "react-i18next";
import { useAuth } from "./useAuth";
import { useData } from "../contexts/DataContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useSubscription } from "../contexts/SubscriptionContext";
import { amountsHidden } from "../services/checkInSchedule";
import { NO_SETTINGS, noteCardSeen, noteImported, watchApplePay } from "../services/applePay";
import type { ApplePaySettings } from "../services/applePay";
import { categoryFor, entryOfInboxItem, inboxEntryKey, phoneSettingsOf, sortInbox } from "../services/applePayInbox";
import type { InboxItem } from "../services/applePayInbox";
import { inboxAvailable, readInbox, removeFromInbox, writePhoneSettings } from "../services/applePayInboxNative";
import { parseEntry } from "../services/aiEntry";
import { pendingOf, queuePending, sendPending, tempIdOf } from "../services/outbox";
import { getUserBudgetCategories, removeTransaction, saveTransaction } from "../services/userData";
import { categoryLabel } from "../utils/categories";

/** How long the AI may take to file one purchase before the catch-all is used. */
const AI_WAIT_MS = 15000;
/**
 * How long adding waits for the person's Apple Pay settings (the
 * categories they chose for merchants) before going on without them: with
 * no signal they may never come.
 */
const SETTINGS_WAIT_MS = 3000;

const within = <T,>(promise: Promise<T>, ms: number) =>
  Promise.race([promise, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);

/**
 * Apple Pay without internet: keeps the phone's "Add Apple Pay purchase"
 * action in step with the person's settings, and adds the purchases it kept
 * (services/applePayInbox). Runs while signed in: when the app opens, when
 * it comes back to the front, and when the action says it kept one while
 * the app is open.
 *
 * Each automatic purchase goes through the outbox, like a quick add, so it
 * is added with no signal too and sent when there is one. It is taken off
 * the phone's list only once it is in the outbox; if the app closes before
 * that, it is added again next time under the same key (one entry).
 *
 * Does nothing on Android or in builds made before the action.
 */
export const useApplePayInbox = () => {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const { selectedCurrency } = useCurrency();
  const { hasPremiumAccess } = useSubscription();
  const { getTransactions, updateTransactionsOptimistically } = useData();
  const uid = user?.uid;
  const premium = hasPremiumAccess();
  const settings = useRef<ApplePaySettings>(NO_SETTINGS);
  // Resolved once the settings have arrived for this account.
  const settingsArrived = useRef<{ uid?: string; promise: Promise<void>; resolve: () => void }>(
    null as any
  );
  if (!settingsArrived.current || settingsArrived.current.uid !== uid) {
    let resolve = () => {};
    const promise = new Promise<void>((done) => (resolve = done));
    settingsArrived.current = { uid, promise, resolve };
  }
  const busy = useRef(false);
  const again = useRef(false);
  // The newest values for a run started by an event.
  const latest = useRef({ t, selectedCurrency, getTransactions, updateTransactionsOptimistically });
  latest.current = { t, selectedCurrency, getTransactions, updateTransactionsOptimistically };

  // The action's own copy of what it needs to decide.
  useEffect(() => {
    if (!uid || !inboxAvailable()) return;
    let current = true;
    const write = (next: ApplePaySettings) => {
      settings.current = next;
      settingsArrived.current.resolve();
      amountsHidden()
        .catch(() => false)
        .then((hidden) => {
          if (current) writePhoneSettings(phoneSettingsOf(uid, next, premium, hidden, (key, options) => t(key, options ?? {})));
        });
    };
    const stop = watchApplePay(uid, write);
    return () => {
      current = false;
      stop();
    };
  }, [uid, premium, t, i18n.language]);

  useEffect(() => {
    if (!uid || !inboxAvailable()) return;

    // ai.off: the AI failed once in this run (no signal, most likely), so
    // the rest are filed without waiting on it again.
    const addOne = async (item: InboxItem, names: string[], ai: { off: boolean }) => {
      const { selectedCurrency: currency, updateTransactionsOptimistically: update } = latest.current;
      const learned = item.merchantKey ? settings.current.merchants[item.merchantKey] : null;
      let suggested: { category?: string; description?: string } | null = null;
      if (!learned && !ai.off && item.merchant && item.amount !== null) {
        try {
          const found = await within(
            parseEntry({
              text: `${item.merchant} ${item.amount.toFixed(2)}`,
              today: item.day,
              currency,
              expenseCategories: names,
              incomeCategories: [],
            }),
            AI_WAIT_MS
          );
          suggested = found.find((entry) => entry.type === "expense") ?? null;
        } catch {
          // No signal, or no answer: the catch-all, as the server does.
          ai.off = true;
        }
      }
      const filed = categoryFor(names, learned, suggested, item.merchant);
      const entry = entryOfInboxItem(item, filed, Date.now());
      const { outboxId, stored } = queuePending(uid, entry);
      await stored;
      removeFromInbox([item.id]);
      const tempId = tempIdOf(outboxId);
      update((current: any[]) => [...current, { ...entry, id: tempId }]);
      sendPending(uid, { outboxId, tx: entry }, { save: saveTransaction, remove: removeTransaction })
        .then((id) =>
          update((current: any[]) =>
            id
              ? current.map((tx) => (tx.id === tempId ? { ...tx, id } : tx))
              : current.filter((tx) => tx.id !== tempId)
          )
        )
        // Not lost: it stays in the outbox and is sent on the next open.
        .catch(() => {});
    };

    const run = async () => {
      if (busy.current) {
        again.current = true;
        return;
      }
      busy.current = true;
      try {
        do {
          again.current = false;
          const items = readInbox();
          if (items.length === 0) break;
          const known = new Set<string>([
            ...latest.current.getTransactions().map((tx: any) => String(tx?.id ?? "")),
            ...(await pendingOf(uid)).map((item) => String(item.tx?.key ?? "")),
          ]);
          const { add, learn, drop } = sortInbox(items, uid, known, Date.now());
          // New cards are listed in Apple Pay, to set as debit or credit.
          for (const item of learn) {
            if (item.cardId && item.card && !settings.current.cards.some((card) => card.id === item.cardId)) {
              noteCardSeen(uid, item.cardId, item.card, item.at).catch(() => {});
            }
          }
          removeFromInbox(drop);
          if (add.length === 0) break;
          await Promise.race([
            settingsArrived.current.promise,
            new Promise((done) => setTimeout(done, SETTINGS_WAIT_MS)),
          ]);
          const names = (await getUserBudgetCategories(uid).catch(() => [])).map((category) =>
            categoryLabel(category.name, latest.current.t)
          );
          const ai = { off: false };
          for (const item of add) {
            if (known.has(inboxEntryKey(item))) continue;
            await addOne(item, names, ai);
          }
          noteImported(uid, Date.now()).catch(() => {});
        } while (again.current);
      } catch (error) {
        console.error("Apple Pay purchases not added yet:", error);
      } finally {
        busy.current = false;
      }
    };

    run();
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") run();
    });
    // Kept while the app is open: the action's notification arrives here.
    const arrived = Notifications.addNotificationReceivedListener((event) => {
      if ((event.request.content.data as any)?.applePay === "saved") run();
    });
    return () => {
      appState.remove();
      arrived.remove();
    };
  }, [uid]);
};
