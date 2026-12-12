import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { showToast } from "../components/Toast";
import { useAuth } from "../hooks/useAuth";
import { useData } from "../contexts/DataContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { cardEntry, cardOwed } from "../services/creditCard";
import { hasEnded, itemKey } from "../services/quickAddRules";
import { removeTransaction, saveTransaction } from "../services/userData";
import { toCents } from "../services/monthSummary";
import { cleanTypedAmount } from "../utils/typedAmount";
import { successFeedback, tapFeedback, warningFeedback } from "../utils/feedback";

/**
 * The credit card row among the bills: pay the card, or put right what is
 * owed from the card's own app. Paying is not spending (the purchases were
 * counted when they were made); it only lowers what is owed.
 */
export const CardScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { user } = useAuth();
  const { formatCurrency, getCurrencySymbol, isCurrencySymbolAfter } =
    useCurrency();
  const { transactions, recurringTransactions, updateTransactionsOptimistically } =
    useData();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const symbolAfter = isCurrencySymbolAfter();

  const owed = useMemo(
    () => cardOwed(transactions, recurringTransactions, new Date()).owed,
    [transactions, recurringTransactions]
  );
  // "pay": what was paid to the card. "set": what is owed now.
  const [mode, setMode] = useState<"pay" | "set">("pay");
  const [amount, setAmount] = useState(owed > 0 ? String(owed) : "");
  const [saving, setSaving] = useState(false);
  const parsed = parseFloat(amount);
  const value = toCents(parsed);
  // Something must be typed: an empty field is not "I owe nothing".
  const canSave =
    !saving &&
    !!user?.uid &&
    Number.isFinite(parsed) &&
    (mode === "set" ? value >= 0 : value > 0);
  // A second tap before the first save is under way does nothing.
  const busy = useRef(false);

  // A bill made by hand for the card would count the same money twice.
  const duplicate = useMemo(
    () =>
      recurringTransactions.find(
        (template: any) =>
          template?.isActive !== false &&
          !hasEnded(template, new Date()) &&
          template?.type === "expense" &&
          (template?.category === "Credit Card" ||
            ["creditcard", "card"].includes(itemKey(template?.name)))
      ),
    [recurringTransactions]
  );

  useLayoutEffect(() => {
    navigation.setOptions({ title: t("home.card_pay_title") });
  }, [navigation, t]);

  const save = async () => {
    if (!canSave || !user?.uid || busy.current) return;
    busy.current = true;
    setSaving(true);
    const entry = cardEntry(mode === "pay" ? "paid" : "set", value, new Date(), user.uid);
    updateTransactionsOptimistically((current) => [...current, entry]);
    try {
      const id = await saveTransaction(entry as any);
      updateTransactionsOptimistically((current) =>
        current.map((item) => (item.id === entry.id ? { ...entry, id } : item))
      );
      successFeedback();
      navigation.goBack();
      if (mode === "pay") {
        const uid = user.uid;
        showToast({
          message: t("home.card_paid_toast", { amount: formatCurrency(value) }),
          actionLabel: t("common.undo"),
          onAction: () => {
            updateTransactionsOptimistically((current) =>
              current.filter((item) => item.id !== id)
            );
            removeTransaction(uid, id).catch(() => {});
          },
        });
      }
    } catch (error) {
      updateTransactionsOptimistically((current) =>
        current.filter((item) => item.id !== entry.id)
      );
      warningFeedback();
      busy.current = false;
      setSaving(false);
      Alert.alert(t("common.error"), t("errors.server_error"));
    }
  };

  return (
    <KeyboardAwareScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
    >
      <Text style={styles.owed}>
        {t("home.card_owed")}: {formatCurrency(owed)}
      </Text>
      <Text style={styles.question}>
        {mode === "pay" ? t("home.card_pay_question") : t("home.card_set_question")}
      </Text>
      <View style={styles.amountCard}>
        <View style={styles.amountRow}>
          {!symbolAfter && <Text style={styles.amountSymbol}>{getCurrencySymbol()}</Text>}
          <View style={styles.amountField}>
            {!amount && (
              <View style={styles.amountPlaceholder} pointerEvents="none">
                <Text style={[styles.amount, { color: colors.textTertiary }]}>0</Text>
              </View>
            )}
            <TextInput
              value={amount}
              onChangeText={(text) => setAmount(cleanTypedAmount(text))}
              keyboardType="decimal-pad"
              autoFocus
              selectTextOnFocus
              accessibilityLabel={
                mode === "pay" ? t("home.card_pay_question") : t("home.card_set_question")
              }
              selectionColor={colors.primary}
              style={[styles.amount, styles.amountInput]}
            />
          </View>
          {symbolAfter && <Text style={styles.amountSymbol}>{getCurrencySymbol()}</Text>}
        </View>
      </View>
      <Text style={styles.note}>
        {mode === "pay" ? t("home.card_pay_note") : t("home.card_set_note")}
      </Text>
      {duplicate && (
        <Text style={[styles.note, { color: colors.warning }]}>
          {t("home.card_duplicate", { name: duplicate.name })}
        </Text>
      )}
      <Pressable
        onPress={save}
        disabled={!canSave}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: colors.buttonPrimary },
          (!canSave || pressed) && { opacity: canSave ? 0.8 : 0.4 },
        ]}
      >
        <Text style={styles.buttonText}>
          {mode === "pay" ? t("home.card_paid_button") : t("home.card_save")}
        </Text>
      </Pressable>
      <Pressable
        onPress={() => {
          tapFeedback();
          const next = mode === "pay" ? "set" : "pay";
          setMode(next);
          setAmount(next === "set" || owed > 0 ? String(owed) : "");
        }}
        accessibilityRole="button"
        style={({ pressed }) => [styles.link, pressed && { opacity: 0.5 }]}
      >
        <Text style={styles.linkText}>
          {mode === "pay" ? t("home.card_set_link") : t("home.card_pay_title")}
        </Text>
      </Pressable>
    </KeyboardAwareScrollView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 20, paddingBottom: 48 },
    owed: { fontSize: 15, fontWeight: "600", color: colors.textSecondary, marginTop: 4 },
    question: { fontSize: 22, fontWeight: "700", color: colors.text, marginTop: 8 },
    amountCard: {
      backgroundColor: colors.surface,
      borderRadius: 20,
      paddingHorizontal: 18,
      paddingVertical: 10,
      marginTop: 18,
      marginBottom: 14,
    },
    amountRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    amountSymbol: { fontSize: 40, fontWeight: "700", color: colors.textTertiary },
    amountField: { flex: 1, height: 60, justifyContent: "center" },
    amountPlaceholder: { position: "absolute", top: 0, bottom: 0, left: 0, justifyContent: "center" },
    amountInput: { height: 60, paddingVertical: 0 },
    amount: { fontSize: 40, fontWeight: "700", color: colors.text, fontVariant: ["tabular-nums"] },
    note: { fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginBottom: 12, paddingHorizontal: 4 },
    button: { minHeight: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", marginTop: 8 },
    buttonText: { fontSize: 17, fontWeight: "600", color: "#ffffff" },
    link: { alignItems: "center", paddingVertical: 16 },
    linkText: { fontSize: 15, fontWeight: "600", color: colors.primary },
  });
