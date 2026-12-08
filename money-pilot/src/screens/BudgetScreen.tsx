import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { PressableScale } from "../components/ui/PressableScale";
import { ProgressBar } from "../components/ui/ProgressBar";
import { AnimatedAmount } from "../components/ui/AnimatedAmount";
import { MonthSwitcher } from "../components/MonthSwitcher";
import { TransactionRow } from "../components/TransactionRow";
import { useBillPayment } from "../hooks/useBillPayment";
import { tapFeedback } from "../utils/feedback";
import { useMonthData } from "../hooks/useMonthData";
import { useDeleteTransaction } from "../hooks/useDeleteTransaction";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useSelectedMonth } from "../contexts/SelectedMonthContext";

interface BudgetScreenProps {
  navigation: any;
}

export const BudgetScreen: React.FC<BudgetScreenProps> = ({ navigation }) => {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const { formatCurrency } = useCurrency();
  const { selectedMonth } = useSelectedMonth();
  const { income, expenses, totalIncome, totalExpenses } =
    useMonthData(selectedMonth);
  const deleteTransaction = useDeleteTransaction();
  const { isPaid, togglePaid } = useBillPayment();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  // Repeating expenses are the month's bills: set aside before anything else.
  // Unpaid ones come first; within each group the largest is on top.
  const bills = expenses
    .filter((tx) => tx.recurringTransactionId)
    .sort(
      (a, b) =>
        Number(isPaid(a)) - Number(isPaid(b)) ||
        (Number(b.amount) || 0) - (Number(a.amount) || 0) ||
        (a.date || 0) - (b.date || 0)
    );
  const [billFilter, setBillFilter] = useState<"all" | "unpaid" | "paid">(
    "all"
  );
  const paidCount = bills.filter(isPaid).length;
  const allPaid = bills.length > 0 && paidCount === bills.length;
  // Once paid, a bill counts as spent; until then it is money set aside.
  const unpaidTotal = bills
    .filter((tx) => !isPaid(tx))
    .reduce((total, tx) => total + (Number(tx.amount) || 0), 0);
  const shownBills =
    billFilter === "all"
      ? bills
      : bills.filter((tx) => isPaid(tx) === (billFilter === "paid"));
  const billsTotal = bills.reduce(
    (total, tx) => total + (Number(tx.amount) || 0),
    0
  );

  const left = totalIncome - totalExpenses;
  const isOver = left < 0;
  const spentRatio =
    totalIncome > 0 ? Math.min(totalExpenses / totalIncome, 1) : 0;

  // The one number for the current month: what can still be spent today.
  // Repeating bills are already set aside in `left`; what remains is spread
  // evenly over the days that are left, today included.
  const today = useMemo(() => {
    const now = new Date();
    const isCurrentMonth =
      selectedMonth.getFullYear() === now.getFullYear() &&
      selectedMonth.getMonth() === now.getMonth();
    if (!isCurrentMonth || totalIncome <= 0) return null;

    const spentToday = expenses
      .filter(
        (tx) =>
          !tx.recurringTransactionId &&
          new Date(tx.date).getDate() === now.getDate()
      )
      .reduce((total, tx) => total + (Number(tx.amount) || 0), 0);
    const pool = left + spentToday;
    if (pool <= 0) return null;

    const daysInMonth = new Date(
      now.getFullYear(),
      now.getMonth() + 1,
      0
    ).getDate();
    const perDay = pool / (daysInMonth - now.getDate() + 1);
    return { perDay, spentToday, left: perDay - spentToday };
  }, [selectedMonth, totalIncome, expenses, left]);

  const addTransaction = (type: "income" | "expense") =>
    navigation.navigate("AddTransaction", {
      type,
      // Income is usually a monthly paycheck; one switch turns that off.
      repeats: type === "income",
      selectedMonth: selectedMonth.getTime(),
    });

  const editTransaction = (transaction: any) =>
    navigation.navigate("AddTransaction", {
      type: transaction.type,
      editMode: true,
      transaction,
    });

  const addBill = () =>
    navigation.navigate("AddTransaction", {
      type: "expense",
      repeats: true,
      selectedMonth: selectedMonth.getTime(),
    });

  const barColor = (ratio: number) =>
    ratio > 1 ? colors.error : ratio >= 0.8 ? colors.warning : colors.primary;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
    <MonthSwitcher />
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* The headline */}
      {totalIncome <= 0 ? (
        // Nothing to work from yet: one clear first step.
        <PressableScale
          haptic
          onPress={() => addTransaction("income")}
          style={[styles.card, styles.start]}
        >
          <View style={styles.startIcon}>
            <Ionicons name="wallet" size={26} color={colors.primary} />
          </View>
          <Text style={styles.startText}>{t("home.no_income")}</Text>
          <View style={styles.button}>
            <Text style={styles.buttonText}>{t("home.add_income")}</Text>
          </View>
        </PressableScale>
      ) : today ? (
        <View style={[styles.card, styles.todayCard]}>
          <Text style={[styles.caption, styles.onColor, { opacity: 0.85 }]}>
            {today.left < 0 ? t("home.today_over") : t("home.today_left")}
          </Text>
          <AnimatedAmount
            value={Math.abs(today.left)}
            format={formatCurrency}
            style={[styles.hero, styles.todayHero, styles.onColor]}
            numberOfLines={1}
            adjustsFontSizeToFit
          />
          <ProgressBar
            ratio={today.perDay > 0 ? today.spentToday / today.perDay : 0}
            color="#ffffff"
            trackColor="rgba(255,255,255,0.28)"
          />
          <Text style={[styles.heroNote, styles.onColor]}>
            {t("home.month_note", {
              left: formatCurrency(left),
              perDay: formatCurrency(today.perDay),
            })}
          </Text>

          {/* How the number is made. The three always add up to what is
              left this month: money in, minus bills still to pay, minus
              money already spent (everyday spending and paid bills).
              Paying a bill moves its amount from the second to the third. */}
          <View style={styles.breakdown}>
            {(
              [
                [t("home.money_in"), totalIncome],
                // Every bill ticked: say so instead of showing a zero.
                allPaid
                  ? [t("home.bills"), `✓ ${t("home.all_paid_short")}`]
                  : [t("home.bills_to_pay"), unpaidTotal],
                [t("budget.spent"), totalExpenses - unpaidTotal],
              ] as [string, number | string][]
            ).map(([label, amount]) => (
              <View key={label} style={{ flex: 1 }}>
                <Text
                  numberOfLines={1}
                  style={[styles.breakdownLabel, styles.onColor]}
                >
                  {label}
                </Text>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[styles.breakdownValue, styles.onColor]}
                >
                  {typeof amount === "number" ? formatCurrency(amount) : amount}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={[styles.caption, { marginTop: 10 }]}>
            {isOver ? t("home.over_by") : t("home.left_to_spend")}
          </Text>
          <AnimatedAmount
            value={Math.abs(left)}
            format={formatCurrency}
            style={[styles.hero, isOver && { color: colors.error }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          />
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
      )}

      {/* Money in */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>
          {t("home.money_in")}
          {totalIncome > 0 && (
            <Text style={styles.sectionTotal}>
              {"  "}
              {formatCurrency(totalIncome)}
            </Text>
          )}
        </Text>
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
          <Pressable
            onPress={() => addTransaction("income")}
            style={styles.empty}
          >
            <Text style={[styles.emptyText, { color: colors.primary }]}>
              {t("home.add_income")}
            </Text>
          </Pressable>
        ) : (
          income.map((transaction, index) => (
            <TransactionRow
              key={transaction.id || index}
              transaction={transaction}
              subtitle={
                transaction.description ? transaction.category : undefined
              }
              isLast={index === income.length - 1}
              onDelete={() => deleteTransaction(transaction)}
              onPress={() => editTransaction(transaction)}
            />
          ))
        )}
      </View>

      {/* Bills: repeating expenses */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>
          {t("home.bills")}
          {bills.length > 0 && (
            <Text
              style={[
                styles.sectionTotal,
                allPaid && billFilter !== "paid" && { color: colors.success },
              ]}
            >
              {"  "}
              {/* The figure always describes the rows that are showing. */}
              {billFilter === "paid"
                ? formatCurrency(billsTotal - unpaidTotal)
                : allPaid
                ? `✓ ${t("home.all_paid_short")}`
                : t("home.to_pay", { amount: formatCurrency(unpaidTotal) })}
            </Text>
          )}
        </Text>
        <Pressable
          onPress={addBill}
          hitSlop={10}
          style={({ pressed }) => [styles.link, pressed && { opacity: 0.5 }]}
        >
          <Ionicons name="add" size={18} color={colors.primary} />
          <Text style={styles.linkText}>{t("common.add")}</Text>
        </Pressable>
      </View>
      {bills.length > 1 && (
        <View style={styles.filters}>
          {(
            [
              ["all", t("home.filter_all"), bills.length],
              ["unpaid", t("home.unpaid"), bills.length - paidCount],
              ["paid", t("home.paid"), paidCount],
            ] as const
          ).map(([key, label, count]) => {
            const active = billFilter === key;
            return (
              <Pressable
                key={key}
                onPress={() => {
                  tapFeedback();
                  setBillFilter(key);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[
                  styles.filter,
                  active && { backgroundColor: colors.text },
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    active && { color: colors.background },
                  ]}
                >
                  {label} {count}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <View style={styles.card}>
        {bills.length === 0 ? (
          <Pressable onPress={addBill} style={styles.empty}>
            <Text style={styles.emptyText}>{t("home.bills_hint")}</Text>
          </Pressable>
        ) : shownBills.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>
              {billFilter === "unpaid"
                ? t("home.all_paid")
                : t("home.none_paid")}
            </Text>
          </View>
        ) : (
          shownBills.map((transaction, index) => (
            <TransactionRow
              key={transaction.id || index}
              transaction={transaction}
              subtitle={
                isPaid(transaction)
                  ? t("home.paid")
                  : t("home.due", {
                      date: new Date(transaction.date).toLocaleDateString(
                        i18n.language,
                        { month: "short", day: "numeric" }
                      ),
                    })
              }
              paid={isPaid(transaction)}
              onTogglePaid={() => togglePaid(transaction)}
              isLast={index === shownBills.length - 1}
              onDelete={() => deleteTransaction(transaction)}
              onPress={() => editTransaction(transaction)}
            />
          ))
        )}
      </View>

    </ScrollView>

      {/* Logging what you spend is the one thing done every day. */}
      <SafeAreaView
        edges={["bottom", "right"]}
        pointerEvents="box-none"
        style={styles.fabArea}
      >
        <PressableScale
          haptic
          scaleTo={0.92}
          onPress={() =>
            navigation.navigate("QuickAdd", {
              selectedMonth: selectedMonth.getTime(),
            })
          }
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
    content: { padding: 16, paddingTop: 6, paddingBottom: 110 },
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
    filters: { flexDirection: "row", gap: 8, marginBottom: 10 },
    filter: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      paddingHorizontal: 14,
      paddingVertical: 7,
    },
    filterText: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textSecondary,
      fontVariant: ["tabular-nums"],
    },
    sectionTotal: {
      fontSize: 15,
      fontWeight: "500",
      color: colors.textSecondary,
    },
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
    heroNote: { fontSize: 14, marginTop: 12, opacity: 0.9 },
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
    dot: {
      width: 34,
      height: 34,
      borderRadius: 17,
      marginRight: 12,
      alignItems: "center",
      justifyContent: "center",
    },
    start: { alignItems: "center", paddingVertical: 26 },
    startIcon: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
      marginBottom: 14,
    },
    startText: {
      fontSize: 17,
      lineHeight: 24,
      fontWeight: "600",
      color: colors.text,
      textAlign: "center",
      paddingHorizontal: 12,
    },
    // Brand green in both themes, dark enough for white text.
    todayCard: {
      backgroundColor: "#047857",
      paddingVertical: 22,
      paddingHorizontal: 22,
    },
    todayHero: { fontSize: 56, marginBottom: 16 },
    onColor: { color: "#ffffff" },
    breakdown: {
      flexDirection: "row",
      gap: 12,
      marginTop: 18,
      paddingTop: 14,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: "rgba(255,255,255,0.35)",
    },
    breakdownLabel: { fontSize: 12, fontWeight: "500", opacity: 0.8 },
    breakdownValue: {
      fontSize: 16,
      fontWeight: "700",
      marginTop: 2,
      fontVariant: ["tabular-nums"],
    },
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
