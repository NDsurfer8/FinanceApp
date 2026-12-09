import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { HeaderButton } from "../components/ui/HeaderButton";
import { showToast } from "../components/Toast";
import { useAuth } from "../hooks/useAuth";
import { summarizeMonth } from "../hooks/useMonthData";
import { useSavingsGoal } from "../hooks/useSavingsGoal";
import { useData } from "../contexts/DataContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { removeTransaction, saveTransaction } from "../services/userData";
import { successFeedback, warningFeedback } from "../utils/feedback";

/**
 * For coming back after time away: the user says what they really have left
 * to spend this month, and one entry is added for the difference.
 */
export const CatchUpScreen: React.FC<{ navigation: any }> = ({
  navigation,
}) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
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
  const { base, kept, replaced } = useMemo(() => {
    const now = new Date();
    const inThisMonth = (tx: any) => {
      const date = new Date(tx.date);
      return (
        date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth()
      );
    };
    const old = transactions.filter(
      (tx: any) => tx.isAdjustment && inThisMonth(tx)
    );
    const rest = transactions.filter((tx: any) => !old.includes(tx));
    const { totalIncome, totalExpenses } = summarizeMonth(
      rest,
      recurringTransactions,
      now.getFullYear(),
      now.getMonth()
    );
    // The monthly saving is not spending money, as on the Budget screen.
    const setAside = totalIncome > 0 ? goal : 0;
    return {
      base: totalIncome - totalExpenses - setAside,
      kept: rest,
      replaced: old,
    };
  }, [transactions, recurringTransactions, goal]);

  const target = parseFloat(amount);
  const canSave = amount !== "" && !Number.isNaN(target) && !!user?.uid;

  const save = async () => {
    if (!canSave || !user?.uid) return;
    const uid = user.uid;
    const now = new Date();
    const difference = Math.round((base - target) * 100) / 100;
    const entry =
      difference === 0
        ? null
        : {
            description:
              difference > 0
                ? t("home.catch_up_expense")
                : t("home.catch_up_income"),
            amount: Math.abs(difference),
            category: difference > 0 ? "Other Expenses" : "Other Income",
            type: (difference > 0 ? "expense" : "income") as
              | "income"
              | "expense",
            date: now.getTime(),
            userId: uid,
            isManual: true,
            isAdjustment: true,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };

    // Show the result at once; the writes follow.
    const tempId = `temp-${Date.now()}`;
    updateTransactionsOptimistically(
      entry ? [...kept, { ...entry, id: tempId }] : kept
    );
    successFeedback();
    showToast({ message: t("home.catch_up_done") });
    navigation.goBack();

    try {
      await Promise.all(
        replaced
          .filter((tx: any) => !String(tx.id).startsWith("temp-"))
          .map((tx: any) => removeTransaction(uid, tx.id))
      );
      if (entry) {
        const id = await saveTransaction(entry);
        updateTransactionsOptimistically([...kept, { ...entry, id }]);
      }
    } catch (error) {
      console.error("Error saving catch-up:", error);
      warningFeedback();
      refreshTransactions().catch(() => {});
      Alert.alert(t("common.error"), t("errors.server_error"));
    }
  };

  // Takes the correction back out, returning to what the app works out from
  // the entries alone.
  const reset = async () => {
    if (!user?.uid) return;
    const uid = user.uid;
    updateTransactionsOptimistically(kept);
    successFeedback();
    showToast({ message: t("home.catch_up_done") });
    navigation.goBack();
    try {
      await Promise.all(
        replaced
          .filter((tx: any) => !String(tx.id).startsWith("temp-"))
          .map((tx: any) => removeTransaction(uid, tx.id))
      );
    } catch (error) {
      console.error("Error resetting catch-up:", error);
      warningFeedback();
      refreshTransactions().catch(() => {});
      Alert.alert(t("common.error"), t("errors.server_error"));
    }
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
      <Text style={styles.question}>{t("home.catch_up_question")}</Text>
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
        {t("home.catch_up_note", { left: formatCurrency(base) })}
      </Text>
      {replaced.length > 0 && (
        <Pressable
          onPress={reset}
          accessibilityRole="button"
          style={({ pressed }) => [styles.reset, pressed && { opacity: 0.6 }]}
        >
          <Ionicons name="refresh" size={18} color={colors.primary} />
          <Text style={styles.resetText}>
            {t("home.catch_up_reset", { left: formatCurrency(base) })}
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
