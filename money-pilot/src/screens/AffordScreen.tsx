import React, { useLayoutEffect, useMemo, useState } from "react";
import { readTyped, showTyped } from "../utils/amountTyping";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { useData } from "../contexts/DataContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useSavingsGoal } from "../hooks/useSavingsGoal";
import { useCarryInto } from "../hooks/useCarryOver";
import { affordCheck } from "../services/afford";
import { tapFeedback } from "../utils/feedback";

/**
 * "Can I afford it?": type a price and see, as it is typed, what it would
 * do to today and to the days after. Worked out by the same sums as the
 * Budget card. Nothing is saved unless "Add it as spent" is pressed.
 */
export const AffordScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { formatCurrency, getCurrencySymbol, isCurrencySymbolAfter } =
    useCurrency();
  const { transactions, recurringTransactions } = useData();
  const { plan } = useSavingsGoal();
  // Money from earlier months, as the Budget card counts it.
  const carriedNow = useCarryInto(new Date());
  const [amount, setAmount] = useState("");
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const symbolAfter = isCurrencySymbolAfter();

  useLayoutEffect(() => {
    navigation.setOptions({ title: t("home.afford_title") });
  }, [navigation, t]);

  const price = parseFloat(amount);
  const answer = useMemo(
    () =>
      price > 0
        ? affordCheck(
            transactions,
            recurringTransactions,
            plan,
            new Date(),
            price,
            carriedNow
          )
        : null,
    [transactions, recurringTransactions, plan, price, carriedNow]
  );

  const fits = answer && answer.kind !== "no";
  const tone = !answer
    ? colors.textTertiary
    : answer.kind === "today"
    ? colors.success
    : answer.kind === "spread"
    ? colors.primary
    : colors.warning;

  return (
    <KeyboardAwareScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
    >
      <Text style={styles.question}>{t("home.afford_question")}</Text>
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
              onChangeText={(value) => setAmount(readTyped(value, amount))}
              keyboardType="decimal-pad"
              autoFocus
              accessibilityLabel={t("home.afford_question")}
              selectionColor={colors.primary}
              style={[styles.amount, styles.amountInput]}
            />
          </View>
          {symbolAfter && (
            <Text style={styles.amountSymbol}>{getCurrencySymbol()}</Text>
          )}
        </View>
      </View>

      {/* The answer, as the price is typed: a word first, then what it
          does to the days ahead. */}
      {answer && (
        <View style={styles.answer} accessibilityLiveRegion="polite">
          <View style={styles.answerTop}>
            <Ionicons
              name={fits ? "checkmark-circle" : "alert-circle"}
              size={28}
              color={tone}
            />
            <Text style={[styles.answerTitle, { color: tone }]}>
              {answer.kind === "today"
                ? t("home.afford_yes")
                : answer.kind === "spread"
                ? t("home.afford_spread")
                : t("home.afford_no")}
            </Text>
          </View>
          <Text style={styles.answerDetail}>
            {answer.kind === "today"
              ? t("home.afford_yes_detail", {
                  left: formatCurrency(answer.leftToday),
                })
              : answer.kind === "spread"
              ? answer.after !== null && answer.before !== null
                ? t("home.afford_spread_detail", {
                    after: formatCurrency(answer.after),
                    before: formatCurrency(answer.before),
                  })
                : ""
              : answer.most > 0
              ? t("home.afford_no_detail", { most: formatCurrency(answer.most) })
              : t("home.afford_no_nothing")}
          </Text>
          {fits && (
            <Pressable
              onPress={() => {
                tapFeedback();
                navigation.replace("AddTransaction", {
                  type: "expense",
                  amount: String(price),
                });
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.add,
                { backgroundColor: colors.buttonPrimary },
                pressed && { opacity: 0.8 },
              ]}
            >
              <Text style={styles.addText}>{t("home.afford_add")}</Text>
            </Pressable>
          )}
        </View>
      )}
      <Text style={styles.note}>{t("home.afford_note")}</Text>
    </KeyboardAwareScrollView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 20, paddingBottom: 48 },
    question: { fontSize: 22, fontWeight: "700", color: colors.text, marginTop: 8 },
    amountCard: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      paddingHorizontal: 18,
      paddingVertical: 10,
      marginTop: 18,
      marginBottom: 14,
    },
    amountRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    amountSymbol: { fontSize: 40, fontWeight: "700", color: colors.textTertiary },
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
    answer: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      padding: 18,
      gap: 8,
    },
    answerTop: { flexDirection: "row", alignItems: "center", gap: 10 },
    answerTitle: { flex: 1, fontSize: 20, fontWeight: "700" },
    answerDetail: { fontSize: 16, lineHeight: 22, color: colors.textSecondary },
    add: {
      marginTop: 8,
      minHeight: 50,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
    },
    addText: { fontSize: 17, fontWeight: "600", color: "#ffffff" },
    note: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.textTertiary,
      marginTop: 14,
      paddingHorizontal: 4,
    },
  });
