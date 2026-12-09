import { useEffect } from "react";
import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import { useTranslation } from "react-i18next";
import { useCurrency } from "../contexts/CurrencyContext";
import { useTheme } from "../contexts/ThemeContext";
import { spendableToday } from "../services/monthSummary";

/**
 * Keeps the home-screen widget in step with the Budget tab.
 *
 * The widget cannot work anything out for itself, so it is handed one
 * entry per day from today to the end of the month: today's is the number
 * on screen, the following days are what the same plan gives if nothing
 * more is spent. Opening the app corrects them. After the month ends the
 * widget asks to be opened, since a new month needs fresh figures.
 *
 * Does nothing on Android, or in a build made before the widget was added.
 */
export const useTodayWidget = (
  /** The current month's figures, or null while another month is shown. */
  month: { income: any[]; expenses: any[]; left: number; hasIncome: boolean } | null,
  todayKey: string
) => {
  const { t } = useTranslation();
  const { formatCurrency } = useCurrency();
  const { colors, glass } = useTheme();

  useEffect(() => {
    if (!month || Platform.OS !== "ios") return;
    if (!requireOptionalNativeModule("ExpoWidgets")) return;
    try {
      const widget = require("../../widgets/TodayWidget").default;
      const base = { background: colors.hero, glass };
      const now = new Date();
      const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      const openApp = {
        ...base,
        amount: "",
        caption: t("widget.app_name"),
        note: t("widget.open_app"),
      };

      if (!month.hasIncome) {
        widget.updateSnapshot({ ...openApp, note: t("widget.add_income") });
        return;
      }

      const lastDay = new Date(
        now.getFullYear(),
        now.getMonth() + 1,
        0
      ).getDate();
      const entries = [];
      for (let day = now.getDate(); day <= lastDay; day++) {
        const isToday = day === now.getDate();
        const at = isToday
          ? now
          : new Date(now.getFullYear(), now.getMonth(), day);
        const amount =
          spendableToday(month.income, month.expenses, month.left, at)?.left ??
          0;
        entries.push({
          date: at,
          props: {
            ...base,
            amount: formatCurrency(Math.max(amount, 0)),
            caption: t("widget.caption"),
            note: "",
          },
        });
      }
      entries.push({ date: nextMonth, props: openApp });
      widget.updateTimeline(entries);
    } catch (error) {
      // The widget is a nicety: never let it disturb the app.
      console.warn("Widget update skipped:", error);
    }
    // todayKey: recompute when the day changes while the app stays open.
  }, [month, todayKey, t, formatCurrency, colors.hero, glass]);
};
