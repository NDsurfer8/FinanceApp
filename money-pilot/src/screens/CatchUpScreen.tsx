import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { HeaderButton } from "../components/ui/HeaderButton";
import { showToast } from "../components/Toast";
import { useAuth } from "../hooks/useAuth";
import { buildCorrection, correctionBase } from "../services/correction";
import { useSavingsGoal } from "../hooks/useSavingsGoal";
import { useData } from "../contexts/DataContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { removeTransaction, saveTransaction } from "../services/userData";
import { atNoon } from "../services/recurring";
import { successFeedback, warningFeedback } from "../utils/feedback";

// Catch-ups are written to the database one at a time, in the order they
// were pressed, even if the screen is closed and reopened in between.
let pending: Promise<void> = Promise.resolve();
// Ids of corrections saved by catch-ups since the list was last seen.
const live = new Set<string>();

/**
 * Putting the budget right without entering every small thing: the user
 * says what they really have, and one correction is saved for the
 * difference. It asks about the figure the Budget card was showing: what is
 * left this month, or, while more pay is still to come, what is in hand
 * until that payday.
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
  const [amount, setAmount] = useState("");
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const symbolAfter = isCurrencySymbolAfter();

  // This month on its own: nothing carried in, earlier corrections set aside
  // (a new one replaces them).
  const base = useMemo(
    () => correctionBase(transactions, recurringTransactions, goal, new Date()),
    [transactions, recurringTransactions, goal]
  );
  const { replaced } = base;
  // The figure being put right. "In hand until payday" only while there is
  // a payday still to come; otherwise the month.
  const hand = route?.params?.basis === "hand" ? base.hand : null;
  const basis = hand ? "hand" : "month";
  const until = hand
    ? new Date(hand.until).toLocaleDateString(i18n.language, {
        month: "short",
        day: "numeric",
      })
    : "";
  const shown = hand ? hand.shown : base.month.shown;
  const calculated = hand ? Math.max(hand.base, 0) : base.month.base;

  const target = parseFloat(amount);
  const canSave = amount !== "" && !Number.isNaN(target) && !!user?.uid;

  // The ids of this month's saved corrections, taken when a button is
  // pressed; the list on screen is updated before the database is.
  const savedCorrections = () =>
    replaced
      .map((tx: any) => String(tx.id))
      .filter((id: string) => !id.startsWith("temp-"));
  const isCorrection = (tx: any) => replaced.includes(tx);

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
    const now = Date.now();
    const entry = buildCorrection({
      basis,
      base,
      target,
      goal,
      uid,
      at: now,
      date: atNoon(now),
      labels: {
        less: t("home.catch_up_expense"),
        more: t("home.catch_up_income"),
      },
    });

    // Show the result at once; the writes follow, one catch-up at a time.
    const tempId = `temp-catchup-${Date.now()}`;
    const toRemove = savedCorrections();
    updateTransactionsOptimistically((current) => [
      ...current.filter((tx) => !isCorrection(tx)),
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
        live.clear();
        await Promise.all(ids.map((id) => removeTransaction(uid, id)));
        updateTransactionsOptimistically((current) =>
          current.filter((tx) => !ids.includes(String(tx.id)))
        );
        if (!entry) return;
        const id = await saveTransaction(entry);
        live.add(id);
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
    const toRemove = savedCorrections();
    updateTransactionsOptimistically((current) =>
      current.filter((tx) => !isCorrection(tx))
    );
    successFeedback();
    showToast({ message: t("home.catch_up_done") });
    navigation.goBack();
    pending = pending
      .then(async () => {
        const ids = [...new Set([...toRemove, ...live])];
        live.clear();
        await Promise.all(ids.map((id) => removeTransaction(uid, id)));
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
      <Text style={styles.question}>
        {hand
          ? t("home.catch_up_question_until", { date: until })
          : t("home.catch_up_question")}
      </Text>
      <View style={styles.amountCard}>
        <View style={styles.amountRow}>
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
              onChangeText={(value) =>
                setAmount(value.replace(",", ".").replace(/[^0-9.]/g, ""))
              }
              keyboardType="decimal-pad"
              autoFocus
              accessibilityLabel={t("home.catch_up_question")}
              selectionColor={colors.primary}
              style={[styles.amount, styles.amountInput]}
            />
          </View>
          {symbolAfter && (
            <Text style={styles.amountSymbol}>{getCurrencySymbol()}</Text>
          )}
        </View>
      </View>
      <Text style={styles.note}>
        {hand
          ? t("home.catch_up_note_until", {
              left: formatCurrency(shown),
              date: until,
            })
          : t("home.catch_up_note", { left: formatCurrency(shown) })}
      </Text>
      {replaced.length > 0 && (
        <Pressable
          onPress={reset}
          accessibilityRole="button"
          style={({ pressed }) => [styles.reset, pressed && { opacity: 0.6 }]}
        >
          <Ionicons name="refresh" size={18} color={colors.primary} />
          <Text style={styles.resetText}>
            {t("home.catch_up_reset", { left: formatCurrency(calculated) })}
          </Text>
        </Pressable>
      )}
    </KeyboardAwareScrollView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 20, paddingBottom: 48 },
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
    note: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.textSecondary,
      paddingHorizontal: 4,
    },
  });
