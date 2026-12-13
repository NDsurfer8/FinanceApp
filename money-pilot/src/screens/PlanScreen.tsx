import React, { useMemo, useState } from "react";
import { ActionSheetIOS, Alert, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { AnimatedAmount } from "../components/ui/AnimatedAmount";
import { BandFill } from "../components/ui/Card";
import { SavingsJar } from "../components/ui/SavingsJar";
import { MonthSwitcher } from "../components/MonthSwitcher";
import { TransactionRow } from "../components/TransactionRow";
import { useBudgetMonth } from "../hooks/useBudgetMonth";
import { useCarryOverSetting } from "../hooks/useCarryOver";
import { useDeleteTransaction } from "../hooks/useDeleteTransaction";
import { useData } from "../contexts/DataContext";
import { cardDueDate, cardDueDay } from "../services/creditCard";
import { isAutoPaid, isOccurrence } from "../services/recurring";
import { monthIndexOf } from "../services/savingsPlan";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { daysUntil } from "../utils/dateUtils";
import { tapFeedback } from "../utils/feedback";

/**
 * Plan: one question, what comes in and what goes out this month? The
 * things set up once and looked at now and then: pay, bills (with the
 * credit card) and savings. The band says what is still to pay.
 */
export const PlanScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const { formatCurrency } = useCurrency();
  const { transactions } = useData();
  const b = useBudgetMonth();
  const { selectedMonth, isThisMonth, isPastMonth, isPaid, togglePaid, savings, goal } = b;
  const { setCarryStart } = useCarryOverSetting();
  const deleteTransaction = useDeleteTransaction();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // What has happened this month folds into one row.
  const [showDone, setShowDone] = useState(false);

  const shortDate = (date: number) =>
    new Date(date).toLocaleDateString(i18n.language, { month: "short", day: "numeric" });

  const addTransaction = (type: "income" | "expense") =>
    navigation.navigate("AddTransaction", {
      type,
      // Income is usually a monthly paycheck; one switch turns that off.
      repeats: type === "income",
      selectedMonth: selectedMonth.getTime(),
    });
  const addBill = () =>
    navigation.navigate("AddTransaction", {
      type: "expense",
      repeats: true,
      selectedMonth: selectedMonth.getTime(),
    });
  const editTransaction = (transaction: any) =>
    navigation.navigate("AddTransaction", {
      type: transaction.type,
      editMode: true,
      transaction,
    });
  const openCard = () => {
    tapFeedback();
    navigation.navigate("Card");
  };

  const resetSavings = () =>
    Alert.alert(
      `${t(savings < 0 ? "home.savings_behind" : "home.savings")}: ${formatCurrency(
        Math.abs(savings)
      )}`,
      t("home.savings_reset_message"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("home.savings_reset"),
          style: "destructive",
          onPress: () => {
            // From the month on screen, but never from a month ahead: that
            // would leave out the months between now and then.
            const now = new Date();
            setCarryStart(
              Math.min(
                selectedMonth.getFullYear() * 12 + selectedMonth.getMonth(),
                now.getFullYear() * 12 + now.getMonth()
              )
            );
          },
        },
      ]
    );

  // Ticking pay before its day counts it as money in hand at once, so
  // that is asked about first: a slip here makes today's amount too big.
  const tickIncome = (transaction: any) => {
    const early = isOccurrence(transaction) && daysUntil(transaction.date) >= 1;
    if (!early) {
      togglePaid(transaction);
      return;
    }
    Alert.alert(
      t("home.early_income_title"),
      t("home.early_income_message", {
        amount: formatCurrency(Number(transaction.amount) || 0),
        date: new Date(transaction.date).toLocaleDateString(i18n.language, {
          weekday: "short",
          month: "short",
          day: "numeric",
        }),
      }),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("home.received"), onPress: () => togglePaid(transaction) },
      ]
    );
  };

  // When pay still to come arrives, counted in days.
  const arrivesText = (date: number) => {
    const days = daysUntil(date);
    if (days < -1) return t("home.late_days", { count: -days });
    if (days === -1) return t("home.late_yesterday");
    if (days === 0) return t("home.arrives_today");
    if (days === 1) return t("home.arrives_tomorrow");
    return t("home.arrives_in", { count: days });
  };

  // When an unpaid bill is due, in the words that matter: today, tomorrow,
  // or already past. Further off, the date is enough.
  const billDue = (tx: any): { text: string; color?: string } => {
    const date = shortDate(tx.date);
    if (tx.autoPay) return { text: t("home.autopay_on", { date }) };
    if (!isThisMonth) return { text: t("home.due", { date }) };
    const days = daysUntil(tx.date);
    if (days < 0) return { text: t("home.overdue", { date }), color: colors.warning };
    if (days === 0) return { text: t("home.due_today"), color: colors.warning };
    if (days === 1) return { text: t("home.due_tomorrow") };
    return { text: t("home.due", { date }) };
  };

  const incomeRow = (transaction: any, index: number, isLast: boolean) => (
    <TransactionRow
      key={transaction.id || index}
      transaction={transaction}
      {...(b.isTickable(transaction)
        ? {
            paid: !isOccurrence(transaction) || isAutoPaid(transaction),
            onTogglePaid: () => tickIncome(transaction),
            toggleLabel: t("home.received"),
          }
        : {})}
      subtitle={
        b.expectedIncome.includes(transaction)
          ? arrivesText(transaction.date)
          : b.isTicked(transaction)
          ? `${t("home.received")} · ${shortDate(transaction.date)}`
          : transaction.description
          ? transaction.category
          : undefined
      }
      isLast={isLast}
      onDelete={() => deleteTransaction(transaction)}
      onPress={() => editTransaction(transaction)}
    />
  );

  const billRow = (transaction: any, index: number, isLast: boolean) => {
    const due = isPaid(transaction) ? null : billDue(transaction);
    return (
      <TransactionRow
        key={transaction.id || index}
        transaction={transaction}
        subtitle={
          due
            ? due.text
            : `${t(isAutoPaid(transaction) ? "home.paid_auto" : "home.paid")} · ${shortDate(
                transaction.date
              )}`
        }
        subtitleColor={due?.color}
        paid={isPaid(transaction)}
        onTogglePaid={() => togglePaid(transaction)}
        isLast={isLast}
        onDelete={() => deleteTransaction(transaction)}
        onPress={() => editTransaction(transaction)}
      />
    );
  };

  // The credit card sits in the line on its due day, while one is in use.
  const cardDue = cardDueDate(new Date(), cardDueDay(transactions));
  type Item = { kind: "income" | "bill" | "card"; tx?: any; date: number };
  const coming: Item[] = [
    ...b.openIncome.map((tx) => ({ kind: "income" as const, tx, date: Number(tx.date) })),
    ...b.unpaidBills.map((tx) => ({ kind: "bill" as const, tx, date: Number(tx.date) })),
    ...(b.showCard ? [{ kind: "card" as const, date: cardDue }] : []),
  ].sort((x, y) => x.date - y.date);
  const done: Item[] = [
    ...b.tickedIncome.map((tx) => ({ kind: "income" as const, tx, date: Number(tx.date) })),
    ...b.paidBills.map((tx) => ({ kind: "bill" as const, tx, date: Number(tx.date) })),
  ].sort((x, y) => y.date - x.date);

  // Adding to the plan: pay that comes in, or a bill that goes out.
  const addSomething = () => {
    tapFeedback();
    const income = t("plan.add_income");
    const bill = t("plan.add_bill");
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [income, bill, t("common.cancel")], cancelButtonIndex: 2 },
        (index) => {
          if (index === 0) addTransaction("income");
          if (index === 1) addBill();
        }
      );
    } else {
      Alert.alert(undefined as unknown as string, undefined, [
        { text: income, onPress: () => addTransaction("income") },
        { text: bill, onPress: addBill },
        { text: t("common.cancel"), style: "cancel" },
      ]);
    }
  };

  const cardRow = (isLast: boolean) => (
    <TransactionRow
      key="credit-card"
      transaction={{
        id: "credit-card",
        type: "expense",
        amount: Math.abs(b.card.owed),
        description: t("home.card_title"),
        category: "Credit Card",
      }}
      subtitle={
        b.card.owed > 0
          ? t("home.card_due", { date: shortDate(cardDue) })
          : b.card.owed < 0
          ? t("home.card_credit")
          : t("home.card_nothing_owed")
      }
      paid={b.card.owed <= 0}
      onTogglePaid={openCard}
      onPress={openCard}
      isLast={isLast}
    />
  );

  const fold = (
    open: boolean,
    onPress: () => void,
    label: string,
    amount: string
  ) => (
    <Pressable
      onPress={() => {
        tapFeedback();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      style={({ pressed }) => [styles.fold, open && styles.divider, pressed && { opacity: 0.6 }]}
    >
      <Ionicons name="checkmark-circle" size={20} color={colors.success} />
      <Text style={styles.foldLabel}>{label}</Text>
      <Text style={styles.foldAmount}>{amount}</Text>
      <Ionicons name={open ? "chevron-up" : "chevron-down"} size={16} color={colors.textTertiary} />
    </Pressable>
  );

  const header = (title: string, onAdd?: () => void) => (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {onAdd && (
        <Pressable
          onPress={onAdd}
          hitSlop={10}
          accessibilityRole="button"
          style={({ pressed }) => [styles.link, pressed && { opacity: 0.5 }]}
        >
          <Ionicons name="add" size={18} color={colors.primary} />
          <Text style={styles.linkText}>{t("common.add")}</Text>
        </Pressable>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MonthSwitcher onBand />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.bandOverscroll}>
          <BandFill />
        </View>
        {/* The band: what is still to pay this month, and pay still to come. */}
        <View style={styles.band}>
          <BandFill />
          <Text style={styles.caption}>{t("plan.still_to_pay")}</Text>
          <AnimatedAmount
            value={b.unpaidTotal}
            format={formatCurrency}
            style={styles.amount}
            numberOfLines={1}
            adjustsFontSizeToFit
          />
          <Text style={styles.caption}>
            {b.allPaid
              ? `✓ ${t("home.all_paid_short")}`
              : b.pendingIncome > 0
              ? t("home.to_come", { amount: formatCurrency(b.pendingIncome) })
              : t("home.bills")}
          </Text>
        </View>

        {/* Savings: the monthly amount kept back, and what has built up. */}
        <View style={styles.savings}>
          <Pressable
            // A month gone by keeps the saving it had; this month and the
            // ones ahead can be changed, from the month on screen on.
            onPress={
              isPastMonth
                ? undefined
                : () => navigation.navigate("SavingsGoal", { month: monthIndexOf(selectedMonth) })
            }
            disabled={isPastMonth}
            accessibilityRole={isPastMonth ? undefined : "button"}
            style={({ pressed }) => [
              styles.jarRow,
              savings !== 0 && styles.divider,
              pressed && { opacity: 0.6 },
            ]}
          >
            {/* The jar is full while the saving is untouched and drains when
                spending eats into it. */}
            <SavingsJar
              level={b.setAside > 0 ? 1 - b.savingsUsed / b.setAside : 0}
              color={b.savingsUsed > 0 ? colors.warning : colors.primary}
              outline={goal > 0 ? colors.primary : colors.textTertiary}
              empty={goal <= 0}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.jarTitle}>
                {goal <= 0
                  ? t("home.save_invite")
                  : b.setAside > 0
                  ? t("home.saving_this_month", { amount: formatCurrency(goal) })
                  : t("home.save_title")}
              </Text>
              <Text style={[styles.jarNote, b.savingsUsed > 0 && { color: colors.warning }]}>
                {goal <= 0
                  ? t("home.save_invite_note")
                  : b.setAside <= 0
                  ? formatCurrency(goal)
                  : b.savingsUsed > 0
                  ? t("home.saving_used", { amount: formatCurrency(b.savingsUsed) })
                  : b.expectedIncome.length > 0 || !isThisMonth
                  ? t("home.saving_on_track")
                  : t("home.saving_safe")}
              </Text>
            </View>
            {!isPastMonth && (
              <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
            )}
          </Pressable>
          {savings !== 0 && (
            <Pressable
              onPress={resetSavings}
              accessibilityRole="button"
              style={({ pressed }) => [styles.carryRow, pressed && { opacity: 0.6 }]}
            >
              {/* Earlier months that overspent are shown as such, in red,
                  not hidden: later leftovers go towards making it up. */}
              <Ionicons
                name={savings < 0 ? "alert-circle" : "leaf"}
                size={18}
                color={savings < 0 ? colors.error : colors.primary}
              />
              <Text style={styles.carryLabel} numberOfLines={2}>
                {t(savings < 0 ? "home.savings_behind" : "home.savings_note")}
              </Text>
              <Text
                style={[styles.carryAmount, { color: savings < 0 ? colors.error : colors.success }]}
              >
                {formatCurrency(Math.abs(savings))}
              </Text>
            </Pressable>
          )}
        </View>
        {/* Coming up: pay and bills in one line of days, soonest first, so
            the month reads as a story. Each is ticked when it happens. */}
        {header(t("plan.coming_up"), addSomething)}
        <View style={styles.list}>
          {coming.length === 0 ? (
            <Pressable onPress={addSomething} style={styles.empty}>
              <Text style={styles.emptyText}>{t("plan.nothing_coming")}</Text>
            </Pressable>
          ) : (
            coming.map((item, index) => {
              const isLast = index === coming.length - 1 && done.length === 0;
              if (item.kind === "card") return cardRow(isLast);
              return item.kind === "income"
                ? incomeRow(item.tx, index, isLast)
                : billRow(item.tx, index, isLast);
            })
          )}
          {/* What has happened this month folds away: pay received and
              bills paid, the latest on top. */}
          {done.length > 0 &&
            fold(showDone, () => setShowDone((open) => !open), `${t("plan.done")} · ${done.length}`, "")}
          {showDone &&
            done.map((item, index) =>
              item.kind === "income"
                ? incomeRow(item.tx, index, index === done.length - 1)
                : billRow(item.tx, index, index === done.length - 1)
            )}
        </View>
      </ScrollView>
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { paddingBottom: 60 },
    // Savings: a compact block under the band, before the line of days.
    savings: { paddingHorizontal: 20, marginBottom: 18 },
    band: {
      overflow: "hidden",
      alignItems: "center",
      paddingHorizontal: 24,
      paddingTop: 18,
      paddingBottom: 24,
      borderBottomLeftRadius: 32,
      borderBottomRightRadius: 32,
      marginBottom: 12,
    },
    bandOverscroll: {
      position: "absolute",
      top: -1000,
      left: 0,
      right: 0,
      height: 1000,
      overflow: "hidden",
    },
    caption: { fontSize: 16, fontWeight: "700", color: colors.onBand, opacity: 0.85 },
    amount: {
      fontSize: 56,
      fontWeight: "800",
      letterSpacing: -1.5,
      color: colors.onBand,
      fontVariant: ["tabular-nums"],
    },
    sectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 20,
      marginBottom: 2,
    },
    sectionTitle: { fontSize: 22, fontWeight: "800", color: colors.text },
    link: { flexDirection: "row", alignItems: "center" },
    linkText: { fontSize: 15, fontWeight: "600", color: colors.primary, marginLeft: 2 },
    // A section's rows, straight on the page.
    list: { paddingHorizontal: 20, marginBottom: 30 },
    empty: { paddingVertical: 14, alignItems: "center" },
    emptyText: {
      fontSize: 15,
      lineHeight: 21,
      color: colors.textSecondary,
      textAlign: "center",
    },
    divider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    fold: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 52 },
    foldLabel: { flex: 1, fontSize: 15, fontWeight: "600", color: colors.textSecondary },
    foldAmount: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.textSecondary,
      fontVariant: ["tabular-nums"],
    },
    jarRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14 },
    jarTitle: { fontSize: 17, fontWeight: "700", color: colors.text },
    jarNote: { fontSize: 14, marginTop: 2, color: colors.textSecondary },
    carryRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
    carryLabel: { flex: 1, fontSize: 16, fontWeight: "500", color: colors.text },
    carryAmount: { fontSize: 16, fontWeight: "700", fontVariant: ["tabular-nums"] },
  });
