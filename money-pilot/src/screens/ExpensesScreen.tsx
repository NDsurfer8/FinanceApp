import React, { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text, TextInput } from "../components/ui/Text";
import { PressableScale } from "../components/ui/PressableScale";
import { MonthSwitcher } from "../components/MonthSwitcher";
import { useToday } from "../hooks/useToday";
import { AddButton } from "../components/AddButton";
import { bandPane } from "../components/ui/Card";
import { TransactionRow } from "../components/TransactionRow";
import { useMonthData } from "../hooks/useMonthData";
import { isCarriedDue, isFromSavings, isRefund, isSavingsMove } from "../services/monthSummary";
import { isCardEntry, isOlderCardBalance } from "../services/creditCard";
import { firstDayOfUse, monthEndOf, monthMoney } from "../services/monthResult";
import { leftToSpendHeadline } from "../services/spentLeft";
import { yearMonth } from "../services/yearFigures";
import { useCarry, useCarryOverSetting } from "../hooks/useCarryOver";
import { moneyDigits } from "../utils/money";
import { useData } from "../contexts/DataContext";
import { entriesToExport } from "../services/exportData";
import { tapFeedback } from "../utils/feedback";
import { categoryLabel } from "../utils/categories";
import { isAutoPaid, isOccurrence } from "../services/recurring";
import { useDeleteTransaction } from "../hooks/useDeleteTransaction";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useSelectedMonth } from "../contexts/SelectedMonthContext";

interface ExpensesScreenProps {
  navigation: any;
}

const isThisMonth = (date: number) => {
  const now = new Date();
  const value = new Date(date);
  return (
    value.getFullYear() === now.getFullYear() &&
    value.getMonth() === now.getMonth()
  );
};

const dayKey = (timestamp: number) => {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
};

