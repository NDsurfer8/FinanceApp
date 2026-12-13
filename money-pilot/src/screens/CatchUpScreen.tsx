import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { HeaderButton } from "../components/ui/HeaderButton";
import { showToast } from "../components/Toast";
import { useAuth } from "../hooks/useAuth";
import { planCorrection } from "../services/correction";
import { useSavingsGoal } from "../hooks/useSavingsGoal";
import { useCarryInto, useCarryOverSetting } from "../hooks/useCarryOver";
import { useData } from "../contexts/DataContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { removeTransaction, saveTransaction } from "../services/userData";
import { atNoon, isAutoPaid, isLateIncome, isOccurrence } from "../services/recurring";
import { summarizeMonth } from "../services/monthSummary";
import { successFeedback, tapFeedback, warningFeedback } from "../utils/feedback";
import { cleanTypedAmount } from "../utils/typedAmount";

// Catch-ups are written to the database one at a time, in the order they
// were pressed, even if the screen is closed and reopened in between.
let pending: Promise<void> = Promise.resolve();
// Ids of corrections saved by catch-ups since the list was last seen.
const live = new Set<string>();

/**
 * Putting the budget right without entering every small thing: the user
 * types the balance their bank shows, and one correction is saved for the
 * difference. The bills still to come out are taken off for them, and the
 * result is shown before saving: what is left until the next payday while
 * more pay is to come, otherwise what is left for the month.
 */
