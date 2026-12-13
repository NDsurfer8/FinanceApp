import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { AnimatedAmount } from "../components/ui/AnimatedAmount";
import { PressableScale } from "../components/ui/PressableScale";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useBudgetMonth } from "../hooks/useBudgetMonth";
import { explainToday } from "../services/explainToday";
import { seeThrough } from "../utils/color";
import { successFeedback } from "../utils/feedback";

// How long each step of the reveal waits for the one before it.
const ROW_MS = 140;
const SLICE_MS = 28;
// The slices sit a week to a row.
const PER_ROW = 7;
const GAP = 6;
const SIDE = 20;

/**
 * Shown once, when getting started is done: the first daily number, built
 * up in front of the person. What came in, what the bills and the saving
 * take, what is left, that money cut into one slice a day (each with its
 * amount), and the slice that is today. The lines are the How sheet's
 * (services/explainToday), so they always add up to the number on Today.
 */
export const FirstNumberScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { formatCurrency } = useCurrency();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const b = useBudgetMonth();

  const how = explainToday(b.today, {
    income: b.income,
    expenses: b.expenses,
    setAside: b.setAside,
    behind: b.behind,
  });
  const perDay = b.today ? Math.max(b.today.perDay, 0) : 0;
  const lines = how?.have.lines ?? [];
  const days = Math.min(Math.max(how?.have.days ?? 0, 0), 31);
  const sliceWidth = Math.floor((width - SIDE * 2 - GAP * (PER_ROW - 1)) / PER_ROW);
  // The slices come in after the lines; the number counts up once they are in.
  const slicesFrom = 200 + lines.length * ROW_MS + ROW_MS;
  const numberAt = slicesFrom + days * SLICE_MS + 150;

  const [shown, setShown] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => {
      setShown(perDay);
      successFeedback();
    }, numberAt);
    return () => clearTimeout(timer);
  }, [perDay, numberAt]);

  // Each kind of line with its own icon and color.
  const look = (key: string): { icon: keyof typeof Ionicons.glyphMap; color: string } => {
    switch (key) {
      case "how.received":
      case "how.money_in":
        return { icon: "cash", color: colors.success };
      case "how.to_come":
        return { icon: "time", color: colors.info };
      case "how.in_bank":
        return { icon: "wallet", color: colors.success };
      case "how.carried":
      case "how.balance":
        return { icon: "wallet", color: colors.info };
      case "how.bills":
      case "how.bills_before":
      case "how.bills_left":
        return { icon: "home", color: colors.warning };
      case "how.saving":
        return { icon: "leaf", color: colors.primary };
      default:
        return { icon: "cart", color: colors.error };
    }
  };
  const money = (value: number) =>
    value < 0 ? `−${formatCurrency(-value)}` : formatCurrency(value);
  const now = new Date();

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 24 }]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.caption}>{t("onboarding.title")}</Text>
        <AnimatedAmount
          value={shown}
          format={formatCurrency}
          style={styles.amount}
          numberOfLines={1}
          adjustsFontSizeToFit
        />
        <Text style={styles.intro}>{t("first.intro")}</Text>

        {how && (
          <>
            {/* What there is: each line comes in on its own. */}
            <View style={styles.lines}>
              {lines.map((line, index) => {
                const { icon, color } = look(line.key);
                return (
                  <Animated.View
                    key={line.key}
                    entering={FadeInDown.delay(200 + index * ROW_MS).duration(320)}
                    style={styles.row}
                  >
                    <View style={[styles.icon, { backgroundColor: seeThrough(color, 0.16) }]}>
                      <Ionicons name={icon} size={20} color={color} />
                    </View>
                    <Text style={styles.label} numberOfLines={1}>
                      {t(line.key)}
                    </Text>
                    <Text style={styles.value}>{money(line.amount)}</Text>
                  </Animated.View>
                );
              })}
            </View>

            <Animated.View
              entering={FadeIn.delay(200 + lines.length * ROW_MS).duration(320)}
              style={styles.totalRow}
            >
              <Text style={styles.totalLabel}>
                {how.have.kind === "hand" ? t("how.have_until", { date: b.payday }) : t("how.have_month")}
              </Text>
              <Text style={[styles.totalValue, how.have.total < 0 && { color: colors.warning }]}>
                {money(how.have.total)}
              </Text>
            </Animated.View>

            {/* That money, one slice a day, each with its amount; today's
                is the first. */}
            {days > 0 && (
              <>
                <View style={styles.slices}>
                  {Array.from({ length: days }, (_, index) => {
                    const isToday = index === 0;
                    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + index);
                    return (
                      <Animated.View
                        key={index}
                        entering={FadeInDown.delay(slicesFrom + index * SLICE_MS).duration(260)}
                        style={[
                          styles.slice,
                          {
                            width: sliceWidth,
                            backgroundColor: isToday ? colors.primary : seeThrough(colors.primaryLight, 0.22),
                          },
                        ]}
                      >
                        <Text style={[styles.sliceDay, isToday && { color: colors.buttonText }]}>
                          {date.getDate()}
                        </Text>
                        <Text
                          style={[styles.sliceAmount, isToday && { color: colors.buttonText }]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.6}
                        >
                          {formatCurrency(perDay)}
                        </Text>
                      </Animated.View>
                    );
                  })}
                </View>
                <Animated.View entering={FadeIn.delay(slicesFrom + days * SLICE_MS).duration(300)}>
                  <Text style={styles.note}>
                    {t(how.have.kind === "hand" ? "how.days_until" : "how.days_month", { count: days })}
                  </Text>
                </Animated.View>
              </>
            )}
          </>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        <PressableScale haptic onPress={() => navigation.goBack()} style={styles.button}>
          <Text style={styles.buttonText}>{t("first.start")}</Text>
        </PressableScale>
      </View>
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.backdrop },
    content: { paddingHorizontal: SIDE, paddingBottom: 24 },
    caption: { fontSize: 17, fontWeight: "600", color: colors.textSecondary, textAlign: "center" },
    amount: {
      fontSize: 56,
      fontWeight: "800",
      color: colors.text,
      textAlign: "center",
      fontVariant: ["tabular-nums"],
      marginTop: 4,
    },
    intro: { fontSize: 16, color: colors.textSecondary, textAlign: "center", marginTop: 6 },
    lines: { marginTop: 28 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    icon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
    label: { flex: 1, fontSize: 17, fontWeight: "600", color: colors.text },
    value: { fontSize: 17, fontWeight: "700", color: colors.text, fontVariant: ["tabular-nums"] },
    totalRow: {
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "space-between",
      gap: 12,
      paddingTop: 16,
      paddingBottom: 14,
    },
    totalLabel: { flex: 1, fontSize: 18, fontWeight: "800", color: colors.text },
    totalValue: { fontSize: 20, fontWeight: "800", color: colors.text, fontVariant: ["tabular-nums"] },
    slices: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
    slice: {
      borderRadius: 10,
      paddingVertical: 8,
      paddingHorizontal: 3,
      alignItems: "center",
    },
    sliceDay: { fontSize: 12, fontWeight: "700", color: colors.textSecondary },
    sliceAmount: {
      fontSize: 12,
      fontWeight: "800",
      color: colors.text,
      marginTop: 2,
      fontVariant: ["tabular-nums"],
    },
    note: { fontSize: 14, color: colors.textSecondary, marginTop: 10, textAlign: "center" },
    footer: { paddingHorizontal: SIDE, paddingTop: 12 },
    button: {
      backgroundColor: colors.primary,
      borderRadius: 18,
      paddingVertical: 16,
      alignItems: "center",
    },
    buttonText: { fontSize: 17, fontWeight: "700", color: colors.buttonText },
  });
