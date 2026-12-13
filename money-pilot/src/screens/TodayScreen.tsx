import React, { useCallback, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { PressableScale } from "../components/ui/PressableScale";
import { ProgressBar } from "../components/ui/ProgressBar";
import { AnimatedAmount } from "../components/ui/AnimatedAmount";
import { GlassFill, glassClear } from "../components/ui/Card";
import { seeThrough } from "../utils/color";
import { shadow } from "../theme/tokens";
import { MonthSwitcher } from "../components/MonthSwitcher";
import { BackupNudge } from "../components/BackupNudge";
import { AddButton, useFloatingBottom } from "../components/AddButton";
import { useSetupChecklist } from "../components/SetupChecklist";
import { useBudgetMonth } from "../hooks/useBudgetMonth";
import { useMonthData } from "../hooks/useMonthData";
import { useSavingsGoal } from "../hooks/useSavingsGoal";
import { useTodayWidget } from "../hooks/useTodayWidget";
import { useCarryOverSetting } from "../hooks/useCarryOver";
import { useData } from "../contexts/DataContext";
// Streak off for now (see the stats row below).
import { streakOf, yesterdayOf } from "../services/monthDays";
import { isOccurrence } from "../services/recurring";
import { showToast } from "../components/Toast";
import {
  behindOf,
  daysAhead,
  isCorrection,
  keptBack,
  shortfallOf,
  toCents,
} from "../services/monthSummary";
import { DayPath } from "../components/DayPath";
import { DayMood, Extra, Mood } from "../components/DayMood";
import { SavingsJar } from "../components/ui/SavingsJar";
import { goalFor, monthIndexOf } from "../services/savingsPlan";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { daysUntil } from "../utils/dateUtils";
import { successFeedback, tapFeedback } from "../utils/feedback";

/**
 * Today: one question, what can I spend today? One number, one line under
 * it (the one thing that matters most right now), and two ways to act on
 * it. Tapping the number shows how it is reached; tapping the line shows
 * the month, or the money until payday. Everything else lives on Plan.
 */
export const TodayScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { colors, glass } = useTheme();
  const { t, i18n } = useTranslation();
  const { formatCurrency, selectedCurrency } = useCurrency();
  const b = useBudgetMonth();
  const { month, today, tight, payday, left } = b;
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // Getting started: pay, bills, debit or credit, the bank, as slides (see
  // SetupScreen). Only for a budget that began empty, until it is done. It
  // opens by itself whenever Today is in front and it is not finished.
  const checklist = useSetupChecklist(b.isNew);
  const focused = useIsFocused();
  // Only once the budget has loaded: setup shows what is already there.
  const { hasLoadedOnce: dataReady } = useData();
  useEffect(() => {
    if (dataReady && checklist.loaded && checklist.active && focused) navigation.navigate("Setup");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataReady, checklist.loaded, checklist.active, focused]);
  // Words around the number: the band's ink, or the page's.
  // An ordinary day: no band; the number sits on the page and the day
  // chart fills the space under it. Setting up, short before payday and
  // other months keep the band.
  // Every state of Today uses the open layout: the number on the page, no
  // colour band (setting up, short before payday and other months too).
  const ink = { color: colors.textSecondary };
  // The dock sits level with the +, which is 62 tall.
  const dockBottom = useFloatingBottom() + 9;
  // A month that is over, said the way the widget and reminders say it:
  // into the saving, or over (earlier months' shortfall included).
  const short = shortfallOf(left, b.setAside);

  // Where the money is heading (see DayPath): today's short sum, and the
  // rest of the month as it stands if nothing more is spent, with pay to
  // come counted on its day. Worked out by the same sums as today's amount.
  // `pretend` is a spend tried out by dragging a day down on the chart: the
  // days are worked out as if it had been entered on that day (today is 0).
  // Nothing is saved.
  const pathWith = useCallback(
    (pretend?: { index: number; amount: number }) => {
      if (!today || tight || !b.isThisMonth) return null;
      const now = new Date();
      const onToday = pretend?.index === 0 && pretend.amount > 0 ? toCents(pretend.amount) : 0;
      // Below zero when earlier days went over (see daysAhead).
      const fromEarlier = toCents(toCents(today.perDay) - toCents(today.share));
      return [
        {
          date: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).getTime(),
          amount: toCents(today.left - onToday),
          share: toCents(toCents(today.perDay) - fromEarlier),
          fromEarlier,
          spent: toCents(today.spentToday + onToday),
          isToday: true,
        },
        ...daysAhead(
          b.income,
          b.expenses,
          left,
          now,
          b.month.usedBefore,
          b.setAside,
          b.carriedNow,
          // The rest of the month: the chart scrolls through it.
          31,
          pretend && { ahead: pretend.index, amount: pretend.amount }
        ),
      ];
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [today, tight, b.isThisMonth, b.income, b.expenses, left, b.setAside, b.carriedNow, b.todayKey]
  );
  const path = useMemo(() => pathWith(), [pathWith]);
  // The page holds still while a day on the chart is being dragged.
  const [dragging, setDragging] = useState(false);


  // The home-screen widget shows the same number, from the same figures.
  // It always follows the current month, whichever month is on screen.
  const { plan: savingsPlan } = useSavingsGoal();

  // The day as a game: days in a row kept within their amount, and how
  // yesterday went. Read from the same day figures as the calendar.
  const { transactions, recurringTransactions, hasLoadedOnce } = useData();
  const { carryStart } = useCarryOverSetting();
  const source = useMemo(
    () => ({ transactions, recurringTransactions, plan: savingsPlan, carryStart, now: new Date() }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, recurringTransactions, savingsPlan, carryStart, b.todayKey]
  );
  // Off for now, with its place in the stats row below.
  // const streak = useMemo(() => streakOf(source), [source]);

  // The first time the app is opened each day: how yesterday went. A won
  // day is celebrated; an over day is said gently, with no penalty.
  useEffect(() => {
    if (!hasLoadedOnce || !b.isThisMonth) return;
    const result = yesterdayOf(source);
    if (!result) return;
    const now = new Date();
    const key = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
    AsyncStorage.getItem("dayResultShown")
      .then((shown) => {
        if (shown === key) return;
        AsyncStorage.setItem("dayResultShown", key).catch(() => {});
        if (result.won) successFeedback();
        showToast({
          message: t(result.won ? "today.won" : "today.lost", {
            amount: formatCurrency(result.by),
          }),
        });
      })
      .catch(() => {});
    // Once a day, after the budget has loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasLoadedOnce, b.todayKey, b.isThisMonth]);
  const thisMonthDate = useMemo(
    () => new Date(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [b.todayKey]
  );
  const current = useMonthData(thisMonthDate);
  const widgetMonth = useMemo(() => {
    const kept = keptBack(goalFor(savingsPlan, monthIndexOf(thisMonthDate)), current.totalIncome);
    return {
      income: current.income,
      expenses: current.expenses,
      left: toCents(
        current.totalIncome -
          current.totalExpenses -
          kept +
          behindOf(current.income, current.expenses, b.carriedNow)
      ),
      saving: kept,
      usedBefore: current.usedBefore,
      hasIncome: current.totalIncome > 0,
      carried: b.carriedNow,
    };
  }, [current, savingsPlan, thisMonthDate, b.carriedNow, selectedCurrency]);
  useTodayWidget(widgetMonth, String(b.todayKey));

  // The one line under the number: whatever matters most right now.
  // A bill that needs paying soon comes first, then pay on its way, then
  // how today is going.
  const urgentBill = b.isThisMonth
    ? b.unpaidBills.find((tx) => !tx.autoPay && daysUntil(tx.date) <= 1)
    : undefined;
  const billWhen = (tx: any) => {
    const days = daysUntil(tx.date);
    const date = new Date(tx.date).toLocaleDateString(i18n.language, {
      month: "short",
      day: "numeric",
    });
    return days < 0
      ? t("home.overdue", { date })
      : days === 0
      ? t("home.due_today")
      : t("home.due_tomorrow");
  };
  // Shown only when there is something to know; nothing on an ordinary day.
  const line: {
    text: string;
    icon?: keyof typeof Ionicons.glyphMap;
    tone?: string;
    onPress?: () => void;
  } | null =
    !today
      ? null
      : today.waiting &&
        today.waiting.short > 0 &&
        !today.waiting.correction &&
        !today.waiting.carried
      ? // Short only because nothing is known about money from before
        // this month: say how to tell the app.
        { text: t("home.balance_hint"), icon: "wallet", tone: colors.primary, onPress: () => navigation.navigate("CatchUp") }
      : urgentBill
      ? {
          text: `${urgentBill.name || urgentBill.description} · ${billWhen(urgentBill)}`,
          icon: "alert-circle",
          tone: colors.warning,
          onPress: () => navigation.navigate("Plan"),
        }
      : b.beenAway
      ? // A few quiet days: the number has probably drifted.
        { text: t("home.catch_up_nudge"), icon: "wallet", tone: colors.primary, onPress: () => navigation.navigate("CatchUp") }
      : today.waiting
      ? {
          // "Not counted yet" only while today's amount is held to the money
          // in hand. Otherwise the month's plan sets it, and that plan
          // already counts this pay (see spendableToday).
          text: t(
            today.basis.kind === "hand"
              ? today.waiting.late
                ? "home.pay_late"
                : daysUntil(today.waiting.date) <= 1
                ? "home.pay_arrives_tomorrow"
                : "home.pay_arrives_in"
              : today.waiting.late
              ? "home.pay_overdue"
              : daysUntil(today.waiting.date) <= 1
              ? "home.pay_coming_tomorrow"
              : "home.pay_coming_in",
            {
              name: today.waiting.name,
              amount: formatCurrency(today.waiting.amount),
              count: daysUntil(today.waiting.date),
              date: new Date(today.waiting.date).toLocaleDateString(i18n.language, {
                weekday: "short",
                month: "short",
                day: "numeric",
              }),
            }
          ),
          icon: "time",
          tone: colors.info,
        }
      : null;

  // How the day is going, as the geek's face over the number (see DayMood).
  const mood: Mood = !today
    ? "fine"
    : tight
    ? "tight"
    : today.left < 0
    ? "over"
    : toCents(today.left) >= toCents(today.share)
    ? "rich"
    : "fine";

  // Something extra on a special day, one at a time, the most special first:
  // payday, a week kept within its amounts, December, Halloween, a weekend.
  const extra: Extra | null = useMemo(() => {
    if (!b.isThisMonth) return null;
    const now = new Date();
    const isToday = (time: number) => {
      const day = new Date(time);
      return (
        day.getFullYear() === now.getFullYear() &&
        day.getMonth() === now.getMonth() &&
        day.getDate() === now.getDate()
      );
    };
    const payday = b.income.some(
      (tx: any) =>
        (tx.recurringTransactionId || isOccurrence(tx)) &&
        !tx.refund &&
        !isCorrection(tx) &&
        isToday(Number(tx.date))
    );
    if (payday) return "party";
    if (streakOf(source, 7) >= 7) return "crown";
    if (now.getMonth() === 11 && now.getDate() <= 26) return "santa";
    if (now.getMonth() === 9 && now.getDate() >= 24) return "pumpkin";
    if (now.getDay() === 0 || now.getDay() === 6) return "shades";
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b.isThisMonth, b.income, source, b.todayKey]);

  const addTransaction = (type: "income" | "expense") =>
    navigation.navigate("AddTransaction", {
      type,
      repeats: type === "income",
      selectedMonth: b.selectedMonth.getTime(),
    });

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MonthSwitcher showDay />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        scrollEnabled={!dragging}
      >

        {b.totalIncome <= 0 && checklist.active ? (
          // Getting started: the number is a question until the pay is in.
          <View style={[styles.open, styles.number]}>
            <Text style={[styles.caption, ink]}>{t("onboarding.title")}</Text>
            <Text style={[styles.amount, { color: colors.text }]}>?</Text>
            <Text style={[styles.amountLabel, ink]}>{t("onboarding.number_hint")}</Text>
            <PressableScale haptic onPress={() => navigation.navigate("Setup")} style={styles.button}>
              <Text style={styles.buttonText}>{t("setup.continue")}</Text>
            </PressableScale>
          </View>
        ) : b.totalIncome <= 0 ? (
          // Nothing to work from yet: one clear first step.
          <PressableScale haptic onPress={() => addTransaction("income")} style={styles.start}>
            <View style={styles.startIcon}>
              <Ionicons name="wallet" size={26} color={colors.primary} />
            </View>
            <Text style={styles.startText}>{t("home.no_income")}</Text>
            <View style={styles.button}>
              <Text style={styles.buttonText}>{t("home.add_income")}</Text>
            </View>
          </PressableScale>
        ) : today ? (
          <View style={styles.open}>
            <View style={styles.number}>
              <DayMood mood={mood} extra={extra} />
              {/* One label; the small (i) says the number can be tapped. */}
              <Pressable
                onPress={() => navigation.navigate("HowToday")}
                accessibilityRole="button"
                accessibilityHint={t("how.link")}
                hitSlop={10}
                style={({ pressed }) => [styles.captionRow, pressed && { opacity: 0.6 }]}
              >
                <Text style={[styles.caption, ink]}>
                  {t(tight ? "home.none_left" : today.left < 0 ? "home.today_over" : "how.left_today")}
                </Text>
                <Ionicons name="information-circle-outline" size={16} color={ink.color} />
              </Pressable>
              {/* Tapping the number shows how it is worked out. Nothing in
                  hand until payday: how far short, with a minus, so the
                  amber figure cannot be read as money to spend. */}
              <PressableScale
                scaleTo={0.92}
                haptic
                onPress={() => navigation.navigate("HowToday")}
                accessibilityRole="button"
                accessibilityHint={t("how.link")}
                style={styles.numberTap}
              >
              <AnimatedAmount
                value={tight ? today.waiting!.short : Math.abs(today.left)}
                format={
                  tight && today.waiting!.short > 0
                    ? (value: number) => `−${formatCurrency(value)}`
                    : formatCurrency
                }
                style={[
                  styles.amount,
                  {
                    color:
                      (tight ? today.waiting!.short > 0 : today.left < 0)
                        ? colors.warning
                        : colors.text,
                  },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
              />
              </PressableScale>
              {/* Short before payday: until when. */}
              {tight && (
                <Text style={[styles.amountLabel, ink]}>
                  {t(today.waiting!.short > 0 ? "home.short_until" : "home.until_date", {
                    date: payday,
                  })}
                </Text>
              )}
            </View>

            {line && (
              <Pressable
                onPress={
                  line.onPress
                    ? () => {
                        tapFeedback();
                        line.onPress!();
                      }
                    : undefined
                }
                disabled={!line.onPress}
                accessibilityRole={line.onPress ? "button" : "text"}
                style={({ pressed }) => [
                  styles.line,
                  { backgroundColor: seeThrough(line.tone ?? colors.primary, 0.12) },
                  pressed && line.onPress && { opacity: 0.6 },
                ]}
              >
                {line.icon && (
                  <Ionicons name={line.icon} size={16} color={line.tone ?? colors.primary} />
                )}
                <Text style={[styles.lineText, { color: colors.text }]} numberOfLines={2}>
                  {line.text}
                </Text>
              </Pressable>
            )}

            {/* What is left today can go into the savings jar, in one tap. */}
            {!tight && toCents(today.left) > 0 && (
              <PressableScale
                haptic
                onPress={() => navigation.navigate("MoveToSavings", { amount: toCents(today.left) })}
                accessibilityRole="button"
                style={styles.save}
              >
                <View style={styles.saveJar}>
                  <SavingsJar level={0.6} color={colors.primary} outline={colors.text} />
                </View>
                <Text style={styles.saveText}>
                  {t("savings.save_left", { amount: formatCurrency(toCents(today.left)) })}
                </Text>
              </PressableScale>
            )}
          </View>
        ) : (
          // Another month: how it stands as a whole.
          <View style={[styles.open, styles.number]}>
            <Text style={[styles.caption, ink]}>
              {short
                ? short.intoSavings
                  ? t("home.into_savings")
                  : t("home.over_by")
                : t("home.left_to_spend")}
            </Text>
            {/* Dipping into the saving shows how far into it; a month that is
                over even without the saving shows that overspend alone. */}
            <AnimatedAmount
              value={short ? short.amount : left}
              format={formatCurrency}
              style={[styles.amount, { color: b.isOver ? colors.warning : colors.text }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            />
            <ProgressBar
              ratio={b.isOver ? 1 : b.spentRatio}
              color={b.isOver ? colors.warning : colors.primary}
              trackColor={colors.surfaceSecondary}
              style={styles.stretch}
            />
            <View style={styles.totals}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.small, ink]}>{t("budget.income")}</Text>
                <Text style={[styles.total, { color: colors.text }]}>{formatCurrency(month.earned)}</Text>
              </View>
              <View style={{ flex: 1, alignItems: "flex-end" }}>
                <Text style={[styles.small, ink]}>{t("budget.spent")}</Text>
                {/* Money that has actually gone out: the same figure as on
                    the Spent tab. Bills still to pay are on Plan. */}
                <Text style={[styles.total, { color: colors.text }]}>
                  {formatCurrency(toCents(month.spent - b.unpaidTotal))}
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* Shown once getting started is done (see SetupScreen). */}
        {path && !checklist.active && (
          <DayPath
            days={path}
            tryOn={(index, amount) => pathWith({ index, amount })}
            onDragging={setDragging}
          />
        )}


        {/* Numbers that move every day. Only what is saved for now; the
            streak and bills paid are switched off (kept below to bring
            back). */}
        {today && !checklist.active && (b.goal > 0 || b.savings !== 0) && (
          <View style={styles.stats}>
            {/* Off for now: the streak.
            <View style={styles.stat}>
              <View style={styles.statTop}>
                <Ionicons name="flame" size={18} color={streak > 0 ? colors.warning : colors.textTertiary} />
                <Text style={styles.statValue}>{streak}</Text>
              </View>
              <Text style={styles.statLabel}>{t("today.streak")}</Text>
            </View>
            */}
            {(b.goal > 0 || b.savings !== 0) && (
              <View style={styles.stat}>
                <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
                  {formatCurrency(b.goal > 0 ? b.setAside - b.savingsUsed : b.savings)}
                </Text>
                <Text style={styles.statLabel}>
                  {b.goal > 0 ? t("today.saved") : t("today.savings")}
                </Text>
              </View>
            )}
            {/* Off for now: bills paid.
            {b.bills.length > 0 && (
              <Pressable
                onPress={() => {
                  tapFeedback();
                  navigation.navigate("Plan");
                }}
                accessibilityRole="button"
                style={[styles.stat, styles.statDivider]}
              >
                <Text style={styles.statValue}>
                  {b.paidCount}/{b.bills.length}
                </Text>
                <Text style={styles.statLabel}>{t("today.bills_paid")}</Text>
              </Pressable>
            )}
            */}
          </View>
        )}



        {/* For a guest with a budget worth keeping, now and then. */}
        <View style={styles.gutter}>
          <BackupNudge />
        </View>
      </ScrollView>

      {/* Logging what is spent is the one thing done every day. */}
      {!b.isNew && b.totalIncome > 0 && (
        <AddButton
          onPress={() =>
            navigation.navigate("QuickAdd", { selectedMonth: b.selectedMonth.getTime() })
          }
          accessibilityLabel={t("home.add_expense")}
        />
      )}

      {/* The dock: two things to do with the number, floating at the bottom
          beside the +, within reach of a thumb. Check a purchase first, or
          put the number right from the bank balance. */}
      {!b.isNew && !checklist.active && b.totalIncome > 0 && b.isThisMonth && (
        <View pointerEvents="box-none" style={[styles.dock, { bottom: dockBottom }]}>
          {[
            { icon: "pricetag" as const, label: t("home.afford_button"), to: "Afford" },
            { icon: "wallet" as const, label: t("home.update_balance"), to: "CatchUp" },
          ].map((action) => (
            <PressableScale
              key={action.to}
              haptic
              scaleTo={0.94}
              onPress={() => navigation.navigate(action.to)}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              style={[styles.dockItem, glass ? glassClear : {}]}
            >
              <GlassFill radius={22} />
              <Ionicons name={action.icon} size={17} color={colors.primary} />
              <Text style={styles.dockText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                {action.label}
              </Text>
            </PressableScale>
          ))}
        </View>
      )}
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { paddingBottom: 120 },
    gutter: { paddingHorizontal: 20 },
    // An ordinary day: the number centred on the page, room above it.
    open: { paddingHorizontal: 24, paddingTop: 40, paddingBottom: 8 },
    number: { alignItems: "center", paddingVertical: 8 },
    caption: { fontSize: 16, fontWeight: "700", opacity: 0.85 },
    amount: {
      fontSize: 72,
      fontWeight: "800",
      letterSpacing: -2,
      fontVariant: ["tabular-nums"],
      marginTop: 2,
    },
    amountLabel: { fontSize: 16, fontWeight: "700", opacity: 0.85 },
    // Something to know, as a small coloured chip under the number.
    line: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      alignSelf: "center",
      gap: 6,
      marginTop: 12,
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 16,
    },
    lineText: { fontSize: 15, fontWeight: "700", textAlign: "center", flexShrink: 1 },
    captionRow: { flexDirection: "row", alignItems: "center", gap: 4 },
    numberTap: { alignSelf: "stretch", alignItems: "center" },
    // Saving what is left today: a small outlined chip with a tiny jar.
    save: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "center",
      gap: 4,
      marginTop: 10,
      height: 34,
      paddingRight: 14,
      paddingLeft: 4,
      borderRadius: 17,
      borderWidth: 1.5,
      borderColor: colors.primary,
    },
    saveJar: { width: 22, height: 26, alignItems: "center", justifyContent: "center", transform: [{ scale: 0.42 }] },
    saveText: { fontSize: 15, fontWeight: "700", color: colors.primary },
    stats: { flexDirection: "row", marginHorizontal: 20, marginBottom: 18 },
    stat: { flex: 1, alignItems: "center", paddingVertical: 4 },
    statDivider: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.border },
    statTop: { flexDirection: "row", alignItems: "center", gap: 4 },
    statValue: {
      fontSize: 22,
      fontWeight: "800",
      color: colors.text,
      fontVariant: ["tabular-nums"],
    },
    statLabel: { fontSize: 12, fontWeight: "600", color: colors.textSecondary, marginTop: 2 },
    // Left of the + (20 from the edge, 62 wide, a gap of 12).
    dock: { position: "absolute", left: 16, right: 20 + 62 + 12, flexDirection: "row", gap: 8 },
    dockItem: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      height: 44,
      paddingHorizontal: 10,
      borderRadius: 22,
      // A little see-through, like the band (glass, when that is on). The
      // words on it stay solid.
      backgroundColor: seeThrough(colors.surfaceSolid, 0.86),
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      // Floating over the page, like the + beside it.
      ...shadow(colors.shadow).float,
    },
    dockText: { fontSize: 15, fontWeight: "700", color: colors.text, flexShrink: 1 },
    small: { fontSize: 13, fontWeight: "600", opacity: 0.85 },
    totals: { flexDirection: "row", marginTop: 16, alignSelf: "stretch" },
    // Full width inside the centred column.
    stretch: { alignSelf: "stretch", marginTop: 12 },
    total: { fontSize: 17, fontWeight: "700", marginTop: 2, fontVariant: ["tabular-nums"] },
    start: { alignItems: "center", paddingVertical: 48, paddingHorizontal: 24 },
    startIcon: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
      marginBottom: 14,
    },
    startText: {
      fontSize: 17,
      lineHeight: 24,
      fontWeight: "600",
      color: colors.text,
      textAlign: "center",
    },
    button: {
      marginTop: 16,
      backgroundColor: colors.primary,
      borderRadius: 16,
      paddingVertical: 13,
      paddingHorizontal: 28,
    },
    buttonText: { fontSize: 16, fontWeight: "700", color: colors.buttonText },
  });
