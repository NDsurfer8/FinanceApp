import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { HeaderButton } from "../components/ui/HeaderButton";
import { SavingsJar } from "../components/ui/SavingsJar";
import { useCarryOverSetting } from "../hooks/useCarryOver";
import { useSavingsGoal } from "../hooks/useSavingsGoal";
import { summarizeMonth } from "../hooks/useMonthData";
import { useData } from "../contexts/DataContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { successFeedback, tapFeedback } from "../utils/feedback";

const SHARES = [0.05, 0.1, 0.2];

/**
 * One number: how much to keep back each month. It is taken out before the
 * daily amount is worked out, so the preview shows what the choice costs
 * per day before it is saved.
 */
export const SavingsGoalScreen: React.FC<{ navigation: any }> = ({
  navigation,
}) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { formatCurrency, getCurrencySymbol, isCurrencySymbolAfter } =
    useCurrency();
  const { transactions, recurringTransactions } = useData();
  const { goal, setGoal } = useSavingsGoal();
  const { carryStart, setCarryStart } = useCarryOverSetting();
  const [amount, setAmount] = useState(goal > 0 ? String(goal) : "");
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const symbolAfter = isCurrencySymbolAfter();

  const { income, left, spentToday, daysLeft } = useMemo(() => {
    const now = new Date();
    const { totalIncome, totalExpenses, expenses } = summarizeMonth(
      transactions,
      recurringTransactions,
      now.getFullYear(),
      now.getMonth()
    );
    const daysInMonth = new Date(
      now.getFullYear(),
      now.getMonth() + 1,
      0
    ).getDate();
    // Today's everyday spending is part of today's amount on the Budget
    // card, so it is added back for the preview to show the same figure.
    const spentToday = expenses
      .filter(
        (tx: any) =>
          !tx.recurringTransactionId &&
          !tx.isAdjustment &&
          new Date(tx.date).getDate() === now.getDate()
      )
      .reduce((sum: number, tx: any) => sum + (Number(tx.amount) || 0), 0);
    return {
      income: totalIncome,
      left: totalIncome - totalExpenses,
      spentToday,
      daysLeft: daysInMonth - now.getDate() + 1,
    };
  }, [transactions, recurringTransactions]);

  const value = parseFloat(amount) || 0;
  const canSave = value !== goal;
  const afterSaving = left - value;

  const save = (next: number) => {
    setGoal(next);
    // Saving towards something means keeping count of it: leftover starts
    // adding up in Savings from this month if it was not already.
    if (next > 0 && carryStart === null) {
      const now = new Date();
      setCarryStart(now.getFullYear() * 12 + now.getMonth());
    }
    successFeedback();
    navigation.goBack();
  };

  const saveRef = useRef(save);
  saveRef.current = save;
  useLayoutEffect(() => {
    navigation.setOptions({
      title: t("home.save_title"),
      headerRight: () => (
        <HeaderButton
          label={t("common.save")}
          disabled={!canSave}
          onPress={() => saveRef.current(value)}
        />
      ),
    });
  }, [navigation, canSave, value, t]);

  return (
    <KeyboardAwareScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
    >
      <View style={styles.top}>
        <SavingsJar
          level={income > 0 ? Math.min(value / (income * 0.3), 1) : value > 0 ? 0.5 : 0}
          color={colors.primary}
          outline={value > 0 ? colors.primary : colors.textTertiary}
          empty={value <= 0}
        />
        <Text style={styles.question}>{t("home.save_question")}</Text>
      </View>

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
              onChangeText={(text) =>
                setAmount(text.replace(",", ".").replace(/[^0-9.]/g, ""))
              }
              keyboardType="decimal-pad"
              accessibilityLabel={t("home.save_question")}
              selectionColor={colors.primary}
              style={[styles.amount, styles.amountInput]}
            />
          </View>
          {symbolAfter && (
            <Text style={styles.amountSymbol}>{getCurrencySymbol()}</Text>
          )}
        </View>
      </View>

      {/* Shares of this month's income, as ready-made amounts. */}
      {income > 0 && (
        <View style={styles.chips}>
          {SHARES.map((share) => {
            const suggestion = Math.round(income * share);
            const selected = value === suggestion;
            return (
              <Pressable
                key={share}
                onPress={() => {
                  tapFeedback();
                  setAmount(String(suggestion));
                }}
                style={[styles.chip, selected && styles.chipSelected]}
              >
                <Text
                  style={[styles.chipAmount, selected && styles.chipTextSelected]}
                >
                  {formatCurrency(suggestion)}
                </Text>
                <Text
                  style={[styles.chipShare, selected && styles.chipTextSelected]}
                >
                  {Math.round(share * 100)}%
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {value > 0 && income > 0 && (
        <Text
          style={[
            styles.note,
            afterSaving < 0 && { color: colors.warning },
          ]}
        >
          {afterSaving < 0
            ? t("home.save_too_much", { left: formatCurrency(Math.max(left, 0)) })
            : t("home.save_preview", {
                perDay: formatCurrency((afterSaving + spentToday) / daysLeft),
              })}
        </Text>
      )}

      {goal > 0 && (
        <Pressable
          onPress={() => save(0)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.stop, pressed && { opacity: 0.6 }]}
        >
          <Ionicons name="close-circle" size={18} color={colors.error} />
          <Text style={styles.stopText}>{t("home.save_stop")}</Text>
        </Pressable>
      )}
    </KeyboardAwareScrollView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 20, paddingBottom: 48 },
    top: { flexDirection: "row", alignItems: "center", gap: 16, marginTop: 8 },
    question: { flex: 1, fontSize: 22, fontWeight: "700", color: colors.text },
    amountCard: {
      backgroundColor: colors.surface,
      borderRadius: 20,
      paddingHorizontal: 18,
      paddingVertical: 10,
      marginTop: 18,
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
    chips: { flexDirection: "row", gap: 10, marginTop: 12 },
    chip: {
      flex: 1,
      alignItems: "center",
      paddingVertical: 12,
      borderRadius: 16,
      backgroundColor: colors.surface,
    },
    chipSelected: { backgroundColor: colors.primary },
    chipAmount: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.text,
      fontVariant: ["tabular-nums"],
    },
    chipShare: { fontSize: 12, fontWeight: "500", color: colors.textSecondary },
    chipTextSelected: { color: colors.buttonText },
    note: {
      fontSize: 15,
      lineHeight: 21,
      color: colors.textSecondary,
      paddingHorizontal: 4,
      marginTop: 16,
    },
    stop: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 56,
      marginTop: 24,
      paddingHorizontal: 18,
      borderRadius: 16,
      backgroundColor: colors.surface,
    },
    stopText: { flex: 1, fontSize: 16, fontWeight: "600", color: colors.error },
  });
