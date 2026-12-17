import React, { useLayoutEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { AnimatedAmount } from "../components/ui/AnimatedAmount";
import { useData } from "../contexts/DataContext";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { Card } from "../components/ui/Card";
import { useCurrency } from "../contexts/CurrencyContext";
import { useSelectedMonth } from "../contexts/SelectedMonthContext";
import { useSavingsGoal } from "../hooks/useSavingsGoal";
import { useCarryOverSetting } from "../hooks/useCarryOver";
import { yearSummary } from "../services/yearFigures";
import { tapFeedback } from "../utils/feedback";

interface YearScreenProps {
  navigation: any;
}

const CHART_HEIGHT = 96;

/**
 * The whole year at a glance: a bar for each month showing what was (or will
 * be) left over, and a tile for each month with the figure. Months ahead are
 * filled in from repeating income and bills, so the year can be planned.
 * Tapping a bar or a tile opens that month.
 */
export const YearScreen: React.FC<YearScreenProps> = ({ navigation }) => {
  const { colors, isDark } = useTheme();
  const { t, i18n } = useTranslation();
  const { formatCurrency } = useCurrency();
  const { transactions, recurringTransactions } = useData();
  const { plan } = useSavingsGoal();
  const { selectedMonth, setSelectedMonth } = useSelectedMonth();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [year, setYear] = useState(selectedMonth.getFullYear());
  const now = new Date();

  // Gain and loss are told apart by position (above or below the line)
  // first, and by colour second. This green and red pair stays
  // distinguishable for colour-blind readers in each theme.
  const gainColor = colors.primary;
  const lossColor = isDark ? "#dc2626" : "#b91c1c";

  // The year's figures (README D12, services/yearFigures): a month that
  // has ended shows what came in, what was spent and its result; this
  // month its plan, Left to spend (L), marked "planned"; months ahead their
  // plan. A month nothing was entered in is empty. Moves into savings and
  // card payments are neither in nor out.
  const { carryStart } = useCarryOverSetting();
  const today = new Date();
  const todayKey = today.getFullYear() * 10000 + today.getMonth() * 100 + today.getDate();
  const summary = useMemo(
    () => yearSummary(transactions, recurringTransactions, plan, year, new Date(), carryStart),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, recurringTransactions, plan, year, carryStart, todayKey]
  );
  const months = useMemo(
    () =>
      summary.months.map((month) => {
        const date = new Date(year, month.monthIndex, 1);
        return {
          ...month,
          name: date.toLocaleDateString(i18n.language, { month: "short" }),
          initial: date.toLocaleDateString(i18n.language, { month: "narrow" }).toUpperCase(),
        };
      }),
    [summary, year, i18n.language]
  );

  const totalIn = summary.totalIn;
  const totalOut = summary.totalOut;
  // Each month's own figure, added in whole units: this month without what
  // earlier months hand on, so nothing is counted twice. Exactly 0 reads
  // "Left over", never "Over by $0.00" (MR-46).
  const yearLeft = summary.left;

  // Chart scale: the space above and below the line is shared out in
  // proportion to the best and the worst month.
  const best = Math.max(0, ...months.map((month) => month.left));
  const worst = Math.max(0, ...months.map((month) => -month.left));
  const range = best + worst;
  const upSpace = range > 0 ? (best / range) * CHART_HEIGHT : CHART_HEIGHT;
  const downSpace = CHART_HEIGHT - upSpace;
  const barHeight = (value: number) =>
    range > 0 ? Math.max(3, (Math.abs(value) / range) * CHART_HEIGHT) : 0;

  const isCurrent = (monthIndex: number) =>
    year === now.getFullYear() && monthIndex === now.getMonth();

  const openMonth = (monthIndex: number) => {
    tapFeedback();
    setSelectedMonth(new Date(year, monthIndex, 1));
    navigation.goBack();
  };

  const flow = (direction: "in" | "out", amount: number) => (
    <View
      style={styles.flow}
      accessible
      accessibilityLabel={`${t(
        direction === "in" ? "home.money_in" : "home.money_out"
      )} ${formatCurrency(amount)}`}
    >
      <Ionicons
        name={direction === "in" ? "arrow-up" : "arrow-down"}
        size={16}
        color={direction === "in" ? gainColor : lossColor}
      />
      <Text style={styles.flowText} numberOfLines={1}>
        {formatCurrency(amount)}
      </Text>
    </View>
  );

  // The navigation bar shows a short run of years, level with the back
  // button: the one in view as a filled pill, with last year and next year
  // either side to tap. Tapping the pill returns to this year.
  useLayoutEffect(() => {
    const thisYear = new Date().getFullYear();
    navigation.setOptions({
      headerTitleAlign: "center",
      headerTitle: () => (
        <View style={styles.yearRow}>
          {[year - 1, year, year + 1].map((value) => {
            const selected = value === year;
            return (
              <Pressable
                key={value}
                hitSlop={6}
                disabled={selected && year === thisYear}
                onPress={() => {
                  tapFeedback();
                  setYear(selected ? thisYear : value);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={({ pressed }) => [
                  styles.yearChip,
                  selected && { backgroundColor: colors.primary },
                  pressed && { opacity: 0.6 },
                ]}
              >
                <Text
                  style={[
                    styles.yearChipText,
                    selected && styles.yearChipTextSelected,
                  ]}
                >
                  {value}
                </Text>
                {/* A dot marks the real current year. */}
                {value === thisYear && !selected && (
                  <View style={styles.yearDot} />
                )}
              </Pressable>
            );
          })}
        </View>
      ),
    });
  }, [navigation, year, styles, colors]);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* The year as a whole, and its shape month by month */}
      <Card style={styles.summary}>
        <Text style={styles.caption}>
          {yearLeft < 0 ? t("home.over_by") : t("home.left_over")}
        </Text>
        <AnimatedAmount
          value={Math.abs(yearLeft)}
          format={formatCurrency}
          numberOfLines={1}
          adjustsFontSizeToFit
          style={styles.hero}
        />
        <View style={styles.flows}>
          {flow("in", totalIn)}
          {flow("out", totalOut)}
        </View>

        <View style={styles.chart}>
          {months.map((month) => {
            const current = isCurrent(month.monthIndex);
            return (
              <Pressable
                key={month.monthIndex}
                onPress={() => openMonth(month.monthIndex)}
                accessibilityRole="button"
                accessibilityLabel={`${month.name} ${formatCurrency(
                  month.left
                )}${month.when === "now" ? ` ${t("spent.planned")}` : ""}`}
                style={({ pressed }) => [
                  styles.column,
                  pressed && { opacity: 0.5 },
                ]}
              >
                <View style={{ height: upSpace, justifyContent: "flex-end" }}>
                  {month.left > 0 && (
                    <View
                      style={[
                        styles.bar,
                        styles.barUp,
                        {
                          height: barHeight(month.left),
                          backgroundColor: gainColor,
                        },
                      ]}
                    />
                  )}
                </View>
                <View style={styles.baseline} />
                <View style={{ height: downSpace }}>
                  {month.left < 0 && (
                    <View
                      style={[
                        styles.bar,
                        styles.barDown,
                        {
                          height: barHeight(month.left),
                          backgroundColor: lossColor,
                        },
                      ]}
                    />
                  )}
                </View>
                <Text
                  style={[
                    styles.columnLabel,
                    current && { color: colors.text, fontWeight: "800" },
                  ]}
                >
                  {month.initial}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      {/* Every month, three across */}
      <View style={styles.grid}>
        {months.map((month) => {
          const current = isCurrent(month.monthIndex);
          const over = month.left < 0;
          return (
            <Pressable
              key={month.monthIndex}
              onPress={() => openMonth(month.monthIndex)}
              style={({ pressed }) => [
                styles.tile,
                current && { borderColor: colors.primary },
                pressed && { opacity: 0.6 },
              ]}
            >
              <View style={styles.tileTop}>
                <Text style={styles.tileName} numberOfLines={1}>
                  {month.name}
                </Text>
                {current && <View style={styles.nowDot} />}
              </View>
              {/* This month's figure is its plan, not a result yet (D12). */}
              {month.when === "now" && (
                <Text style={styles.tilePlanned} numberOfLines={1}>
                  {t("spent.planned")}
                </Text>
              )}
              {month.empty ? (
                <Text style={[styles.tileAmount, styles.tileEmpty]}>—</Text>
              ) : (
                <View style={styles.tileAmountRow}>
                  {over && (
                    <Ionicons name="arrow-down" size={14} color={lossColor} />
                  )}
                  <Text
                    style={styles.tileAmount}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {formatCurrency(Math.abs(month.left))}
                  </Text>
                </View>
              )}
              {/* How much of the month's money is used up. */}
              <View style={styles.meter}>
                {!month.empty && (
                  <View
                    style={[
                      styles.meterFill,
                      {
                        width: `${
                          over || month.moneyIn <= 0
                            ? 100
                            : Math.min(
                                100,
                                (month.moneyOut / month.moneyIn) * 100
                              )
                        }%`,
                        backgroundColor: over ? lossColor : gainColor,
                      },
                    ]}
                  />
                )}
              </View>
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
    yearRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
    },
    yearChip: {
      alignItems: "center",
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 16,
    },
    yearChipText: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.textTertiary,
      fontVariant: ["tabular-nums"],
    },
    yearChipTextSelected: {
      fontSize: 17,
      fontWeight: "800",
      color: colors.buttonText,
    },
    yearDot: {
      position: "absolute",
      bottom: 0,
      width: 4,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.primary,
    },
    summary: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      padding: 18,
      marginBottom: 12,
    },
    caption: { fontSize: 13, fontWeight: "500", color: colors.textSecondary },
    hero: {
      fontSize: 34,
      fontWeight: "800",
      color: colors.text,
      marginTop: 2,
      fontVariant: ["tabular-nums"],
    },
    flows: { flexDirection: "row", gap: 18, marginTop: 6 },
    flow: { flexDirection: "row", alignItems: "center", gap: 4 },
    flowText: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.textSecondary,
      fontVariant: ["tabular-nums"],
    },
    chart: { flexDirection: "row", gap: 2, marginTop: 20 },
    column: { flex: 1, alignItems: "stretch" },
    bar: { marginHorizontal: 3 },
    barUp: { borderTopLeftRadius: 4, borderTopRightRadius: 4 },
    barDown: { borderBottomLeftRadius: 4, borderBottomRightRadius: 4 },
    baseline: { height: 1, backgroundColor: colors.border },
    columnLabel: {
      fontSize: 12,
      fontWeight: "600",
      color: colors.textTertiary,
      textAlign: "center",
      marginTop: 6,
    },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
    tile: {
      flexBasis: "30%",
      flexGrow: 1,
      backgroundColor: colors.surface,
      borderRadius: 16,
      padding: 14,
      borderWidth: 2,
      borderColor: "transparent",
    },
    tileTop: { flexDirection: "row", alignItems: "center", gap: 6 },
    tileName: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.textSecondary,
      textTransform: "capitalize",
    },
    nowDot: {
      width: 7,
      height: 7,
      borderRadius: 4,
      backgroundColor: colors.primary,
    },
    tileAmountRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 2,
      marginTop: 6,
    },
    tileAmount: {
      flexShrink: 1,
      fontSize: 17,
      fontWeight: "700",
      color: colors.text,
      fontVariant: ["tabular-nums"],
    },
    tileEmpty: { color: colors.textTertiary, marginTop: 6 },
    tilePlanned: { fontSize: 12, fontWeight: "600", color: colors.textTertiary, marginTop: 2 },
    meter: {
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.surfaceSecondary,
      overflow: "hidden",
      marginTop: 10,
    },
    meterFill: { height: 4, borderRadius: 2 },
  });
