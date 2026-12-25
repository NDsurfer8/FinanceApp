import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { readTyped, showTyped } from "../utils/amountTyping";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { HeaderButton } from "../components/ui/HeaderButton";
import { SavingsJar } from "../components/ui/SavingsJar";
import { useCarryInto } from "../hooks/useCarryOver";
import { useSavingsGoal } from "../hooks/useSavingsGoal";
import { summarizeMonth } from "../hooks/useMonthData";
import { monthFigures, toCents } from "../services/monthSummary";
import { leftBeforeSaving } from "../services/planFigures";
import { monthIndexOf } from "../services/savingsPlan";
import { useData } from "../contexts/DataContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { successFeedback, tapFeedback } from "../utils/feedback";

const SHARES = [0.05, 0.1, 0.2];

/**
 * One number: how much to keep back each month. It is taken out before the
 * daily amount is worked out, so the preview shows what the choice costs
 * per day before it is saved. It is changed from the month the Budget
 * screen was showing on (this month at the earliest); months before keep
 * what they had.
 */
export const SavingsGoalScreen: React.FC<{ navigation: any; route?: any }> = ({
  navigation,
  route,
}) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { formatCurrency, getCurrencySymbol, isCurrencySymbolAfter } =
    useCurrency();
  const { transactions, recurringTransactions } = useData();
  const { goalIn, setGoal } = useSavingsGoal();
  const thisMonth = monthIndexOf(new Date());
  const month = Math.max(Number(route?.params?.month) || thisMonth, thisMonth);
  const monthDate = useMemo(
    () => new Date(Math.floor(month / 12), month % 12, 1),
    [month]
  );
  const isThisMonth = month === thisMonth;
  const goal = goalIn(monthDate);
  const [amount, setAmount] = useState(goal > 0 ? String(goal) : "");
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // Money from earlier months, as the Budget card counts it.
  const carriedNow = useCarryInto(new Date());
  const symbolAfter = isCurrencySymbolAfter();

  // What the month has left for spending and saving together. This month:
  // L before the saving, with what earlier months hand on (Behind or
  // rollover), to the currency's unit, as Today counts it (README §4.1,
  // MR-63). A month ahead: its plan.
  const { income, left } = useMemo(() => {
    // This month as Today reads it now (round 4: overdue income in no total).
    const { totalIncome, totalExpenses } = summarizeMonth(
      transactions,
      recurringTransactions,
      monthDate.getFullYear(),
      monthDate.getMonth(),
      isThisMonth ? { now: new Date() } : {}
    );
    return {
      income: totalIncome,
      left: isThisMonth
        ? leftBeforeSaving(transactions, recurringTransactions, monthDate, new Date(), carriedNow)
        : toCents(totalIncome - totalExpenses),
    };
  }, [transactions, recurringTransactions, monthDate, isThisMonth, carriedNow]);

  const value = parseFloat(amount) || 0;
  const canSave = value !== goal;
  const afterSaving = toCents(left - value);
  // This month: today's amount with this saving, worked out exactly as the
  // Budget card does, so the preview and the card show the same figure. A
  // month ahead: what it leaves for each of its days.
  const perDay = useMemo(() => {
    if (value <= 0 || afterSaving < 0) return 0;
    if (!isThisMonth) {
      const days = new Date(
        monthDate.getFullYear(),
        monthDate.getMonth() + 1,
        0
      ).getDate();
      return toCents(afterSaving / days);
    }
    const { today } = monthFigures(
      transactions,
      recurringTransactions,
      value,
      new Date(),
      carriedNow
    );
    return today ? today.perDay : 0;
  }, [transactions, recurringTransactions, value, afterSaving, isThisMonth, monthDate, carriedNow]);

  const save = (next: number) => {
    setGoal(next, monthDate).catch((error) =>
      console.error("Error saving the monthly saving:", error)
    );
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
              value={showTyped(amount)}
              onChangeText={(text) => setAmount(readTyped(text, amount))}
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
            : t(isThisMonth ? "home.save_preview" : "home.save_preview_month", {
                perDay: formatCurrency(perDay),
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
      borderRadius: 22,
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
