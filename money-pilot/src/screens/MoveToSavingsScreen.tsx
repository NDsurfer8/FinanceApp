import React, { useLayoutEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { PressableScale } from "../components/ui/PressableScale";
import { GeekSays } from "../components/GeekSays";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useMoveToSavings } from "../hooks/useMoveToSavings";
import { showToast } from "../components/Toast";
import { successFeedback } from "../utils/feedback";
import { cleanTypedAmount } from "../utils/typedAmount";

/**
 * Moving what is left today into the savings jar, as one tap from Today:
 * the amount starts at what is left (it can be changed), and moving it takes
 * it out of what can be spent (see useMoveToSavings).
 */
export const MoveToSavingsScreen: React.FC<{ navigation: any; route?: any }> = ({ navigation, route }) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { formatCurrency, getCurrencySymbol, isCurrencySymbolAfter } = useCurrency();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const move = useMoveToSavings();
  const left = Number(route?.params?.amount) || 0;
  const [typed, setTyped] = useState(left > 0 ? String(Math.round(left * 100) / 100) : "");
  const amount = parseFloat(typed);
  const canMove = typed !== "" && Number.isFinite(amount) && amount > 0;

  useLayoutEffect(() => {
    navigation.setOptions({ title: t("savings.move_title") });
  }, [navigation, t]);

  const save = () => {
    if (!canMove || !move(amount)) return;
    successFeedback();
    showToast({ message: t("savings.moved_toast", { amount: formatCurrency(amount) }) });
    navigation.goBack();
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <GeekSays text={t("savings.move_say")} mood="rich" />
      <View style={styles.field}>
        {!isCurrencySymbolAfter() && <Text style={styles.symbol}>{getCurrencySymbol()}</Text>}
        <TextInput
          value={typed}
          onChangeText={(value) => setTyped(cleanTypedAmount(value))}
          placeholder="0"
          placeholderTextColor={colors.textTertiary}
          keyboardType="decimal-pad"
          autoFocus
          returnKeyType="done"
          onSubmitEditing={save}
          accessibilityLabel={t("savings.move_title")}
          selectionColor={colors.primary}
          style={styles.input}
        />
        {isCurrencySymbolAfter() && <Text style={styles.symbol}>{getCurrencySymbol()}</Text>}
      </View>
      <PressableScale haptic disabled={!canMove} onPress={save} style={[styles.button, !canMove ? { opacity: 0.4 } : {}]}>
        <Text style={styles.buttonText}>{t("savings.move_button")}</Text>
      </PressableScale>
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
  });
