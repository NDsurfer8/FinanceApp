import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Platform } from "react-native";
import * as Haptics from "expo-haptics";
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useTranslation } from "react-i18next";
import { useData } from "../contexts/DataContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { buildExport, exportYears } from "../services/exportData";
import { buildWorkbook } from "../services/xlsx";
import { categoryLabel } from "../utils/categories";
import { useCarryOverSetting } from "./useCarryOver";

const pad = (value: number) => String(value).padStart(2, "0");

// The file handed to the share sheet lives in a folder of its own inside
// the app's private cache, so it can be removed again without touching
// anything else. Nothing here may stop an export, so failures are ignored.
const exportFolder = () => new Directory(Paths.cache, "exports");
const clearExports = () => {
  try {
    const folder = exportFolder();
    if (folder.exists) folder.delete();
    // Files left in the cache itself by earlier versions of the app.
    Paths.cache.list().forEach((item) => {
      if (item instanceof File && /^BudgetGeek-.*\.xlsx$/.test(item.name)) {
        item.delete();
      }
    });
  } catch {
    // Still in the cache, which the system empties on its own.
  }
};
// How long the year sheet takes to slide away; the share sheet cannot
// open over it while it is still closing.
const SHEET_CLOSE_MS = 450;

/**
 * Saves the budget as an Excel workbook and opens the share sheet, so it
 * can be kept in Files, sent by mail or opened in a spreadsheet app. The
 * file is made on the phone; nothing is sent anywhere by the app itself.
 */
export const useExportData = () => {
  const { t, i18n } = useTranslation();
  const { transactions, recurringTransactions, savingsPlan } = useData();
  // This month's Left is its plan, as Today counts it (D12).
  const { carryStart } = useCarryOverSetting();
  const { selectedCurrency, getCurrencySymbol, isCurrencySymbolAfter } =
    useCurrency();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [years, setYears] = useState<number[] | null>(null);
  const waiting = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // A file from an earlier export is of no use once its share sheet has
  // gone, so none is left lying around with someone's finances in it.
  useEffect(() => {
    clearExports();
    return () => clearTimeout(waiting.current);
  }, []);

  const exportYear = useCallback(async (year?: number) => {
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
        year,
        goal: savingsPlan,
        carryStart,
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
          transfers: t("export.transfers"),
          left: t("spent.left"),
          planned: t("spent.planned"),
          cardPayment: t("home.card_pay_title"),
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
          twiceAMonth: t("export.twice_a_month"),
          weekly: t("export.weekly"),
          quarterly: t("export.quarterly"),
          yearly: t("export.yearly"),
          categoryName: (stored) => categoryLabel(stored, t),
          formatDay,
          bySource: t("export.by_source"),
          source: t("export.source"),
          categoriesSheet: t("export.sheet_categories"),
          corrections: t("export.corrections"),
          monthName: (timestamp) =>
            new Date(timestamp).toLocaleDateString(i18n.language, {
              month: "short",
            }),
        },
      });

      if (!book) {
        Alert.alert(t("export.empty_title"), t("export.empty_message"));
        return;
      }

      clearExports();
      const folder = exportFolder();
      folder.create({ intermediates: true, idempotent: true });
      const today = new Date();
      const file = new File(
        folder,
        // A year's file is named for the year; everything, for the day.
        year !== undefined
          ? `BudgetGeek-${year}.xlsx`
          : `BudgetGeek-${today.getFullYear()}-${pad(
              today.getMonth() + 1
            )}-${pad(today.getDate())}.xlsx`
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
      // On iPhone the share sheet has closed by now, so the copy is done
      // with. Android answers before the receiving app has read the file;
      // there it is removed the next time Settings opens or an export runs.
      if (Platform.OS === "ios") clearExports();
      running.current = false;
      setBusy(false);
    }
  }, [
    t,
    i18n,
    transactions,
    recurringTransactions,
    savingsPlan,
    carryStart,
    selectedCurrency,
    getCurrencySymbol,
    isCurrencySymbolAfter,
  ]);

  /**
   * Asks which year, when there is more than one to choose from: a single
   * year is what a yearly look at the household's money wants.
   */
  const exportNow = useCallback(() => {
    const available = exportYears(
      transactions || [],
      recurringTransactions || []
    );
    if (available.length <= 1) {
      exportYear(available[0]);
      return;
    }
    setYears(available);
  }, [exportYear, transactions, recurringTransactions]);

  const closeYears = useCallback(() => setYears(null), []);
  const pickYear = useCallback(
    (year?: number) => {
      setYears(null);
      clearTimeout(waiting.current);
      waiting.current = setTimeout(() => exportYear(year), SHEET_CLOSE_MS);
    },
    [exportYear]
  );

  return { exportNow, busy, years, pickYear, closeYears };
};
