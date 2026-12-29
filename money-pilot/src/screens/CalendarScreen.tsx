import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated, { SlideInLeft, SlideInRight } from "react-native-reanimated";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { HeaderButton } from "../components/ui/HeaderButton";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { useData } from "../contexts/DataContext";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useSelectedMonth } from "../contexts/SelectedMonthContext";
import { useSavingsGoal } from "../hooks/useSavingsGoal";
import { useCarryOverSetting } from "../hooks/useCarryOver";
import { useToday } from "../hooks/useToday";
import { dayWon, monthDays, MonthDay, startedOn } from "../services/monthDays";
import { isRefund, toCents } from "../services/monthSummary";
import { formatMoneyShort } from "../utils/money";
import { categoryLabel } from "../utils/categories";
import { tapFeedback } from "../utils/feedback";

/** A day's short state, as monthDays gives it (see monthSummary.readingOn). */
type ShortDay = { short?: number; until?: number | null };

// Where weeks start: Monday in most of Europe and in China, Sunday for the
// app's other languages.
const MONDAY_FIRST = new Set(["es", "fr", "de", "ru", "zh"]);

/**
 * The month as a money calendar: each day that has gone by shows what was
 * spent against the amount there was for it, and days ahead show the bills
 * and pay that fall on them. Tapping a day shows what happened on it.
 * The figures come from the same place as the week strip on the Budget
 * card (services/monthDays), so the two always agree.
 */
