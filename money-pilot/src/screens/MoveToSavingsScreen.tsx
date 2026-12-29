import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { moneyDigits, roundMoney } from "../utils/money";
import { readTyped, showTyped } from "../utils/amountTyping";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { PressableScale } from "../components/ui/PressableScale";
import { GeekSays } from "../components/GeekSays";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useSavingsJar } from "../hooks/useSavingsJar";
import { showToast } from "../components/Toast";
import { successFeedback } from "../utils/feedback";

/**
 * Money in or out of the savings jar (see useSavingsJar), or a different
 * amount for one already moved. In: the amount starts at what is left today
 * and comes out of what can be spent. Out: back into what can be spent,
 * never more than the jar holds (`max`).
 */
export const MoveToSavingsScreen: React.FC<{ navigation: any; route?: any }> = ({ navigation, route }) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { formatCurrency, getCurrencySymbol, isCurrencySymbolAfter } = useCurrency();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const jar = useSavingsJar();
  const mode: "in" | "out" = route?.params?.mode === "out" ? "out" : "in";
  const editId: string | undefined = route?.params?.editId;
  const max = Number(route?.params?.max);
  // Lowering a move in: not below what has already been taken out of it
  // (the jar never goes below zero).
  const min = Number(route?.params?.min) || 0;
  const start = Number(route?.params?.amount) || 0;
  // A one-tap amount: today's leftover when adding, all of it when taking out.
  const suggest = mode === "out" ? max : Number(route?.params?.suggest) || 0;
  // In the currency's own decimals (none for yen, three for dinars).
  const [typed, setTyped] = useState(start > 0 ? String(roundMoney(start)) : "");
  const amount = parseFloat(typed);
  const tooMuch = mode === "out" && Number.isFinite(max) && amount > max + 0.001;
  const tooLittle = mode === "in" && !!editId && min > 0 && amount < min - 0.001;
  const canMove = typed !== "" && Number.isFinite(amount) && amount > 0 && !tooMuch && !tooLittle;
  // One save per visit: a second tap while the sheet closes does nothing.
  const saved = useRef(false);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: t(editId ? "savings.change_amount" : mode === "out" ? "savings.take_title" : "savings.move_title"),
    });
  }, [navigation, t, editId, mode]);

  const save = () => {
    if (!canMove || saved.current) return;
    saved.current = true;
    const done = editId ? jar.change(editId, amount) : mode === "out" ? jar.takeOut(amount) : jar.moveIn(amount);
    if (!done) {
      saved.current = false;
      return;
    }
    successFeedback();
    showToast({
      message: editId
        ? t("savings.changed_toast")
        : t(mode === "out" ? "savings.taken_toast" : "savings.moved_toast", { amount: formatCurrency(amount) }),
    });
    navigation.goBack();
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <GeekSays
        tip={mode === "out" ? "savings_out" : "savings_in"}
        text={t(mode === "out" ? "savings.take_say" : "savings.move_say")}
        mood={mode === "out" ? "fine" : "rich"}
      />
      <View style={styles.field}>
        {!isCurrencySymbolAfter() && <Text style={styles.symbol}>{getCurrencySymbol()}</Text>}
        <TextInput
          value={showTyped(typed)}
          onChangeText={(value) => setTyped(readTyped(value, typed))}
          placeholder="0"
          placeholderTextColor={colors.textTertiary}
          keyboardType="decimal-pad"
          autoFocus
          accessibilityLabel={t("savings.move_title")}
          selectionColor={colors.primary}
          style={styles.input}
        />
        {isCurrencySymbolAfter() && <Text style={styles.symbol}>{getCurrencySymbol()}</Text>}
      </View>
      {!editId && Number.isFinite(suggest) && suggest > 0 && (
        <PressableScale
          // Rounded down to the currency's decimals: "All of it" is never a
          // hair more than the jar holds.
          onPress={() => {
            const factor = 10 ** moneyDigits();
            setTyped(String(Math.floor(Number((suggest * factor).toFixed(6))) / factor));
          }}
          style={styles.chip}
        >
          <Text style={styles.chipText}>
            {t(mode === "out" ? "savings.all_chip" : "savings.leftover_chip", { amount: formatCurrency(suggest) })}
          </Text>
        </PressableScale>
      )}
      <PressableScale haptic disabled={!canMove} onPress={save} style={[styles.button, !canMove ? { opacity: 0.4 } : {}]}>
        <Text style={styles.buttonText}>
          {t(editId ? "common.save" : mode === "out" ? "savings.take_button" : "savings.move_button")}
        </Text>
      </PressableScale>
      {/* Taking out: never more than the jar holds. */}
      {tooMuch && <Text style={styles.warn}>{t("savings.too_much", { amount: formatCurrency(max) })}</Text>}
      {tooLittle && (
        <Text style={styles.warn}>{t("savings.too_little", { amount: formatCurrency(min) })}</Text>
      )}
    </ScrollView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 40 },
    field: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
      marginTop: 24,
      paddingVertical: 12,
      borderRadius: 22,
      borderWidth: 2,
      borderColor: colors.primary,
      backgroundColor: colors.surfaceSolid,
    },
    symbol: { fontSize: 34, fontWeight: "800", color: colors.textSecondary },
    input: {
      minWidth: 80,
      fontSize: 40,
      fontWeight: "800",
      color: colors.text,
      textAlign: "center",
      fontVariant: ["tabular-nums"],
      paddingVertical: 0,
    },
    button: {
      marginTop: 16,
      backgroundColor: colors.primary,
      borderRadius: 16,
      paddingVertical: 16,
      alignItems: "center",
    },
    buttonText: { fontSize: 17, fontWeight: "700", color: colors.buttonText },
    chip: {
      alignSelf: "center",
      marginTop: 12,
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 16,
      borderWidth: 1.5,
      borderColor: colors.primary,
    },
    chipText: { fontSize: 15, fontWeight: "700", color: colors.primary },
    warn: { fontSize: 14, fontWeight: "600", color: colors.warning, textAlign: "center", marginTop: 10 },
  });
