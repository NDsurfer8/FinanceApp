import { useCallback, useRef, useState } from "react";
import { Alert } from "react-native";
import * as Haptics from "expo-haptics";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useTranslation } from "react-i18next";
import { useData } from "../contexts/DataContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { buildExport } from "../services/exportData";
import { buildWorkbook } from "../services/xlsx";
import { categoryLabel } from "../utils/categories";

const pad = (value: number) => String(value).padStart(2, "0");

/**
 * Saves the budget as an Excel workbook and opens the share sheet, so it
 * can be kept in Files, sent by mail or opened in a spreadsheet app. The
 * file is made on the phone; nothing is sent anywhere by the app itself.
 */
export const useExportData = () => {
  const { t, i18n } = useTranslation();
  const { transactions, recurringTransactions } = useData();
  const { selectedCurrency, getCurrencySymbol, isCurrencySymbolAfter } =
    useCurrency();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const exportNow = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      const formatDay = (timestamp: number) =>
        new Date(timestamp).toLocaleDateString(i18n.language, {
          year: "numeric",
          month: "short",
          day: "numeric",
        });
      const book = buildExport(transactions || [], recurringTransactions || [], {
        currencySymbol: getCurrencySymbol(),
        symbolAfter: isCurrencySymbolAfter(),
        rightToLeft: i18n.dir() === "rtl",
        labels: {
          title: t("export.title"),
          period: (from, to) => t("export.period", { from, to }),
          amountsIn: t("export.amounts_in", { currency: selectedCurrency }),
          summarySheet: t("export.sheet_summary"),
          entriesSheet: t("export.sheet_entries"),
          byMonth: t("export.by_month"),
          byCategory: t("export.by_category"),
          month: t("export.month"),
          income: t("export.income"),
          expenses: t("export.expenses"),
          net: t("export.net"),
          total: t("export.total"),
          share: t("export.share"),
          date: t("export.date"),
          description: t("export.description"),
          category: t("export.category"),
          paidWith: t("export.paid_with"),
          repeats: t("export.repeats"),
          note: t("add_transaction.note"),
          debit: t("export.debit"),
          credit: t("export.credit"),
          monthly: t("export.monthly"),
          everyTwoWeeks: t("export.every_2_weeks"),
          weekly: t("export.weekly"),
          quarterly: t("export.quarterly"),
          yearly: t("export.yearly"),
          categoryName: (stored) => categoryLabel(stored, t),
          formatDay,
        },
      });

      if (!book) {
        Alert.alert(t("export.empty_title"), t("export.empty_message"));
        return;
      }

      const today = new Date();
      const file = new File(
        Paths.cache,
        `BetrBudget-${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(
          today.getDate()
        )}.xlsx`
      );
      file.create({ overwrite: true });
      file.write(buildWorkbook(book));

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await Sharing.shareAsync(file.uri, {
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        UTI: "org.openxmlformats.spreadsheetml.sheet",
        dialogTitle: t("export.title"),
      });
    } catch (error) {
      console.error("Export failed:", error);
      Alert.alert(t("export.failed_title"), t("export.failed_message"));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, [
    t,
    i18n,
    transactions,
    recurringTransactions,
    selectedCurrency,
    getCurrencySymbol,
    isCurrencySymbolAfter,
  ]);

  return { exportNow, busy };
};