export const CalendarScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const { formatCurrency, selectedCurrency } = useCurrency();
  const { transactions, recurringTransactions } = useData();
  const { plan } = useSavingsGoal();
  const { carryStart } = useCarryOverSetting();
  const { selectedMonth, setSelectedMonth } = useSelectedMonth();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const year = selectedMonth.getFullYear();
  const monthIndex = selectedMonth.getMonth();
  const todayKey = useToday();
  const days = useMemo(
    () =>
      monthDays(
        { transactions, recurringTransactions, plan, carryStart, now: new Date() },
        year,
        monthIndex
      ),
    // The currency too: amounts are rounded to its decimals.
    // The day too: past, today and days ahead move at midnight.
    [transactions, recurringTransactions, plan, carryStart, year, monthIndex, selectedCurrency, todayKey]
  );

  // Today when this month is on screen, otherwise its first day.
  const now = new Date();
  const isThisMonth = now.getFullYear() === year && now.getMonth() === monthIndex;
  const [picked, setPicked] = useState<number | null>(null);
  const pickedDay =
    days.find((day) => day.day === picked) ??
    days.find((day) => (isThisMonth ? day.when === "today" : day.day === 1)) ??
    days[0];

  // The month is the title ("December"; with its year in another year), so
  // the screen has one heading. Away from this month, Today goes back.
  const written = new Date(year, monthIndex, 1).toLocaleDateString(
    i18n.language,
    year === now.getFullYear() ? { month: "long" } : { month: "long", year: "numeric" }
  );
  const title = written.charAt(0).toUpperCase() + written.slice(1);
  useLayoutEffect(() => {
    navigation.setOptions({
      title,
      headerRight: isThisMonth
        ? undefined
        : () => (
            <HeaderButton
              label={t("home.today")}
              onPress={() => {
                tapFeedback();
                setPicked(null);
                setForward(new Date() > new Date(year, monthIndex, 1));
                setSelectedMonth(new Date());
              }}
            />
          ),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, title, isThisMonth, year, monthIndex]);

  // Which way the month moved, so the new one slides in from that side.
  const [forward, setForward] = useState(true);
  const move = (delta: number) => {
    tapFeedback();
    setPicked(null);
    setForward(delta > 0);
    setSelectedMonth(new Date(year, monthIndex + delta, 1));
  };
  // Swiping the calendar sideways changes the month, as in Calendar.
  const moveRef = useRef(move);
  moveRef.current = move;
  const swipe = useRef(0);
  const panConfig = useMemo(
    () => ({
      runOnJS: true,
      activeOffsetX: [-20, 20] as [number, number],
      failOffsetY: [-15, 15] as [number, number],
      onUpdate: (event: { translationX: number }) => {
        swipe.current = event.translationX;
      },
      onFinalize: () => {
        const moved = swipe.current;
        swipe.current = 0;
        if (Math.abs(moved) > 50) moveRef.current(moved < 0 ? 1 : -1);
      },
    }),
    []
  );
  const pan = usePanGesture(panConfig);
  // VoiceOver and TalkBack users cannot swipe the grid: arrows for them.
  const [screenReader, setScreenReader] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isScreenReaderEnabled().then(setScreenReader).catch(() => {});
    const sub = AccessibilityInfo.addEventListener("screenReaderChanged", setScreenReader);
    return () => sub.remove();
  }, []);

  // The grid: blank cells before the 1st, so each day sits under its
  // weekday.
  const mondayFirst = MONDAY_FIRST.has(i18n.language.slice(0, 2));
  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const blanks = mondayFirst ? (firstWeekday + 6) % 7 : firstWeekday;
  const cells: (MonthDay | null)[] = [...Array(blanks).fill(null), ...days];
  while (cells.length % 7 !== 0) cells.push(null);
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    new Date(2026, 1, (mondayFirst ? 2 : 1) + index) // Feb 1, 2026 is a Sunday
      .toLocaleDateString(i18n.language, { weekday: "narrow" })
  );

  // Days before the budget began are not part of the score.
  const began = useMemo(
    () => startedOn({ transactions, recurringTransactions, plan, carryStart, now: new Date() }),
    [transactions, recurringTransactions, plan, carryStart]
  );
  const counts = (day: MonthDay) => began !== null && day.date >= began;
  const over = (day: MonthDay) =>
    day.allowance !== null && toCents(day.spent) > toCents(day.allowance);
  const signedShort = (value: number) =>
    toCents(value) < 0 ? `−${formatMoneyShort(-value)}` : `+${formatMoneyShort(value)}`;
  const signed = (value: number) =>
    toCents(value) < 0 ? `−${formatCurrency(-value)}` : `+${formatCurrency(value)}`;
  // Short before payday that day: the cell says what Today said, "short X
  // until <payday>", never allowance less spending (README §4.2, MR-60).
  const shortOf = (day: MonthDay) =>
    counts(day) ? Math.max(toCents(Number((day as ShortDay).short) || 0), 0) : 0;
  const untilOf = (day: MonthDay) => {
    const until = Number((day as ShortDay).until) || 0;
    return until > 0
      ? new Date(until).toLocaleDateString(i18n.language, { month: "short", day: "numeric" })
      : "";
  };

  const cell = (day: MonthDay | null, index: number) => {
    if (!day) return <View key={`blank-${index}`} style={styles.cell} />;
    const selected = day.day === pickedDay.day;
    const billDue = day.bills.some((item) => !item.paid);
    const billPaid = day.bills.length > 0 && !billDue;
    const payday = day.income.length > 0;
    // What the day left: rolled on to the next day (+) or overspent (−).
    // Days before the budget began show only the date: nothing was being
    // kept then, so there is nothing to score.
    const short = shortOf(day);
    const leftover = short > 0 ? -short : counts(day) ? day.leftover : null;
    return (
      <Pressable
        key={day.day}
        onPress={() => {
          tapFeedback();
          setPicked(day.day);
        }}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={new Date(day.date).toLocaleDateString(i18n.language, {
          weekday: "long",
          month: "long",
          day: "numeric",
        })}
        style={[
          styles.cell,
          styles.day,
          day.when !== "future" && { backgroundColor: colors.surface },
          // The scoreboard: a day that went over is amber; a day kept
          // within its amount lights up (today only once it is over).
          day.when === "past" && counts(day) && dayWon(day) && { backgroundColor: colors.successLight },
          day.when !== "future" && (over(day) || short > 0) && { backgroundColor: colors.warningLight },
          day.when === "today" && { borderColor: colors.primary },
          selected && { backgroundColor: colors.primary, borderColor: colors.primary },
        ]}
      >
        <Text style={[styles.dayNumber, selected && styles.onPrimary]}>{day.day}</Text>
        {leftover !== null ? (
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[
              styles.daySpent,
              { color: leftover < 0 ? colors.warning : colors.primary },
              selected && styles.onPrimary,
            ]}
          >
            {signedShort(leftover)}
          </Text>
        ) : (
          <View style={styles.daySpacer} />
        )}
        <View style={styles.dots}>
          {billDue && <View style={[styles.dot, { backgroundColor: colors.error }]} />}
          {billPaid && <View style={[styles.dot, { backgroundColor: colors.textTertiary }]} />}
          {payday && <View style={[styles.dot, { backgroundColor: colors.success }]} />}
        </View>
      </Pressable>
    );
  };

  const name = (entry: any) =>
    String(entry.description || entry.name || "").trim() ||
    categoryLabel(entry.category || "", t);
  const line = (key: string, label: string, value: string, tone?: string) => (
    <View key={key} style={styles.line}>
      <Text style={styles.lineLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[styles.lineValue, tone ? { color: tone } : null]}>{value}</Text>
    </View>
  );

  // The day picked has figures once the budget had begun and the day has come.
  const figures = counts(pickedDay) && pickedDay.allowance !== null;
  const carriedIn = Math.max(toCents(pickedDay.rolledOver), 0);
  // Short that day: nothing to share out, only how short until payday.
  const pickedShort = shortOf(pickedDay);

  const legend = [
    { color: colors.error, label: t("calendar.bill_due") },
    { color: colors.textTertiary, label: t("calendar.bill_paid") },
    { color: colors.success, label: t("calendar.payday") },
  ];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      {/* Only with a screen reader (the grid is swiped otherwise). */}
      {screenReader && (
      <View style={styles.header}>
        <Pressable
          onPress={() => move(-1)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t("calendar.previous")}
          style={({ pressed }) => [styles.arrow, pressed && { opacity: 0.5 }]}
        >
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </Pressable>
        <Text style={styles.monthTitle}>{title}</Text>
        <Pressable
          onPress={() => move(1)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t("calendar.next")}
          style={({ pressed }) => [styles.arrow, pressed && { opacity: 0.5 }]}
        >
          <Ionicons name="chevron-forward" size={20} color={colors.text} />
        </Pressable>
      </View>
      )}

      <GestureDetector gesture={pan}>
        <Animated.View
          key={year * 12 + monthIndex}
          entering={(forward ? SlideInRight : SlideInLeft).duration(220)}
        >
      <View style={styles.week}>
        {weekdays.map((letter, index) => (
          <Text key={index} style={[styles.cell, styles.weekday]}>
            {letter.toUpperCase()}
          </Text>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, row) => (
        <View key={row} style={styles.week}>
          {cells.slice(row * 7, row * 7 + 7).map((day, index) => cell(day, row * 7 + index))}
        </View>
      ))}
        </Animated.View>
      </GestureDetector>

      <View style={styles.legend}>
        {legend.map((item) => (
          <View key={item.label} style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: item.color }]} />
            <Text style={styles.legendText}>{item.label}</Text>
          </View>
        ))}
      </View>

      {/* The day picked: what was spent against its amount, and what
          happened or is due on it. */}
      <View style={styles.detail}>
        <Text style={styles.detailTitle}>
          {new Date(pickedDay.date).toLocaleDateString(i18n.language, {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </Text>
        {/* How the day's amount is made up, to the cent as shown: its own
            share, plus what earlier days left. */}
        {figures &&
          pickedShort === 0 &&
          line(
            "share",
            t("calendar.share"),
            formatCurrency(toCents(pickedDay.allowance!) - carriedIn)
          )}
        {figures &&
          pickedShort === 0 &&
          carriedIn > 0 &&
          line("from", t("calendar.from_before"), signed(carriedIn))}
        {figures &&
          pickedShort === 0 &&
          line(
            "spent",
            t("calendar.spent"),
            t("calendar.spent_of", {
              spent: formatCurrency(pickedDay.spent),
              perDay: formatCurrency(pickedDay.allowance ?? 0),
            }),
            over(pickedDay) ? colors.warning : undefined
          )}
        {figures &&
          pickedShort > 0 &&
          line(
            "short",
            t("home.short_until", { date: untilOf(pickedDay) }),
            `−${formatCurrency(pickedShort)}`,
            colors.warning
          )}
        {figures &&
          pickedShort === 0 &&
          pickedDay.leftover !== null &&
          line(
            "leftover",
            pickedDay.leftover < 0
              ? t("calendar.over_ahead")
              : pickedDay.when === "today"
              ? t("calendar.left_today")
              : t("calendar.rolls_on"),
            signed(pickedDay.leftover),
            pickedDay.leftover < 0 ? colors.warning : colors.primary
          )}
        {pickedDay.entries.map((entry) =>
          line(
            String(entry.id),
            name(entry),
            entry.type === "income"
              ? `+${formatCurrency(Number(entry.amount) || 0)}`
              : `−${formatCurrency(Number(entry.amount) || 0)}`,
            entry.type === "income" && !isRefund(entry) ? colors.success : undefined
          )
        )}
        {pickedDay.bills.map(({ bill, paid }) =>
          line(
            String(bill.id),
            `${name(bill)} · ${paid ? t("home.paid") : t("calendar.bill_due")}`,
            `−${formatCurrency(Number(bill.amount) || 0)}`,
            paid ? undefined : colors.error
          )
        )}
        {pickedDay.income.map(({ entry, expected }) =>
          line(
            String(entry.id),
            `${name(entry)} · ${expected ? t("calendar.expected") : t("calendar.received")}`,
            `+${formatCurrency(Number(entry.amount) || 0)}`,
            colors.success
          )
        )}
        {pickedDay.entries.length === 0 &&
          pickedDay.bills.length === 0 &&
          pickedDay.income.length === 0 && (
            <Text style={styles.empty}>{t("calendar.nothing")}</Text>
          )}
      </View>
    </ScrollView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 16, paddingBottom: 48 },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 12,
    },
    arrow: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
    },
    monthTitle: {
      fontSize: 20,
      fontWeight: "800",
      color: colors.text,
      textTransform: "capitalize",
    },
    week: { flexDirection: "row", gap: 6, marginBottom: 6 },
    cell: { flex: 1 },
    weekday: {
      textAlign: "center",
      fontSize: 12,
      fontWeight: "700",
      color: colors.textTertiary,
    },
    day: {
      minHeight: 58,
      borderRadius: 16,
      borderWidth: 2,
      borderColor: "transparent",
      alignItems: "center",
      paddingTop: 5,
      paddingHorizontal: 2,
    },
    dayNumber: { fontSize: 15, fontWeight: "700", color: colors.text },
    daySpent: { fontSize: 12, fontWeight: "700", marginTop: 1, fontVariant: ["tabular-nums"] },
    daySpacer: { height: 15 },
    onPrimary: { color: colors.buttonText },
    dots: { flexDirection: "row", gap: 3, marginTop: 3, height: 6 },
    dot: { width: 6, height: 6, borderRadius: 3 },
    legend: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 14,
      justifyContent: "center",
      marginTop: 6,
      marginBottom: 18,
    },
    legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
    legendText: { fontSize: 13, color: colors.textSecondary },
    // The day's details, straight on the page under a hairline.
    detail: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      paddingTop: 16,
      paddingHorizontal: 4,
      gap: 10,
    },
    detailTitle: {
      fontSize: 17,
      fontWeight: "700",
      color: colors.text,
      textTransform: "capitalize",
    },
    line: { flexDirection: "row", alignItems: "center", gap: 12 },
    lineLabel: { flex: 1, fontSize: 15, color: colors.text },
    lineValue: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.text,
      fontVariant: ["tabular-nums"],
    },
    empty: { fontSize: 15, color: colors.textSecondary },
  });