export const ExpensesScreen: React.FC<ExpensesScreenProps> = ({
  navigation,
}) => {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const { formatCurrency } = useCurrency();
  const { selectedMonth } = useSelectedMonth();
  const month = useMonthData(selectedMonth);
  const { transactions, recurringTransactions, savingsPlan } = useData();
  const { carryStart } = useCarryOverSetting();
  // Money from earlier months, split as Today counts it (see useCarry).
  const carryNow = useCarry(new Date());
  // Changes at midnight: "Today" headings and bills paid by autopay today.
  const todayKey = useToday();
  const year = selectedMonth.getFullYear();
  const monthIndex = selectedMonth.getMonth();
  // Repeating rows dated before the budget's first day are history: the
  // opening balance already holds them (README §3 rulings).
  const firstUse = useMemo(
    () => firstDayOfUse(transactions || [], recurringTransactions || []),
    [transactions, recurringTransactions]
  );
  // Money that has gone out: everyday spending and bills that have been
  // paid, so "Spent" here is the same figure as on the Year screen and in
  // the export (see monthResult). Bills still to pay live on Plan.
  //
  // A correction ("I really have this much", from Update balance) is not
  // spending and is not listed here: it is seen and changed where it was
  // made. Money moved into the savings jar is not spending either (it is
  // listed in the jar), nor is an older card balance paid (D15).
  const expenses = useMemo(
    () =>
      [
        ...month.expenses.filter(
          (tx) =>
            !tx.isAdjustment &&
            !isSavingsMove(tx) &&
            !isOlderCardBalance(tx) &&
            !isCarriedDue(tx) &&
            (!isOccurrence(tx) || (isAutoPaid(tx) && !(firstUse !== null && Number(tx.date) < firstUse)))
        ),
        // Refunds: money back for something bought, listed with the
        // spending they reverse and taken off it.
        ...month.income.filter(isRefund),
      ].sort(
        (a, b) =>
          (b.date || 0) - (a.date || 0) ||
          (b.createdAt || 0) - (a.createdAt || 0)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [month.expenses, month.income, todayKey, firstUse]
  );
  // Income that has arrived and money spent, by today (or by the month's
  // end, for one gone by): the same sums as Year and the export, each row
  // rounded first (monthResult.monthMoney).
  const money = useMemo(() => {
    const now = new Date();
    const end = monthEndOf(year, monthIndex);
    return monthMoney(transactions || [], recurringTransactions || [], year, monthIndex, end < now ? end : now);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, recurringTransactions, year, monthIndex, todayKey]);
  const received = money.received;
  const totalExpenses = money.spent;
  // "Left": this month, the one "Left to spend" How Today shows (D5): the
  // smaller of what is in hand until payday and the month's plan, with the
  // same words. A month gone by: its result; one ahead: its plan (D12, as
  // on the Year screen).
  const current = isThisMonth(selectedMonth.getTime());
  const headline = useMemo(
    () =>
      current
        ? leftToSpendHeadline(transactions || [], recurringTransactions || [], savingsPlan ?? 0, new Date(), carryNow)
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [current, transactions, recurringTransactions, savingsPlan, carryNow, todayKey]
  );
  const otherMonth = useMemo(
    () =>
      current
        ? null
        : yearMonth(
            {
              transactions: transactions || [],
              recurringTransactions: recurringTransactions || [],
              plan: savingsPlan,
              carryStart,
              now: new Date(),
            },
            year,
            monthIndex
          ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [current, transactions, recurringTransactions, savingsPlan, carryStart, year, monthIndex, todayKey]
  );
  const left = headline ? headline.amount : otherMonth?.left ?? 0;
  const leftLabel = headline
    ? headline.until !== null
      ? t("how.have_until", {
          date: new Date(headline.until).toLocaleDateString(i18n.language, { month: "short", day: "numeric" }),
        })
      : t("how.have_month")
    : t("spent.left");

  // Search looks through everything that has happened, in every month:
  // names, categories, notes and amounts.
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const found = useMemo(() => {
    if (!needle) return [];
    return entriesToExport(transactions || [], recurringTransactions || [])
      // Corrections are not something spent or received, and nor is money
      // moved into or out of the savings jar (it is seen and changed in
      // the jar): not searched.
      .filter(
        (entry) => !entry.isAdjustment && !isSavingsMove(entry) && !isFromSavings(entry) && !isCardEntry(entry)
      )
      .filter((entry) =>
        [
          entry.description,
          entry.category,
          entry.category ? categoryLabel(entry.category, t) : "",
          entry.note,
          (Number(entry.amount) || 0).toFixed(moneyDigits()),
        ].some((text) => String(text || "").toLowerCase().includes(needle))
      )
      .reverse();
  }, [needle, transactions, recurringTransactions, t]);
  // Refunds take spending back; they are not money received.
  const foundSpent = found
    .filter(
      (entry) =>
        (entry.type === "expense" || isRefund(entry)) && !entry.isAdjustment
    )
    .reduce(
      (total, entry) =>
        total + (isRefund(entry) ? -1 : 1) * (Number(entry.amount) || 0),
      0
    );
  const foundReceived = found
    .filter(
      (entry) => entry.type === "income" && !entry.isAdjustment && !isRefund(entry)
    )
    .reduce((total, entry) => total + (Number(entry.amount) || 0), 0);
  const deleteTransaction = useDeleteTransaction();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  // One card per day, newest first.
  const days = useMemo(() => {
    const today = dayKey(Date.now());
    const yesterday = dayKey(Date.now() - 24 * 60 * 60 * 1000);
    const groups: {
      key: string;
      title: string;
      items: any[];
      total: number;
    }[] = [];

    expenses.forEach((transaction) => {
      const key = dayKey(transaction.date);
      let group = groups[groups.length - 1];
      if (!group || group.key !== key) {
        const title =
          key === today
            ? t("home.today")
            : key === yesterday
            ? t("home.yesterday")
            : new Date(transaction.date).toLocaleDateString(i18n.language, {
                weekday: "short",
                month: "short",
                day: "numeric",
              });
        group = { key, title, items: [], total: 0 };
        groups.push(group);
      }
      group.items.push(transaction);
      if (!transaction.isAdjustment) {
        group.total +=
          (isRefund(transaction) ? -1 : 1) * (Number(transaction.amount) || 0);
      }
    });

    return groups;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expenses, t, i18n.language, todayKey]);

  // Only the latest day at first (today, when something was spent today);
  // the rest of the month is one tap away. A new month starts folded again.
  const [showAll, setShowAll] = useState(false);
  const monthKey = `${selectedMonth.getFullYear()}-${selectedMonth.getMonth()}`;
  useEffect(() => setShowAll(false), [monthKey]);
  const shownDays = showAll ? days : days.slice(0, 1);

  const addExpense = () =>
    navigation.navigate("QuickAdd", {
      selectedMonth: selectedMonth.getTime(),
    });

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MonthSwitcher />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {/* The panel: what was spent (or found), outlined over a faint tint. */}
        <View style={[styles.band, bandPane(colors)]}>
          <Text style={styles.caption}>
            {needle
              ? found.length === 0
                ? t("home.search_none")
                : t("home.search_found", { number: found.length })
              : t("budget.spent")}
          </Text>
          <Text style={styles.hero} numberOfLines={1} adjustsFontSizeToFit>
            {formatCurrency(
              !needle
                ? totalExpenses
                : foundSpent > 0 || foundReceived === 0
                ? foundSpent
                : foundReceived
            )}
          </Text>
          {/* Money in and what is left of it, beside what went out. */}
          {!needle && (
            <View style={styles.flows}>
              <View style={styles.flow}>
                <Text style={styles.flowLabel}>{t("spent.received")}</Text>
                <Text style={styles.flowValue} numberOfLines={1} adjustsFontSizeToFit>
                  {formatCurrency(received)}
                </Text>
              </View>
              <View style={[styles.flow, styles.flowDivider]}>
                {/* The same words as How Today, for the same figure (D5). */}
                <Text style={styles.flowLabel} numberOfLines={1}>
                  {leftLabel}
                </Text>
                <Text style={styles.flowValue} numberOfLines={1} adjustsFontSizeToFit>
                  {left < 0 ? `−${formatCurrency(-left)}` : formatCurrency(left)}
                </Text>
              </View>
            </View>
          )}
        </View>

        <View style={styles.search}>
          <Ionicons name="search" size={17} color={colors.textTertiary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t("home.search_placeholder")}
            placeholderTextColor={colors.textTertiary}
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
            style={styles.searchInput}
          />
          {!!query && (
            <Pressable
              onPress={() => setQuery("")}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={t("common.cancel")}
            >
              <Ionicons
                name="close-circle"
                size={18}
                color={colors.textTertiary}
              />
            </Pressable>
          )}
        </View>

        {needle ? (
          found.length > 0 && (
            <View style={styles.list}>
              {found.map((transaction, index) => (
                <TransactionRow
                  key={transaction.id || index}
                  transaction={transaction}
                  subtitle={[
                    new Date(transaction.date).toLocaleDateString(
                      i18n.language,
                      { year: "numeric", month: "short", day: "numeric" }
                    ),
                    transaction.note,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  isLast={index === found.length - 1}
                  onPress={() =>
                    transaction.isAdjustment
                      ? isThisMonth(transaction.date) &&
                        navigation.navigate("CatchUp")
                      : navigation.navigate("AddTransaction", {
                          type: transaction.type,
                          editMode: true,
                          transaction,
                        })
                  }
                />
              ))}
            </View>
          )
        ) : days.length === 0 ? (
          <PressableScale
            haptic
            onPress={addExpense}
            style={styles.empty}
          >
            <View style={styles.emptyIcon}>
              <Ionicons name="receipt-outline" size={26} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>{t("home.no_expenses_title")}</Text>
            <Text style={styles.emptyText}>{t("home.no_expenses_hint")}</Text>
          </PressableScale>
        ) : (
          shownDays.map((day) => (
            <View key={day.key}>
              <View style={styles.dayHeader}>
                <Text style={styles.dayTitle} numberOfLines={1}>
                  {day.title}
                </Text>
                <Text style={styles.dayTotal}>{formatCurrency(day.total)}</Text>
              </View>
              <View style={styles.list}>
                {day.items.map((transaction, index) => (
                  <TransactionRow
                    key={transaction.id || index}
                    transaction={transaction}
                    subtitle={
                      [
                        transaction.isAdjustment
                          ? undefined
                          : transaction.description
                          ? transaction.category
                          : undefined,
                        transaction.note || undefined,
                      ]
                        .filter(Boolean)
                        .join(" · ") || undefined
                    }
                    isLast={index === day.items.length - 1}
                    onDelete={() => deleteTransaction(transaction)}
                    onPress={() =>
                      // A correction is changed where it was made, so it
                      // stays a correction and is worked out afresh.
                      transaction.isAdjustment
                        ? isThisMonth(transaction.date) &&
                          navigation.navigate("CatchUp")
                        : navigation.navigate("AddTransaction", {
                            type: "expense",
                            editMode: true,
                            transaction,
                          })
                    }
                  />
                ))}
              </View>
            </View>
          ))
        )}
        {!needle && days.length > 1 && (
          <Pressable
            onPress={() => {
              tapFeedback();
              setShowAll((all) => !all);
            }}
            hitSlop={8}
            accessibilityRole="button"
            style={({ pressed }) => [styles.more, pressed && { opacity: 0.5 }]}
          >
            <Text style={styles.moreText}>
              {t(showAll ? "home.show_less" : "home.show_month")}
            </Text>
            <Ionicons
              name={showAll ? "chevron-up" : "chevron-down"}
              size={16}
              color={colors.primary}
            />
          </Pressable>
        )}
      </ScrollView>

      <AddButton onPress={addExpense} accessibilityLabel={t("home.add_expense")} />
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { paddingBottom: 120 },
    // The panel at the top (see bandPane for its outline and tint).
    band: {
      overflow: "hidden",
      paddingHorizontal: 20,
      paddingTop: 16,
      paddingBottom: 22,
      marginTop: 8,
      marginBottom: 18,
    },
    search: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      height: 44,
      paddingHorizontal: 14,
      borderRadius: 22,
      borderCurve: "continuous",
      backgroundColor: colors.surface,
      marginHorizontal: 20,
      marginBottom: 18,
    },
    // A day's rows, straight on the page.
    list: { paddingHorizontal: 20, marginBottom: 22 },
    searchInput: {
      flex: 1,
      fontSize: 16,
      color: colors.text,
      paddingVertical: 0,
    },
    flows: { flexDirection: "row", marginTop: 14 },
    flow: { flex: 1 },
    flowDivider: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.border, paddingLeft: 14 },
    flowLabel: { fontSize: 13, fontWeight: "600", color: colors.text, opacity: 0.85 },
    flowValue: {
      fontSize: 20,
      fontWeight: "800",
      color: colors.text,
      marginTop: 2,
      fontVariant: ["tabular-nums"],
    },
    caption: { fontSize: 15, fontWeight: "700", color: colors.text, opacity: 0.85 },
    hero: {
      fontSize: 56,
      fontWeight: "800",
      color: colors.text,
      marginTop: 2,
      fontVariant: ["tabular-nums"],
    },
    dayTitle: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textSecondary,
      textTransform: "uppercase",
      letterSpacing: 0.4,
      flex: 1,
    },
    dayHeader: {
      flexDirection: "row",
      alignItems: "baseline",
      gap: 12,
      marginBottom: 2,
      marginHorizontal: 20,
    },
    dayTotal: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textSecondary,
      fontVariant: ["tabular-nums"],
    },
    more: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingVertical: 12,
    },
    moreText: { fontSize: 15, fontWeight: "700", color: colors.primary },
    empty: {
      paddingVertical: 36,
      paddingHorizontal: 28,
      alignItems: "center",
    },
    emptyIcon: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
      marginBottom: 14,
    },
    emptyTitle: { fontSize: 17, fontWeight: "700", color: colors.text },
    emptyText: {
      fontSize: 15,
      color: colors.textSecondary,
      marginTop: 6,
      textAlign: "center",
    },
  });
