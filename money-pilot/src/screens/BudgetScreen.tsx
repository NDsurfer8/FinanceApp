import React, { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { PressableScale } from "../components/ui/PressableScale";
import { ProgressBar } from "../components/ui/ProgressBar";
import { MonthSwitcher } from "../components/MonthSwitcher";
import { TransactionRow } from "../components/TransactionRow";
import { useAuth } from "../hooks/useAuth";
import { useMonthData } from "../hooks/useMonthData";
import { useDeleteTransaction } from "../hooks/useDeleteTransaction";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useSelectedMonth } from "../contexts/SelectedMonthContext";
import { BudgetCategory, getUserBudgetCategories } from "../services/userData";
import { categoryLabel } from "../utils/categories";

interface BudgetScreenProps {
  navigation: any;
}

interface CategoryRow {
  id?: string;
  label: string;
  color: string;
  limit: number;
  spent: number;
}

export const BudgetScreen: React.FC<BudgetScreenProps> = ({ navigation }) => {
  const { user } = useAuth();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { formatCurrency } = useCurrency();
  const { selectedMonth } = useSelectedMonth();
  const { income, expenses, totalIncome, totalExpenses } =
    useMonthData(selectedMonth);
  const [categories, setCategories] = useState<BudgetCategory[]>([]);
  const [showAll, setShowAll] = useState(false);
  const deleteTransaction = useDeleteTransaction();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  // Limits are edited on another screen, so re-read them whenever this tab
  // comes back into view.
  useFocusEffect(
    useCallback(() => {
      if (!user?.uid) return;
      let cancelled = false;
      getUserBudgetCategories(user.uid)
        .then((result) => {
          if (!cancelled) setCategories(result);
        })
        .catch((error) =>
          console.error("Error loading budget categories:", error)
        );
      return () => {
        cancelled = true;
      };
    }, [user?.uid])
  );

  const categoryRows = useMemo<CategoryRow[]>(() => {
    const spentByName = new Map<string, number>();
    expenses.forEach((tx) => {
      const name = tx.category || t("categories.other_expenses");
      spentByName.set(name, (spentByName.get(name) || 0) + (tx.amount || 0));
    });

    const rows: CategoryRow[] = categories.map((category) => {
      const label = categoryLabel(category.name, t);
      let spent = spentByName.get(label) || 0;
      spentByName.delete(label);
      if (label !== category.name) {
        spent += spentByName.get(category.name) || 0;
        spentByName.delete(category.name);
      }
      return {
        id: category.id,
        label,
        color: category.color,
        limit: category.monthlyLimit || 0,
        spent,
      };
    });

    // Spending in a category that is not on the list yet.
    spentByName.forEach((spent, label) => {
      rows.push({ label, color: colors.textTertiary, limit: 0, spent });
    });

    return rows.sort(
        (a, b) =>
          Number(b.limit > 0) - Number(a.limit > 0) || b.spent - a.spent
      );
  }, [categories, expenses, t, colors.textTertiary]);

  // Unused categories stay out of the way until asked for.
  const activeRows = categoryRows.filter(
    (row) => row.limit > 0 || row.spent > 0
  );
  const hiddenCount = categoryRows.length - activeRows.length;
  const visibleRows = showAll ? categoryRows : activeRows;

  const left = totalIncome - totalExpenses;
  const isOver = left < 0;
  const spentRatio =
    totalIncome > 0 ? Math.min(totalExpenses / totalIncome, 1) : 0;

  const addTransaction = (type: "income" | "expense") =>
    navigation.navigate("AddTransaction", {
      type,
      selectedMonth: selectedMonth.getTime(),
    });

  const editTransaction = (transaction: any) =>
    navigation.navigate("AddTransaction", {
      type: transaction.type,
      editMode: true,
      transaction,
    });

  const barColor = (ratio: number) =>
    ratio > 1 ? colors.error : ratio >= 0.8 ? colors.warning : colors.primary;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <MonthSwitcher />

      {/* What's left this month */}
      <View style={styles.card}>
        <Text style={styles.caption}>
          {isOver ? t("home.over_by") : t("home.left_to_spend")}
        </Text>
        <Text
          style={[styles.hero, isOver && { color: colors.error }]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {formatCurrency(Math.abs(left))}
        </Text>

        <ProgressBar
          ratio={isOver ? 1 : spentRatio}
          color={isOver ? colors.error : barColor(spentRatio)}
          trackColor={colors.surfaceSecondary}
        />

        <View style={styles.totals}>
          <View style={{ flex: 1 }}>
            <Text style={styles.caption}>{t("budget.income")}</Text>
            <Text style={[styles.total, { color: colors.success }]}>
              {formatCurrency(totalIncome)}
            </Text>
          </View>
          <View style={{ flex: 1, alignItems: "flex-end" }}>
            <Text style={styles.caption}>{t("budget.spent")}</Text>
            <Text style={styles.total}>{formatCurrency(totalExpenses)}</Text>
          </View>
        </View>
      </View>

      {/* Income */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{t("budget.income")}</Text>
        <Pressable
          onPress={() => addTransaction("income")}
          hitSlop={10}
          style={({ pressed }) => [styles.link, pressed && { opacity: 0.5 }]}
        >
          <Ionicons name="add" size={18} color={colors.primary} />
          <Text style={styles.linkText}>{t("common.add")}</Text>
        </Pressable>
      </View>
      <View style={styles.card}>
        {income.length === 0 ? (
          <PressableScale
            haptic
            onPress={() => addTransaction("income")}
            style={styles.empty}
          >
            <Text style={styles.emptyText}>{t("home.no_income")}</Text>
            <View style={styles.button}>
              <Text style={styles.buttonText}>{t("home.add_income")}</Text>
            </View>
          </PressableScale>
        ) : (
          income.map((transaction, index) => (
            <TransactionRow
              key={transaction.id || index}
              transaction={transaction}
              subtitle={
                transaction.description ? transaction.category : undefined
              }
              isLast={index === income.length - 1}
              onDelete={
                transaction.isVirtual
                  ? undefined
                  : () => deleteTransaction(transaction)
              }
              onPress={
                transaction.isVirtual
                  ? undefined
                  : () => editTransaction(transaction)
              }
            />
          ))
        )}
      </View>

      {/* Spending by category, with optional limits */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{t("budget.categories")}</Text>
        <Pressable
          onPress={() => navigation.navigate("CategoryLimit")}
          hitSlop={10}
          style={({ pressed }) => [styles.link, pressed && { opacity: 0.5 }]}
        >
          <Ionicons name="add" size={18} color={colors.primary} />
          <Text style={styles.linkText}>{t("home.set_limit")}</Text>
        </Pressable>
      </View>
      <View style={styles.card}>
        {visibleRows.length === 0 ? (
          <Text style={[styles.emptyText, { paddingVertical: 12 }]}>
            {t("home.categories_hint")}
          </Text>
        ) : (
          visibleRows.map((row, index) => {
            const ratio = row.limit > 0 ? row.spent / row.limit : 0;
            const remaining = row.limit - row.spent;
            return (
              <Pressable
                key={row.id || row.label}
                onPress={() =>
                  navigation.navigate(
                    "CategoryLimit",
                    row.id ? { categoryId: row.id } : { name: row.label }
                  )
                }
                style={({ pressed }) => [
                  styles.category,
                  index < visibleRows.length - 1 && styles.divider,
                  pressed && { opacity: 0.6 },
                ]}
              >
                <View style={styles.categoryTop}>
                  <View style={[styles.dot, { backgroundColor: row.color }]} />
                  <Text style={styles.categoryName} numberOfLines={1}>
                    {row.label}
                  </Text>
                  <Text style={styles.categorySpent}>
                    {formatCurrency(row.spent)}
                    {row.limit > 0 && (
                      <Text style={styles.categoryLimit}>
                        {" "}
                        {t("home.limit_of", {
                          limit: formatCurrency(row.limit),
                        })}
                      </Text>
                    )}
                  </Text>
                </View>
                {row.limit > 0 && (
                  <>
                    <ProgressBar
                      ratio={ratio}
                      color={barColor(ratio)}
                      trackColor={colors.surfaceSecondary}
                      style={{ marginTop: 10 }}
                    />
                    <Text
                      style={[
                        styles.categoryNote,
                        remaining < 0 && { color: colors.error },
                      ]}
                    >
                      {remaining < 0
                        ? t("home.over_amount", {
                            amount: formatCurrency(-remaining),
                          })
                        : t("home.left_amount", {
                            amount: formatCurrency(remaining),
                          })}
                    </Text>
                  </>
                )}
              </Pressable>
            );
          })
        )}
        {hiddenCount > 0 && (
          <Pressable
            onPress={() => setShowAll((value) => !value)}
            hitSlop={8}
            style={({ pressed }) => [
              styles.showAll,
              visibleRows.length > 0 && styles.showAllBorder,
              pressed && { opacity: 0.5 },
            ]}
          >
            <Text style={styles.linkText}>
              {showAll ? t("home.show_fewer") : t("home.show_all")}
            </Text>
          </Pressable>
        )}
      </View>
    </ScrollView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 16, paddingBottom: 40 },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      paddingHorizontal: 18,
      paddingVertical: 8,
      marginBottom: 24,
    },
    caption: { fontSize: 13, fontWeight: "500", color: colors.textSecondary },
    hero: {
      fontSize: 44,
      fontWeight: "800",
      color: colors.text,
      marginTop: 2,
      marginBottom: 14,
      fontVariant: ["tabular-nums"],
    },
    totals: { flexDirection: "row", marginTop: 16, marginBottom: 10 },
    total: {
      fontSize: 18,
      fontWeight: "700",
      color: colors.text,
      marginTop: 2,
      fontVariant: ["tabular-nums"],
    },
    sectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 10,
      paddingHorizontal: 4,
    },
    sectionTitle: { fontSize: 20, fontWeight: "700", color: colors.text },
    link: { flexDirection: "row", alignItems: "center" },
    linkText: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.primary,
      marginLeft: 2,
    },
    empty: { paddingVertical: 14, alignItems: "center" },
    emptyText: {
      fontSize: 15,
      lineHeight: 21,
      color: colors.textSecondary,
      textAlign: "center",
    },
    button: {
      marginTop: 14,
      backgroundColor: colors.primary,
      borderRadius: 16,
      paddingVertical: 13,
      paddingHorizontal: 28,
    },
    buttonText: { fontSize: 16, fontWeight: "700", color: colors.buttonText },
    category: { paddingVertical: 14 },
    divider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    categoryTop: { flexDirection: "row", alignItems: "center" },
    showAll: { alignItems: "center", paddingVertical: 14 },
    showAllBorder: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    dot: { width: 10, height: 10, borderRadius: 5, marginRight: 10 },
    categoryName: {
      flex: 1,
      fontSize: 16,
      fontWeight: "600",
      color: colors.text,
      marginRight: 10,
    },
    categorySpent: {
      fontSize: 15,
      fontWeight: "700",
      color: colors.text,
      fontVariant: ["tabular-nums"],
    },
    categoryLimit: {
      fontSize: 13,
      fontWeight: "500",
      color: colors.textSecondary,
    },
    categoryNote: {
      fontSize: 13,
      color: colors.textSecondary,
      marginTop: 6,
    },
  });
