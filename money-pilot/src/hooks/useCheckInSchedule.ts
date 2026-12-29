import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useTranslation } from "react-i18next";
import { useAuth } from "./useAuth";
import { useSavingsGoal } from "./useSavingsGoal";
import { useData } from "../contexts/DataContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { planCheckIns } from "../services/checkIn";
import {
  applyCheckIns,
  onCheckInSettingsChange,
  readCheckInSettings,
} from "../services/checkInSchedule";
import { SAMPLE_BUDGET } from "../dev/sampleBudget";
import { carryOf } from "../services/savings";
import { useCarryOverSetting } from "./useCarryOver";

// Long enough for a run of changes (a save, then its refresh) to settle.
const SETTLE_MS = 1500;

/**
 * Keeps the morning check-ins in step with the budget: they are written
 * again whenever an entry changes, a setting changes, or the app comes
 * back to the front (a new day, or a new time zone).
 */
export const useCheckInSchedule = () => {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const { transactions, recurringTransactions, isLoading } = useData();
  const { formatCurrency, selectedCurrency } = useCurrency();
  // By month: mornings next month use next month's saving.
  const { plan: goal } = useSavingsGoal();
  const { carryStart } = useCarryOverSetting();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const again = () => setTick((value) => value + 1);
    const settings = onCheckInSettingsChange(again);
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") again();
    });
    return () => {
      settings();
      appState.remove();
    };
  }, []);

  // Another account, or none: the mornings written for the budget that
  // was on screen are taken off the phone at once.
  const lastUser = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const uid = user?.uid ?? null;
    if (lastUser.current !== undefined && lastUser.current !== uid) {
      applyCheckIns([]);
    }
    lastUser.current = uid;
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid || isLoading || SAMPLE_BUDGET) return;
    const timer = setTimeout(async () => {
      try {
        const settings = await readCheckInSettings();
        const list = transactions || [];
        const repeating = recurringTransactions || [];
        // An empty budget on screen may only mean it has not loaded (no
        // connection): the mornings already on the phone are left alone.
        if (
          (settings.daily || settings.payday) &&
          list.length === 0 &&
          repeating.length === 0
        ) {
          return;
        }
        await applyCheckIns(
          planCheckIns({
            transactions: transactions || [],
            recurringTransactions: recurringTransactions || [],
            goal,
            now: new Date(),
            // Money from earlier months, as the card counts it: the split
            // (savings.carryOf), so legacy savings are never cash here
            // either (README D20 point 4), not carryInto's total alone.
            carriedFor: (at) =>
              carryOf(
                list,
                repeating,
                goal,
                carryStart,
                at.getFullYear() * 12 + at.getMonth(),
                at
              ),
            ...settings,
            words: {
              money: (amount) => formatCurrency(amount),
              day: (timestamp) =>
                new Date(timestamp).toLocaleDateString(i18n.language, {
                  month: "short",
                  day: "numeric",
                }),
              title: t("checkin.title"),
              paydayTitle: t("checkin.payday_title"),
              headsUpTitle: t("checkin.heads_up_title"),
              today: (amount) => t("checkin.today", { amount }),
              todayCarried: (amount, carried) =>
                t("checkin.today_carried", { amount, carried }),
              estimate: (amount) => t("checkin.estimate", { amount }),
              untilPayday: (amount, date) =>
                t("checkin.until_payday", { amount, date }),
              nothingToday: t("checkin.nothing_today"),
              over: (amount) => t("checkin.over", { amount }),
              intoSavings: (amount) => t("checkin.into_savings", { amount }),
              payday: (name, amount) =>
                name
                  ? t("checkin.payday", { name, amount })
                  : t("checkin.payday_plain", { amount }),
              paydayConfirm: (name, amount) =>
                name
                  ? t("checkin.payday_confirm", { name, amount })
                  : t("checkin.payday_confirm_plain", { amount }),
              paydayToday: (amount) => t("checkin.payday_today", { amount }),
              privateToday: t("checkin.private_today"),
              privateHeadsUp: t("checkin.private_heads_up"),
              privatePayday: t("checkin.private_payday"),
            },
          })
        );
      } catch (error) {
        console.error("Error updating check-ins:", error);
      }
    }, SETTLE_MS);
    return () => clearTimeout(timer);
    // formatCurrency is new on every render; the language and the data are
    // what matter here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    user?.uid,
    isLoading,
    transactions,
    recurringTransactions,
    goal,
    carryStart,
    tick,
    i18n.language,
    selectedCurrency,
  ]);
};