export const CatchUpScreen: React.FC<{ navigation: any; route?: any }> = ({
  navigation,
  route,
}) => {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { formatCurrency, getCurrencySymbol, isCurrencySymbolAfter } =
    useCurrency();
  const {
    transactions,
    recurringTransactions,
    updateTransactionsOptimistically,
    refreshTransactions,
  } = useData();
  const { goal } = useSavingsGoal();
  // What earlier months left over is in the bank balance too.
  const thisMonth = useMemo(() => new Date(), []);
  const carried = useCarryInto(thisMonth);
  // With leftover not carried into savings, the app knows nothing of money
  // from earlier months: all of the balance is taken as this month's.
  const carryOff = !useCarryOverSetting().carryOver;
  const [amount, setAmount] = useState("");
  // An overdrawn account: the keypad has no minus key, so a button says it.
  const [overdrawn, setOverdrawn] = useState(false);
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const symbolAfter = isCurrencySymbolAfter();

  const target = (overdrawn ? -1 : 1) * parseFloat(amount);
  const typed = amount !== "" && !Number.isNaN(target);
  const canSave = typed && !!user?.uid;

  // Bills whose day has passed without being ticked, and pay whose day has
  // passed without being marked received. Someone catching up has often
  // paid or been paid without saying so: the bank balance then already
  // shows it, and counting it again (a bill taken off twice, pay counted
  // once in the balance and once as still to come) would be wrong. So each
  // is asked about, and one marked is ticked when this is saved.
  const overdue = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const month = summarizeMonth(
      transactions,
      recurringTransactions,
      now.getFullYear(),
      now.getMonth()
    );
    return [
      ...month.expenses.filter(
        (tx: any) => isOccurrence(tx) && !isAutoPaid(tx, now.getTime()) && tx.date < today
      ),
      ...month.income.filter((tx: any) => isLateIncome(tx, now) && tx.date < today),
    ].sort((a: any, b: any) => a.date - b.date);
  }, [transactions, recurringTransactions]);
  const [paidIds, setPaidIds] = useState<string[]>([]);
  const payments = useMemo(
    () =>
      overdue
        .filter((bill: any) => paidIds.includes(bill.id))
        .map((bill: any) => ({
          description: bill.description,
          amount: bill.amount,
          category: bill.category,
          type: (bill.type === "income" ? "income" : "expense") as
            | "income"
            | "expense",
          // Dated today, when it was confirmed: the real day is not known,
          // and is not guessed. The day it was scheduled for is kept apart.
          date: atNoon(Date.now()),
          scheduledFor: bill.date,
          userId: user?.uid || "",
          recurringTransactionId: bill.recurringTransactionId,
          ...(bill.occurrenceKey ? { occurrenceKey: bill.occurrenceKey } : {}),
          ...(bill.type !== "income" && bill.paymentType
            ? { paymentType: bill.paymentType }
            : {}),
          isManual: true,
          paidByCheck: true,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        })),
    [overdue, paidIds, user?.uid]
  );
  const withPayments = useMemo(
    () => [
      ...transactions,
      ...payments.map((entry, index) => ({ ...entry, id: `temp-paid-catchup-${index}` })),
    ],
    [transactions, payments]
  );

  // What saving would do, worked out as the balance is typed: the bills
  // still to come out are taken off, and what that leaves is shown. Before
  // anything is typed it shows where things stand now.
  const plan = useMemo(
    () =>
      planCorrection({
        transactions: withPayments,
        recurringTransactions,
        goal,
        now: new Date(),
        balance: typed ? target : undefined,
        carried,
      }),
    [withPayments, recurringTransactions, goal, typed, target, carried]
  );
  const { replaced } = plan;
  const until = plan.until
    ? new Date(plan.until).toLocaleDateString(i18n.language, {
        month: "short",
        day: "numeric",
      })
    : "";

  // The ids of saved corrections among `list`; the list on screen is
  // updated before the database is.
  const savedIds = (list: any[]) =>
    list
      .map((tx: any) => String(tx.id))
      .filter((id: string) => !id.startsWith("temp-"));
  // Removing one that is already gone (deleted from the Expenses list in
  // the meantime) is not a failure: gone is what was wanted.
  const removeIfThere = (uid: string, id: string) =>
    removeTransaction(uid, id).catch((error) => {
      if (!/not found|no transactions/i.test(String(error?.message))) {
        throw error;
      }
    });

  const fail = (error: unknown) => {
    console.error("Error saving catch-up:", error);
    warningFeedback();
    refreshTransactions().catch(() => {});
    Alert.alert(t("common.error"), t("errors.server_error"));
  };

  const busy = useRef(false);

  const save = () => {
    if (!canSave || !user?.uid || busy.current) return;
    busy.current = true;
    const uid = user.uid;
    const now = new Date();
    // One reading of the clock for all of it: which corrections are
    // replaced and the month the new one belongs to cannot disagree, even
    // if the screen was left open over midnight at the end of a month.
    const { entry: changed, pin, replaced: old } = planCorrection({
      transactions: withPayments,
      recurringTransactions,
      goal,
      now,
      balance: target,
      carried,
      uid,
      date: atNoon(now.getTime()),
      labels: {
        less: t("home.catch_up_expense"),
        more: t("home.catch_up_income"),
      },
    });

    // Nothing to correct still keeps the balance given (see correction.ts).
    const entry = changed ?? pin;
    // Show the result at once; the writes follow, one catch-up at a time.
    const tempId = `temp-catchup-${Date.now()}`;
    const toRemove = savedIds(old);
    const paidNow = payments;
    const paidTemps = paidNow.map((_, index) => `temp-paid-catchup-${tempId}-${index}`);
    updateTransactionsOptimistically((current) => [
      ...current.filter((tx) => !old.includes(tx)),
      ...paidNow.map((payment, index) => ({ ...payment, id: paidTemps[index] })),
      ...(entry ? [{ ...entry, id: tempId }] : []),
    ]);
    successFeedback();
    showToast({ message: t("home.catch_up_done") });
    navigation.goBack();

    pending = pending
      .then(async () => {
        // Corrections saved by a catch-up that was still running when this
        // one was pressed are removed too, so only one is ever left.
        const ids = [...new Set([...toRemove, ...live])];
        // Bills marked as already paid are ticked first: the correction
        // was worked out with them paid.
        for (let index = 0; index < paidNow.length; index++) {
          const paidId = await saveTransaction(paidNow[index]);
          updateTransactionsOptimistically((current) =>
            current.map((tx) =>
              tx.id === paidTemps[index] ? { ...paidNow[index], id: paidId } : tx
            )
          );
        }
        // The new one is saved before the old ones are removed, so a save
        // that fails leaves the earlier correction in place, not none.
        const id = entry ? await saveTransaction(entry) : null;
        live.clear();
        if (id) live.add(id);
        await Promise.all(ids.map((old) => removeIfThere(uid, old)));
        updateTransactionsOptimistically((current) =>
          current.filter((tx) => !ids.includes(String(tx.id)))
        );
        if (!id) return;
        // Swap the placeholder for the saved entry. If a newer catch-up has
        // already replaced the placeholder, leave the list alone: that one
        // removes this entry when its turn comes.
        updateTransactionsOptimistically((current) =>
          current.some((tx) => tx.id === tempId)
            ? current.map((tx) => (tx.id === tempId ? { ...entry, id } : tx))
            : current
        );
      })
      .catch(fail);
  };

  // Takes the correction back out, returning to what the app works out from
  // the entries alone.
  const reset = () => {
    if (!user?.uid || busy.current) return;
    busy.current = true;
    const uid = user.uid;
    const old = planCorrection({
      transactions,
      recurringTransactions,
      goal,
      now: new Date(),
    }).replaced;
    const toRemove = savedIds(old);
    updateTransactionsOptimistically((current) =>
      current.filter((tx) => !old.includes(tx))
    );
    successFeedback();
    showToast({ message: t("home.catch_up_done") });
    navigation.goBack();
    pending = pending
      .then(async () => {
        const ids = [...new Set([...toRemove, ...live])];
        live.clear();
        await Promise.all(ids.map((id) => removeIfThere(uid, id)));
      })
      .catch(fail);
  };

  const saveRef = useRef(save);
  saveRef.current = save;
  useLayoutEffect(() => {
    navigation.setOptions({
      title: t("home.catch_up_title"),
      headerRight: () => (
        <HeaderButton
          label={t("common.save")}
          disabled={!canSave}
          onPress={() => saveRef.current()}
        />
      ),
    });
  }, [navigation, canSave, t]);

  return (
    <KeyboardAwareScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
    >
      {/* What the app has now, to hold up against the bank: the same
          figure the bank should show if everything has been entered. */}
      <View style={styles.appHas}>
        <Text style={styles.appHasLabel}>{t("home.catch_up_app_has")}</Text>
        <Text style={styles.appHasAmount} numberOfLines={1} adjustsFontSizeToFit>
          {plan.appBalance < 0
            ? `−${formatCurrency(-plan.appBalance)}`
            : formatCurrency(plan.appBalance)}
        </Text>
        <Text style={styles.appHasNote}>{t("home.catch_up_app_has_note")}</Text>
      </View>
      <Text style={styles.question}>{t("home.catch_up_balance_question")}</Text>
      <View style={styles.amountCard}>
        <View style={styles.amountRow}>
          <Pressable
            onPress={() => {
              tapFeedback();
              setOverdrawn((value) => !value);
            }}
            hitSlop={8}
            accessibilityRole="switch"
            accessibilityState={{ checked: overdrawn }}
            accessibilityLabel={t("home.overdrawn")}
            style={[
              styles.sign,
              overdrawn && { backgroundColor: colors.warning },
            ]}
          >
            <Text
              style={[styles.signText, overdrawn && { color: "#ffffff" }]}
            >
              −
            </Text>
          </Pressable>
          {!symbolAfter && (
            <Text style={styles.amountSymbol}>{getCurrencySymbol()}</Text>
          )}
          <View style={styles.amountField}>
            {!amount && (
              <View style={styles.amountPlaceholder} pointerEvents="none">
                <Text style={[styles.amount, { color: colors.textTertiary }]}>
                  0
                </Text>
              </View>
            )}
            <TextInput
              value={amount}
              onChangeText={(value) => setAmount(cleanTypedAmount(value))}
              keyboardType="decimal-pad"
              autoFocus
              accessibilityLabel={t("home.catch_up_balance_question")}
              selectionColor={colors.primary}
              style={[styles.amount, styles.amountInput]}
            />
          </View>
          {symbolAfter && (
            <Text style={styles.amountSymbol}>{getCurrencySymbol()}</Text>
          )}
        </View>
      </View>
      {/* Bills past their day and not ticked: paid already, or not? */}
      {overdue.length > 0 && (
        <View style={styles.working}>
          <Text style={[styles.workingLabel, styles.workingStrong, { marginBottom: 4 }]}>
            {t("home.catch_up_overdue")}
          </Text>
          {overdue.map((bill: any) => {
            const on = paidIds.includes(bill.id);
            return (
              <Pressable
                key={bill.id}
                onPress={() => {
                  tapFeedback();
                  setPaidIds((ids) =>
                    on ? ids.filter((id) => id !== bill.id) : [...ids, bill.id]
                  );
                }}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                style={({ pressed }) => [styles.workingRow, pressed && { opacity: 0.6 }]}
              >
                <Ionicons
                  name={on ? "checkmark-circle" : "ellipse-outline"}
                  size={22}
                  color={on ? colors.success : colors.textTertiary}
                />
                <Text style={[styles.workingLabel, { marginLeft: 8 }]} numberOfLines={1}>
                  {bill.description} ·{" "}
                  {new Date(bill.date).toLocaleDateString(i18n.language, {
                    month: "short",
                    day: "numeric",
                  })}
                </Text>
                <Text
                  style={[
                    styles.workingValue,
                    bill.type === "income" && { color: colors.success },
                  ]}
                >
                  {bill.type === "income" ? "+" : ""}
                  {formatCurrency(bill.amount)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {/* The working, so the number on the Budget card is no surprise:
          the balance, less what still has to come out of it. */}
      {typed && (
        <View style={styles.working}>
          <View style={styles.workingRow}>
            <Text style={styles.workingLabel}>{t("home.balance")}</Text>
            <Text style={styles.workingValue}>{formatCurrency(target)}</Text>
          </View>
          {/* Savings from earlier months are in the bank too; they are
              kept apart, not handed back as money to spend. */}
          {plan.carried !== 0 && (
            <View style={styles.workingRow}>
              <Text style={styles.workingLabel}>
                {t(plan.carried < 0 ? "home.savings_behind" : "home.savings_note")}
              </Text>
              <Text style={styles.workingValue}>
                {plan.carried < 0 ? "+" : "−"}
                {formatCurrency(Math.abs(plan.carried))}
              </Text>
            </View>
          )}
          {plan.toCome > 0 && (
            <View style={styles.workingRow}>
              <Text style={styles.workingLabel}>{t("home.expected_total")}</Text>
              <Text style={styles.workingValue}>
                +{formatCurrency(plan.toCome)}
              </Text>
            </View>
          )}
          {plan.bills > 0 && (
            <View style={styles.workingRow}>
              <Text style={styles.workingLabel}>
                {until
                  ? t("home.bills_before", { date: until })
                  : t("home.bills_to_pay")}
              </Text>
              <Text style={styles.workingValue}>
                −{formatCurrency(plan.bills)}
              </Text>
            </View>
          )}
          {/* Still in the bank, but already counted as spent: it goes out
              when the card is paid. */}
          {plan.owed !== 0 && (
            <View style={styles.workingRow}>
              <Text style={styles.workingLabel}>
                {plan.owed > 0 ? t("home.card_owed") : t("home.card_credit")}
              </Text>
              <Text style={styles.workingValue}>
                {plan.owed > 0 ? "−" : "+"}
                {formatCurrency(Math.abs(plan.owed))}
              </Text>
            </View>
          )}
          {plan.saving > 0 && (
            <View style={styles.workingRow}>
              <Text style={styles.workingLabel}>{t("home.save_title")}</Text>
              <Text style={styles.workingValue}>
                −{formatCurrency(plan.saving)}
              </Text>
            </View>
          )}
          <View style={[styles.workingRow, styles.workingTotal]}>
            <Text style={[styles.workingLabel, styles.workingStrong]}>
              {plan.result < 0
                ? until
                  ? t("home.short_until", { date: until })
                  : t(plan.intoSavings ? "home.into_savings" : "home.over_by")
                : until
                ? t("home.until_date", { date: until })
                : t("home.this_month")}
            </Text>
            <Text
              style={[
                styles.workingValue,
                styles.workingStrong,
                plan.result < 0 && { color: colors.warning },
              ]}
            >
              {formatCurrency(Math.abs(plan.result))}
            </Text>
          </View>
        </View>
      )}
      <Text style={styles.note}>{t("home.catch_up_balance_note")}</Text>
      {carryOff && (
        <Text style={[styles.note, { color: colors.warning }]}>
          {t("home.catch_up_carry_off")}
        </Text>
      )}
      {/* The correction in force, said once and quietly, with the way to
          take it back right under it. */}
      {replaced.length > 0 &&
        typeof replaced[0].adjustmentTo === "number" &&
        replaced[0].adjustmentBasis === "balance" && (
          <Text style={styles.note}>
            {t("home.correction_balance", {
              amount: formatCurrency(replaced[0].adjustmentTo),
            })}
            {" · "}
            {new Date(replaced[0].date).toLocaleDateString(i18n.language, {
              month: "short",
              day: "numeric",
            })}
          </Text>
        )}
      {replaced.length > 0 && (
        <Pressable
          onPress={reset}
          accessibilityRole="button"
          style={({ pressed }) => [styles.reset, pressed && { opacity: 0.6 }]}
        >
          <Ionicons name="arrow-undo" size={18} color={colors.primary} />
          <Text style={styles.resetText}>
            {t("home.catch_up_reset", {
              left: formatCurrency(Math.max(plan.calculated, 0)),
            })}
          </Text>
        </Pressable>
      )}
    </KeyboardAwareScrollView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 20, paddingBottom: 48 },
    appHas: {
      alignItems: "center",
      paddingVertical: 16,
      marginBottom: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    appHasLabel: { fontSize: 15, fontWeight: "600", color: colors.textSecondary },
    appHasAmount: {
      fontSize: 36,
      fontWeight: "800",
      color: colors.text,
      marginTop: 2,
      fontVariant: ["tabular-nums"],
    },
    appHasNote: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.textSecondary,
      textAlign: "center",
      marginTop: 6,
    },
    question: {
      fontSize: 22,
      fontWeight: "700",
      color: colors.text,
      marginTop: 8,
    },
    amountCard: {
      backgroundColor: colors.surface,
      borderRadius: 20,
      paddingHorizontal: 18,
      paddingVertical: 10,
      marginTop: 18,
      marginBottom: 14,
    },
    amountRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    // Turns the balance negative, for an overdrawn account.
    sign: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
      marginRight: 4,
    },
    signText: { fontSize: 24, fontWeight: "700", color: colors.textSecondary },
    amountSymbol: {
      fontSize: 40,
      fontWeight: "700",
      color: colors.textTertiary,
    },
    amountField: { flex: 1, height: 60, justifyContent: "center" },
    amountPlaceholder: {
      position: "absolute",
      top: 0,
      bottom: 0,
      left: 0,
      justifyContent: "center",
    },
    amountInput: { height: 60, paddingVertical: 0 },
    amount: {
      fontSize: 40,
      fontWeight: "700",
      color: colors.text,
      fontVariant: ["tabular-nums"],
    },
    reset: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 56,
      marginTop: 18,
      paddingHorizontal: 18,
      borderRadius: 16,
      backgroundColor: colors.surface,
    },
    resetText: {
      flex: 1,
      fontSize: 16,
      fontWeight: "600",
      color: colors.primary,
    },
    working: {
      backgroundColor: colors.surface,
      borderRadius: 20,
      paddingHorizontal: 18,
      paddingVertical: 10,
      marginBottom: 14,
    },
    workingRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      paddingVertical: 6,
    },
    workingTotal: {
      marginTop: 4,
      paddingTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    workingLabel: { flex: 1, fontSize: 15, color: colors.textSecondary },
    workingValue: {
      fontSize: 15,
      color: colors.textSecondary,
      fontVariant: ["tabular-nums"],
    },
    workingStrong: { fontSize: 17, fontWeight: "700", color: colors.text },
    note: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.textSecondary,
      paddingHorizontal: 4,
    },
  });
