import React, { useLayoutEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { AnimatedAmount } from "../components/ui/AnimatedAmount";
import { useData } from "../contexts/DataContext";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useSelectedMonth } from "../contexts/SelectedMonthContext";
import { summarizeMonth } from "../hooks/useMonthData";
import { tapFeedback } from "../utils/feedback";

interface YearScreenProps {
  navigation: any;
}

/**
 * The whole year at a glance, one row per month: what comes in, what goes
 * out and what is left. Months ahead are filled in from repeating income and
 * bills, so the year can be planned. Tapping a month opens it.
 */
export const YearScreen: React.FC<YearScreenProps> = ({ navigation }) => {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const { formatCurrency } = useCurrency();
  const { transactions, recurringTransactions } = useData();
  const { selectedMonth, setSelectedMonth } = useSelectedMonth();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [year, setYear] = useState(selectedMonth.getFullYear());
  const now = new Date();

  useLayoutEffect(() => {
    // The year is shown, and changed, in the row at the top of the screen.
    navigation.setOptions({ title: "" });
  }, [navigation]);

  const months = useMemo(
    () =>
      Array.from({ length: 12 }, (_, monthIndex) => {
        const { totalIncome, totalExpenses } = summarizeMonth(
          transactions,
          recurringTransactions,
          year,
          monthIndex
        );
        return {
          monthIndex,
          name: new Date(year, monthIndex, 1).toLocaleDateString(
            i18n.language,
            { month: "long" }
          ),
          moneyIn: totalIncome,
          moneyOut: totalExpenses,
          left: totalIncome - totalExpenses,
        };
      }),
    [transactions, recurringTransactions, year, i18n.language]
  );

  const totalIn = months.reduce((sum, month) => sum + month.moneyIn, 0);
  const totalOut = months.reduce((sum, month) => sum + month.moneyOut, 0);
  const yearLeft = totalIn - totalOut;

  const changeYear = (delta: number) => {
    tapFeedback();
    setYear((value) => value + delta);
  };

  const openMonth = (monthIndex: number) => {
    tapFeedback();
    setSelectedMonth(new Date(year, monthIndex, 1));
    navigation.goBack();
  };

  // Money in is a green arrow up, money out a red arrow down.
  const flow = (
    direction: "in" | "out",
    amount: number,
    textStyle: object,
    iconSize = 14
  ) => (
    <View
      style={styles.flow}
      accessible
      accessibilityLabel={`${t(
        direction === "in" ? "home.money_in" : "home.money_out"
      )} ${formatCurrency(amount)}`}
    >
      <Ionicons
        name={direction === "in" ? "arrow-up" : "arrow-down"}
        size={iconSize}
        color={direction === "in" ? colors.success : colors.error}
      />
      <Text style={textStyle} numberOfLines={1}>
        {formatCurrency(amount)}
      </Text>
    </View>
  );

  const yearButton = (
    icon: "chevron-back" | "chevron-forward",
    delta: number
  ) => (
    <Pressable
      onPress={() => changeYear(delta)}
      hitSlop={8}
      accessibilityRole="button"
      style={({ pressed }) => [styles.yearButton, pressed && { opacity: 0.6 }]}
    >
      <Ionicons name={icon} size={19} color={colors.text} />
    </Pressable>
  );

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Which year: arrows either side of the year itself. Tapping the
          year returns to this year. */}
      <View style={styles.yearRow}>
        {yearButton("chevron-back", -1)}
        <Pressable
          disabled={year === now.getFullYear()}
          onPress={() => {
            tapFeedback();
            setYear(now.getFullYear());
          }}
          style={styles.yearLabel}
        >
          <Text style={styles.yearText}>{year}</Text>
        </Pressable>
        {yearButton("chevron-forward", 1)}
      </View>

      {/* The year as a whole */}
      <View style={styles.summary}>
        <View style={styles.summaryTop}>
          <View style={{ flex: 1, alignItems: "center" }}>
            <Text style={styles.caption}>
              {yearLeft < 0 ? t("home.over_by") : t("home.left_over")}
            </Text>
            <AnimatedAmount
              value={Math.abs(yearLeft)}
              format={formatCurrency}
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[styles.hero, yearLeft < 0 && { color: colors.error }]}
            />
          </View>
        </View>
        <View style={styles.totals}>
          {flow("in", totalIn, styles.total, 18)}
          {flow("out", totalOut, styles.total, 18)}
        </View>
      </View>

      <View style={styles.card}>
        {months.map((month, index) => {
          const isCurrent =
            year === now.getFullYear() && month.monthIndex === now.getMonth();
          const empty = month.moneyIn === 0 && month.moneyOut === 0;
          return (
            <Pressable
              key={month.monthIndex}
              onPress={() => openMonth(month.monthIndex)}
              style={({ pressed }) => [
                styles.row,
                index < months.length - 1 && styles.divider,
                pressed && { opacity: 0.6 },
              ]}
            >
              <View style={{ flex: 1, marginRight: 12 }}>
                <View style={styles.nameRow}>
                  <Text style={styles.name} numberOfLines={1}>
                    {month.name}
                  </Text>
                  {isCurrent && <View style={styles.nowDot} />}
                </View>
                {!empty && (
                  <View style={styles.flows}>
                    {flow("in", month.moneyIn, styles.detail)}
                    {flow("out", month.moneyOut, styles.detail)}
                  </View>
                )}
              </View>
              <Text
                style={[
                  styles.left,
                  empty && { color: colors.textTertiary },
                  month.left < 0 && { color: colors.error },
                ]}
              >
                {empty ? "—" : formatCurrency(month.left)}
              </Text>
              <Ionicons
                name="chevron-forward"
                size={16}
                color={colors.textTertiary}
                style={{ marginLeft: 8 }}
              />
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 16, paddingBottom: 48 },
    summary: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      padding: 18,
      marginBottom: 16,
    },
    summaryTop: { flexDirection: "row", alignItems: "center", gap: 8 },
    yearRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 18,
      marginBottom: 16,
    },
    yearLabel: { minWidth: 110, alignItems: "center" },
    yearText: {
      fontSize: 34,
      fontWeight: "800",
      color: colors.text,
      fontVariant: ["tabular-nums"],
    },
    yearButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
    },
    caption: { fontSize: 13, fontWeight: "500", color: colors.textSecondary },
    hero: {
      fontSize: 38,
      fontWeight: "800",
      color: colors.text,
      marginTop: 2,
      fontVariant: ["tabular-nums"],
    },
    flows: { flexDirection: "row", gap: 14, marginTop: 4 },
    flow: { flexDirection: "row", alignItems: "center", gap: 3 },
    totals: {
      flexDirection: "row",
      justifyContent: "space-around",
      marginTop: 16,
      paddingTop: 14,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    total: {
      fontSize: 18,
      fontWeight: "700",
      color: colors.text,
      fontVariant: ["tabular-nums"],
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      paddingHorizontal: 18,
    },
    row: { flexDirection: "row", alignItems: "center", minHeight: 66 },
    divider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    nameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    name: {
      fontSize: 17,
      fontWeight: "600",
      color: colors.text,
      textTransform: "capitalize",
    },
    nowDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.primary,
    },
    detail: {
      fontSize: 13,
      color: colors.textSecondary,
      fontVariant: ["tabular-nums"],
    },
    left: {
      fontSize: 17,
      fontWeight: "700",
      color: colors.text,
      fontVariant: ["tabular-nums"],
    },
  });
