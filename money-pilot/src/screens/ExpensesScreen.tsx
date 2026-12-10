import React, { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { Text, TextInput } from "../components/ui/Text";
import { PressableScale } from "../components/ui/PressableScale";
import { MonthSwitcher } from "../components/MonthSwitcher";
import { TransactionRow } from "../components/TransactionRow";
import { useMonthData } from "../hooks/useMonthData";
import { useData } from "../contexts/DataContext";
import { entriesToExport } from "../services/exportData";
import { tapFeedback } from "../utils/feedback";
import { categoryLabel } from "../utils/categories";
import { isAutoPaid, isOccurrence } from "../services/recurring";
import { useCaloriesSetting } from "../hooks/useCaloriesSetting";
import { useDeleteTransaction } from "../hooks/useDeleteTransaction";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { Card, GlassFill, glassClear } from "../components/ui/Card";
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
  const { colors, glass } = useTheme();
  const { t, i18n } = useTranslation();
  const { formatCurrency } = useCurrency();
  const { selectedMonth } = useSelectedMonth();
  const month = useMonthData(selectedMonth);
  // Money that has gone out: everyday spending and bills that have been
  // paid, so "Spent" here is the same figure as on the Budget card. Bills
  // still to pay live on Budget.
  //
  // A correction ("I really have this much") is listed on its day, so the
  // history shows it, but it is not spending: it is left out of "Spent" and
  // of each day's total.
  const expenses = useMemo(
    () =>
      [
        ...month.expenses.filter(
          (tx) => !tx.isAdjustment && (!isOccurrence(tx) || isAutoPaid(tx))
        ),
        ...month.adjustments,
      ].sort(
        (a, b) =>
          (b.date || 0) - (a.date || 0) ||
          (b.createdAt || 0) - (a.createdAt || 0)
      ),
    [month.expenses, month.adjustments]
  );
  const totalExpenses = expenses
    .filter((tx) => !tx.isAdjustment)
    .reduce((total, tx) => total + (Number(tx.amount) || 0), 0);
  const { showCalories } = useCaloriesSetting();

  // Search looks through everything that has happened, in every month:
  // names, categories, notes and amounts.
  const [query, setQuery] = useState("");
  const { transactions, recurringTransactions } = useData();
  const needle = query.trim().toLowerCase();
  const found = useMemo(() => {
    if (!needle) return [];
    return entriesToExport(transactions || [], recurringTransactions || [])
      .filter((entry) =>
        [
          entry.description,
          entry.category,
          entry.category ? categoryLabel(entry.category, t) : "",
          entry.note,
          (Number(entry.amount) || 0).toFixed(2),
        ].some((text) => String(text || "").toLowerCase().includes(needle))
      )
      .reverse();
  }, [needle, transactions, recurringTransactions, t]);
  const foundSpent = found
    .filter((entry) => entry.type === "expense" && !entry.isAdjustment)
    .reduce((total, entry) => total + (Number(entry.amount) || 0), 0);
  const foundReceived = found
    .filter((entry) => entry.type === "income" && !entry.isAdjustment)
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
      calories: number;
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
        group = { key, title, items: [], total: 0, calories: 0 };
        groups.push(group);
      }
      group.items.push(transaction);
      if (!transaction.isAdjustment) {
        group.total += Number(transaction.amount) || 0;
      }
      group.calories += Number(transaction.calories) || 0;
    });

    return groups;
  }, [expenses, t, i18n.language]);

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
        <Card style={styles.search}>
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
        </Card>

        <View style={styles.summary}>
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
        </View>

        {needle ? (
          found.length > 0 && (
            <Card style={styles.card}>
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
                        navigation.navigate("CatchUp", {
                          basis: transaction.adjustmentBasis,
                        })
                      : navigation.navigate("AddTransaction", {
                          type: transaction.type,
                          editMode: true,
                          transaction,
                        })
                  }
                />
              ))}
            </Card>
          )
        ) : days.length === 0 ? (
          <PressableScale
            haptic
            onPress={addExpense}
            style={[styles.empty, glass ? glassClear : {}]}
          >
            <GlassFill radius={22} />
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
              {showCalories && day.calories > 0 && (
                <Text style={styles.dayCalories}>
                  {t("home.calories_day", { count: day.calories })}
                </Text>
              )}
              <Card style={styles.card}>
                {day.items.map((transaction, index) => (
                  <TransactionRow
                    key={transaction.id || index}
                    transaction={transaction}
                    subtitle={
                      [
                        transaction.isAdjustment
                          ? undefined
                          : transaction.recurringTransactionId
                          ? t("home.paid")
                          : transaction.description
                          ? transaction.category
                          : undefined,
                        showCalories && transaction.calories
                          ? t("home.calories_about", {
                              count: transaction.calories,
                            })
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
                          navigation.navigate("CatchUp", {
                            basis: transaction.adjustmentBasis,
                          })
                        : navigation.navigate("AddTransaction", {
                            type: "expense",
                            editMode: true,
                            transaction,
                          })
                    }
                  />
                ))}
              </Card>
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

      {/* The safe area here already accounts for the floating tab bar. */}
      <SafeAreaView
        edges={["bottom", "right"]}
        pointerEvents="box-none"
        style={styles.fabArea}
      >
        <PressableScale
          haptic
          scaleTo={0.92}
          onPress={addExpense}
          accessibilityRole="button"
          accessibilityLabel={t("home.add_expense")}
          style={styles.fab}
        >
          <Ionicons name="add" size={32} color={colors.buttonText} />
        </PressableScale>
      </SafeAreaView>
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 16, paddingTop: 6, paddingBottom: 120 },
    search: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      height: 40,
      paddingHorizontal: 12,
      borderRadius: 14,
      backgroundColor: colors.surface,
      marginBottom: 16,
    },
    searchInput: {
      flex: 1,
      fontSize: 16,
      color: colors.text,
      paddingVertical: 0,
    },
    summary: { paddingHorizontal: 4, marginBottom: 20 },
    caption: { fontSize: 13, fontWeight: "500", color: colors.textSecondary },
    hero: {
      fontSize: 44,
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
      marginBottom: 8,
      marginHorizontal: 6,
    },
    dayTotal: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textSecondary,
      fontVariant: ["tabular-nums"],
    },
    dayCalories: {
      fontSize: 13,
      color: colors.textSecondary,
      marginTop: -4,
      marginBottom: 8,
      marginLeft: 6,
    },
    more: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingVertical: 12,
    },
    moreText: { fontSize: 15, fontWeight: "700", color: colors.primary },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      paddingHorizontal: 18,
      paddingVertical: 4,
      marginBottom: 20,
    },
    empty: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      padding: 28,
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
    emptyTitle: { fontSize: 18, fontWeight: "700", color: colors.text },
    emptyText: {
      fontSize: 15,
      color: colors.textSecondary,
      marginTop: 6,
      textAlign: "center",
    },
    fabArea: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      justifyContent: "flex-end",
      alignItems: "flex-end",
    },
    fab: {
      width: 62,
      height: 62,
      borderRadius: 31,
      marginRight: 20,
      marginBottom: 16,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
      shadowColor: colors.shadow,
      shadowOpacity: 0.25,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 6 },
      elevation: 6,
    },
  });
