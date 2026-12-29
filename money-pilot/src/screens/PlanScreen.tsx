import React, { useMemo, useState } from "react";
import { askInBalance } from "../utils/entryAlerts";
import { balanceGivenAt } from "../services/entryQuestions";
import { isCorrection } from "../services/monthSummary";
import { ActionSheetIOS, Alert, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { AnimatedAmount } from "../components/ui/AnimatedAmount";
import { bandPane } from "../components/ui/Card";
import { SavingsJar } from "../components/ui/SavingsJar";
import { MonthSwitcher } from "../components/MonthSwitcher";
import { TransactionRow } from "../components/TransactionRow";
import { useBudgetMonth } from "../hooks/useBudgetMonth";
import { useAuth } from "../hooks/useAuth";
import { useDeleteTransaction } from "../hooks/useDeleteTransaction";
import { useData } from "../contexts/DataContext";
import { cardDueDate, cardDueDay } from "../services/creditCard";
import { atNoon, enteredAhead, isAutoPaid, isOccurrence } from "../services/recurring";
import { insideSameDayBalance } from "../services/balanceMoment";
import { stillToPay } from "../services/planFigures";
import { updateTransaction } from "../services/userData";
import { expectedIncomeOnOf, monthIndexOf } from "../services/savingsPlan";
import { commitBudgetPlanChange } from "../services/savingsPlanSync";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { daysUntil, localDayKey } from "../utils/dateUtils";
import { successFeedback, tapFeedback } from "../utils/feedback";

/**
 * Plan: one question, what comes in and what goes out this month? The
 * things set up once and looked at now and then: pay, bills (with the
 * credit card) and savings. The band says what is still to pay.
 */
export const PlanScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { colors, isDark } = useTheme();
  const { t, i18n } = useTranslation();
  const { formatCurrency } = useCurrency();
  const { transactions, updateTransactionsOptimistically, budgetPlan, updateBudgetPlan } = useData();
  const { user } = useAuth();
  const b = useBudgetMonth();
  const { selectedMonth, isThisMonth, isPastMonth, isPaid, togglePaid, savings, goal } = b;
  // "Save a little every month", only while no amount is set (and not in a
  // month gone by, where it cannot be set).
  const invite = goal <= 0 && !isPastMonth;
  const showSavings = invite || savings < 0;
  const deleteTransaction = useDeleteTransaction();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // What has happened this month folds into one row.
  const [showDone, setShowDone] = useState(false);

  const shortDate = (date: number) =>
    new Date(date).toLocaleDateString(i18n.language, { month: "short", day: "numeric" });

  // P-5 (round 3): with no repeating pay, "Next income expected", a date
  // only, never an amount and never counted: it can only lengthen the
  // planning period. Sent on its own (like the currency): a database whose
  // rules do not know it yet refuses it, nothing changes on screen, and the
  // app keeps planning one month ahead.
  const expectedOn = expectedIncomeOnOf(budgetPlan);
  const [pickingExpected, setPickingExpected] = useState(false);
  const saveExpected = async (date: Date | null | undefined) => {
    setPickingExpected(false);
    if (!user?.uid || date === undefined) return;
    const day = date ? new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() : null;
    const plan = await commitBudgetPlanChange(user.uid, (current) =>
      (expectedIncomeOnOf(current) ?? null) === day ? null : { ...current, expectedIncomeOn: day, rev: current.rev + 1 }
    );
    if (plan) updateBudgetPlan(() => plan);
  };
  const pickExpected = () => {
    tapFeedback();
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    if (Platform.OS === "android")
      DateTimePickerAndroid.open({
        value: new Date(expectedOn ?? tomorrow.getTime()),
        mode: "date",
        minimumDate: tomorrow,
        onChange: (event, date) => {
          if (event.type === "set") saveExpected(date);
        },
      });
    else setPickingExpected((open) => !open);
  };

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

  // Earlier months overspent (Behind): kept, never wiped (README D18). The
  // savings sheet is where savings are set to an amount.
  const openSavings = () => {
    tapFeedback();
    navigation.navigate("Savings");
  };

  // One-off income entered ahead of its day (a bonus typed before it came)
  // waits until it is marked received, also after its day (README 2.3, D1).
  // Ticked here, as pay is: it then counts from the day it arrives (today,
  // when that is before the day it was entered for). Tapped again, it waits
  // again.
  const isAheadIncome = (tx: any) =>
    tx?.type === "income" && !isOccurrence(tx) && !tx.recurringTransactionId && enteredAhead(tx);
  const confirmIncome = async (tx: any) => {
    if (!user?.uid) return;
    const confirm = tx.paidByCheck !== true;
    const today = atNoon(Date.now());
    // README §8.5 round 3 (Q-B): income entered ahead, confirmed after a
    // balance given since it was entered, for a day on or before that
    // balance's: was it already in that balance? D7's question. Yes, or not
    // answered (cautious): it was, so the bank does not rise and it keeps
    // its day. No: it arrived after the balance, today.
    const since = confirm && typeof tx.inBalance !== "boolean"
      ? transactions
          .filter((item: any) => isCorrection(item) && (Number(item.createdAt) || 0) > (Number(tx.createdAt) || 0))
          .sort((a: any, b: any) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))[0]
      : undefined;
    const asked =
      since && atNoon(Number(tx.date)) <= atNoon(Number(since.date))
        ? await askInBalance(t, i18n.language, balanceGivenAt(since), `${tx.description || tx.category} · ${formatCurrency(Number(tx.amount) || 0)}`)
        : undefined;
    const inside = !!since && atNoon(Number(tx.date)) <= atNoon(Number(since.date)) && asked !== false;
    // Received: dated the day it arrived, today, whether that is before the
    // day it was entered for or after it (README §3 rulings, Appendix A.12:
    // income entered ahead and confirmed later counts on its arrival day,
    // also in a later month). The day it was entered for is kept, so taking
    // the confirmation back restores it.
    const moved = confirm && !inside && atNoon(Number(tx.date)) !== today && !insideSameDayBalance(tx, transactions);
    const { enteredFor, confirmedAt: _was, ...rest } = tx;
    const changed = {
      ...rest,
      paidByCheck: confirm,
      ...(confirm ? { confirmedAt: Date.now() } : {}),
      ...(typeof asked === "boolean" ? { inBalance: asked } : {}),
      ...(moved ? { date: today, localDate: localDayKey(today), enteredFor: Number(tx.date) } : {}),
      ...(!confirm && Number(enteredFor) > 0
        ? { date: Number(enteredFor), localDate: localDayKey(Number(enteredFor)) }
        : {}),
      updatedAt: Date.now(),
    };
    if (confirm) successFeedback();
    else tapFeedback();
    (updateTransactionsOptimistically as (change: (current: any[]) => any[]) => void)((current) =>
      current.map((item) => (item.id === tx.id ? changed : item))
    );
    updateTransaction({ ...changed, userId: tx.userId || user.uid }).catch((error) => {
      console.error("Error confirming income:", error);
      Alert.alert(t("common.error"), t("errors.server_error"));
    });
  };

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
      {...(isAheadIncome(transaction)
        ? {
            paid: transaction.paidByCheck === true,
            onTogglePaid: () => confirmIncome(transaction),
            toggleLabel: t("home.received"),
          }
        : b.isTickable(transaction)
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

  // Still to pay: Due (bills not paid, overdue included, and spending
  // entered for a later day), with the Credit card row listed under it
  // when it is shown, so the total is the sum of the rows (MR-43, MR-61).
  const stillToPayTotal = stillToPay(
    b.expenses,
    new Date(),
    b.showCard ? b.card : { owed: 0, inUse: false }
  );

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
      <MonthSwitcher savings />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* The panel: what is still to pay this month, and pay still to
            come, outlined over a faint tint. */}
        <View style={[styles.band, bandPane(colors)]}>
          <Text style={styles.caption}>{t("plan.still_to_pay")}</Text>
          <AnimatedAmount
            value={stillToPayTotal}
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
          {/* Round 4 decision 2: pay due before today and not received is
              in no total (not in Left this month, not until payday); it is
              shown on its own until it is ticked or skipped. */}
          {isThisMonth && b.overdueIncome > 0 && (
            <Text style={styles.caption}>
              {t("plan.not_received", { amount: formatCurrency(b.overdueIncome) })}
            </Text>
          )}
        </View>

        {/* Savings: an invitation until a monthly amount is set. Once it is,
            the row goes (the jar at the top opens the savings and changes
            the amount); only a warning that earlier months overspent stays. */}
        {showSavings ? (
        <View style={styles.savings}>
          {invite && (
          <Pressable
            // A month gone by keeps the saving it had; this month and the
            // ones ahead can be changed, from the month on screen on.
            onPress={() => navigation.navigate("SavingsGoal", { month: monthIndexOf(selectedMonth) })}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.jarRow,
              savings < 0 && styles.divider,
              pressed && { opacity: 0.6 },
            ]}
          >
            {/* An empty jar: nothing kept back yet. */}
            <SavingsJar level={0} color={colors.primary} outline={colors.textTertiary} empty />
            <View style={{ flex: 1 }}>
              <Text style={styles.jarTitle}>{t("home.save_invite")}</Text>
              <Text style={styles.jarNote}>{t("home.save_invite_note")}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
          </Pressable>
          )}
          {/* Only when earlier months overspent: that is a warning worth
              keeping in sight. What they left over is not listed here. */}
          {savings < 0 && (
            <Pressable
              onPress={openSavings}
              accessibilityRole="button"
              style={({ pressed }) => [styles.carryRow, pressed && { opacity: 0.6 }]}
            >
              {/* Earlier months that overspent are shown as such, in red,
                  not hidden: later leftovers go towards making it up. */}
              <Ionicons name="alert-circle" size={18} color={colors.error} />
              <Text style={styles.carryLabel} numberOfLines={2}>
                {t("home.savings_behind")}
              </Text>
              <Text style={[styles.carryAmount, { color: colors.error }]}>
                {formatCurrency(Math.abs(savings))}
              </Text>
            </Pressable>
          )}
        </View>
        ) : (
          // The panel and Coming up, with room between them.
          <View style={styles.afterBand} />
        )}
        {/* P-5: no repeating pay. When the next income is expected (optional),
            and the bills after the planning period that are not covered yet. */}
        {isThisMonth && b.planning && (
          <View style={styles.savings}>
            <Pressable
              onPress={pickExpected}
              accessibilityRole="button"
              style={({ pressed }) => [styles.carryRow, pressed && { opacity: 0.6 }]}
            >
              <Ionicons name="calendar-outline" size={18} color={colors.textSecondary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.carryLabel}>{t("plan.next_income")}</Text>
                <Text style={styles.jarNote}>{t("plan.next_income_note")}</Text>
              </View>
              <Text style={[styles.carryAmount, !expectedOn && { color: colors.primary }]}>
                {expectedOn ? shortDate(expectedOn) : t("common.add")}
              </Text>
              {expectedOn !== null && (
                <Pressable
                  onPress={() => saveExpected(null)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={t("common.delete")}
                >
                  <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
                </Pressable>
              )}
            </Pressable>
            {Platform.OS === "ios" && pickingExpected && (
              <DateTimePicker
                value={new Date(expectedOn ?? Date.now() + 86400000)}
                mode="date"
                display="inline"
                minimumDate={new Date(Date.now() + 86400000)}
                themeVariant={isDark ? "dark" : "light"}
                onChange={(_, date) => saveExpected(date)}
              />
            )}
            {b.planning.gap > 0 && (
              <Text style={styles.jarNote}>
                {t("plan.gap", { date: shortDate(b.planning.gapUntil), amount: formatCurrency(b.planning.gap) })}
              </Text>
            )}
          </View>
        )}
        {/* Coming up: pay and bills in one line of days, soonest first, so
            the month reads as a story. Each is ticked when it happens. */}
        {header(t("plan.coming_up"), addSomething)}
        <View style={styles.list}>
          {/* The invitation only while the plan is empty: once anything
              is in it (even all done for the month) it is not needed. */}
          {coming.length === 0 && done.length === 0 ? (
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
    afterBand: { height: 12 },
    // The panel at the top (see bandPane for its outline and tint).
    band: {
      overflow: "hidden",
      alignItems: "center",
      paddingHorizontal: 24,
      paddingTop: 18,
      paddingBottom: 22,
      marginTop: 8,
      marginBottom: 16,
    },
    caption: { fontSize: 16, fontWeight: "700", color: colors.text, opacity: 0.85 },
    amount: {
      fontSize: 56,
      fontWeight: "800",
      letterSpacing: -1.5,
      color: colors.text,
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
    jarNote: { fontSize: 15, marginTop: 2, color: colors.textSecondary },
    carryRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
    carryLabel: { flex: 1, fontSize: 16, fontWeight: "500", color: colors.text },
    carryAmount: { fontSize: 16, fontWeight: "700", fontVariant: ["tabular-nums"] },
  });
