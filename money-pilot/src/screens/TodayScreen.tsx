import React, { useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Animated, { FadeIn } from "react-native-reanimated";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { PressableScale } from "../components/ui/PressableScale";
import { ProgressBar } from "../components/ui/ProgressBar";
import { AnimatedAmount } from "../components/ui/AnimatedAmount";
import { BandFill } from "../components/ui/Card";
import { MonthSwitcher } from "../components/MonthSwitcher";
import { BackupNudge } from "../components/BackupNudge";
import { SetupChecklist, useSetupChecklist } from "../components/SetupChecklist";
import { useBudgetMonth } from "../hooks/useBudgetMonth";
import { useMonthData } from "../hooks/useMonthData";
import { useSavingsGoal } from "../hooks/useSavingsGoal";
import { useTodayWidget } from "../hooks/useTodayWidget";
import { useCarryOverSetting } from "../hooks/useCarryOver";
import { useData } from "../contexts/DataContext";
// Streak off for now (see the stats row below).
import { /* streakOf, */ yesterdayOf } from "../services/monthDays";
import { showToast } from "../components/Toast";
import { behindOf, isCorrection, keptBack, toCents } from "../services/monthSummary";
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
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const { formatCurrency, selectedCurrency } = useCurrency();
  const b = useBudgetMonth();
  const { month, today, tight, payday, left, setAside, behind, billsTotal } = b;
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // How a figure was reached, folded away until it is tapped.
  const [why, setWhy] = useState<null | "today" | "other">(null);
  // Getting started: pay, bills, the bank. Only for a budget that began
  // empty, until all three are done (see SetupChecklist).
  const checklist = useSetupChecklist(b.isNew);
  const balanceSet = [...b.income, ...b.expenses].some(isCorrection);
  // Each pay and each bill counted once: a repeating one by its series (a
  // weekly paycheck is one source, not four), one entered once as itself.
  const sources = (type: "income" | "expense") =>
    recurringTransactions.filter((item: any) => item?.type === type && item?.isActive !== false).length +
    transactions.filter(
      (tx: any) => tx?.type === type && !tx.recurringTransactionId && !isCorrection(tx) && !tx.refund
    ).length;
  const showBand = b.totalIncome > 0 || checklist.active;

  const toggle = (which: "today" | "other") => {
    tapFeedback();
    setWhy((open) => (open === which ? null : which));
  };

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
  }, [hasLoadedOnce, b.todayKey]);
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

  const signed = (value: number) =>
    `${value < 0 ? "−" : "+"}${formatCurrency(Math.abs(value))}`;
  // Below nothing (refunds larger than the spending), shown as money back,
  // so the rows still add up.
  const minus = (value: number) =>
    toCents(value) > 0
      ? `−${formatCurrency(value)}`
      : toCents(value) < 0
      ? `+${formatCurrency(-value)}`
      : formatCurrency(0);

  // The sum behind each figure, line by line, ending in exactly the number
  // and the words on screen. It follows whichever of the two limits is in
  // force: the month's plan, or what is in hand until the next payday.
  type WhyRow = { label: string; value: string; strong?: boolean };
  const whyRows: WhyRow[] = [];
  if (today && why) {
    const waiting = today.waiting;
    const basis = today.basis;
    const row = (label: string, value: string, strong?: boolean) =>
      whyRows.push({ label, value, strong });
    const monthRows = () => {
      row(t("home.money_in"), formatCurrency(month.earned));
      row(t("home.bills"), minus(billsTotal));
      if (setAside > 0) row(t("home.savings"), minus(setAside));
    };
    const correction = (value: number) => {
      if (toCents(value) !== 0) row(t("home.correction"), signed(value));
    };
    const laterDate = waiting?.laterDate
      ? new Date(waiting.laterDate).toLocaleDateString(i18n.language, {
          month: "short",
          day: "numeric",
        })
      : "";

    if (why === "today" && tight && waiting && basis.kind === "hand") {
      // Short, or nothing in hand, until the next pay.
      row(t("home.money_in_so_far"), formatCurrency(basis.received));
      if (basis.carried) row(t("home.savings_note"), signed(basis.carried));
      row(t("home.spent_and_paid"), minus(basis.paidBefore));
      row(t("home.bills_before", { date: payday }), minus(basis.dueFirst));
      correction(basis.correction);
      if (basis.saving > 0) row(t("home.savings"), minus(basis.saving));
      row(t("home.left_until", { date: payday }), formatCurrency(basis.pool), true);
      row(t("home.spent_today"), minus(today.spentToday));
      row(
        t(waiting.short > 0 ? "home.short_until" : "home.until_date", { date: payday }),
        formatCurrency(waiting.short),
        true
      );
    } else if (why === "today" && today.roll) {
      // Keeping under the daily amount: the unspent part came with you.
      // In whole cents, so the rows add up to the figure on screen.
      row(t("home.each_day"), formatCurrency(toCents(today.roll.each)));
      row(t("home.rolled_over"), signed(toCents(today.perDay) - toCents(today.roll.each)));
      row(t("home.spent_today"), minus(today.spentToday));
      row(
        t(today.left < 0 ? "home.today_over" : "home.today"),
        formatCurrency(Math.abs(today.left)),
        true
      );
    } else if (why === "today") {
      if (basis.kind === "hand") {
        row(t("home.money_in_so_far"), formatCurrency(basis.received));
        if (basis.carried) row(t("home.savings_note"), signed(basis.carried));
        row(t("home.spent_and_paid"), minus(basis.paidBefore));
        row(t("home.bills_before", { date: payday }), minus(basis.dueFirst));
        correction(basis.correction);
        if (basis.saving > 0) row(t("home.savings"), minus(basis.saving));
        row(t("home.left_until", { date: payday }), formatCurrency(basis.pool), true);
        row(t("home.days_until", { date: payday }), String(basis.days));
      } else {
        monthRows();
        row(t("home.spent_before_today"), minus(month.spent - billsTotal - today.spentToday));
        correction(month.adjustment);
        row(t("home.left_rest"), formatCurrency(basis.pool), true);
        row(t("home.days_left"), String(basis.days));
      }
      row(t("home.a_day"), formatCurrency(today.perDay), true);
      row(t("home.spent_today"), minus(today.spentToday));
      row(
        t(today.left < 0 ? "home.today_over" : "home.today"),
        formatCurrency(Math.abs(today.left)),
        true
      );
    } else if (tight && waiting && !waiting.afterPayCapped) {
      // What there will be once the pay arrives.
      row(t("home.money_in_so_far"), formatCurrency(waiting.received));
      if (waiting.carried) row(t("home.savings_note"), signed(waiting.carried));
      row(t("home.arriving_on", { date: payday }), `+${formatCurrency(waiting.arriving)}`);
      row(t("home.spent_paid"), minus(waiting.paid));
      row(
        laterDate ? t("home.bills_before", { date: laterDate }) : t("home.bills_to_pay"),
        minus(waiting.dueByThen)
      );
      correction(waiting.correction);
      if (waiting.savingAfter > 0) row(t("home.savings"), minus(waiting.savingAfter));
      row(t("home.after_date", { date: payday }), formatCurrency(waiting.afterPay), true);
    } else if (waiting && !tight) {
      // What is in hand until the next pay.
      row(t("home.money_in_so_far"), formatCurrency(waiting.received));
      if (waiting.carried) row(t("home.savings_note"), signed(waiting.carried));
      row(t("home.spent_paid"), minus(waiting.paid));
      row(t("home.bills_before", { date: payday }), minus(waiting.dueFirst));
      correction(waiting.correction);
      if (waiting.saving > 0) row(t("home.savings"), minus(waiting.saving));
      row(t("home.until_date", { date: payday }), formatCurrency(waiting.inHand), true);
    } else {
      // The whole month.
      monthRows();
      row(t("home.spent_everyday"), minus(month.spent - billsTotal));
      correction(month.adjustment);
      if (behind < 0) row(t("home.savings_note"), signed(behind));
      row(
        tight ? t("home.after_date", { date: payday }) : t("home.this_month"),
        formatCurrency(tight && waiting ? waiting.afterPay : left),
        true
      );
    }
  }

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
  const line: { text: string; icon?: keyof typeof Ionicons.glyphMap; onPress: () => void } | null =
    !today
      ? null
      : today.waiting &&
        today.waiting.short > 0 &&
        !today.waiting.correction &&
        !today.waiting.carried
      ? // Short only because nothing is known about money from before
        // this month: say how to tell the app.
        { text: t("home.balance_hint"), icon: "wallet", onPress: () => navigation.navigate("CatchUp") }
      : urgentBill
      ? {
          text: `${urgentBill.name || urgentBill.description} · ${billWhen(urgentBill)}`,
          icon: "alert-circle",
          onPress: () => navigation.navigate("Plan"),
        }
      : b.beenAway
      ? // A few quiet days: the number has probably drifted.
        { text: t("home.catch_up_nudge"), icon: "wallet", onPress: () => navigation.navigate("CatchUp") }
      : today.waiting
      ? {
          text: t(
            today.waiting.late
              ? "home.pay_late"
              : daysUntil(today.waiting.date) <= 1
              ? "home.pay_arrives_tomorrow"
              : "home.pay_arrives_in",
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
          onPress: () => toggle("other"),
        }
      : {
          text: t("home.left_month_line", { amount: formatCurrency(left) }),
          onPress: () => toggle("other"),
        };

  const addTransaction = (type: "income" | "expense") =>
    navigation.navigate("AddTransaction", {
      type,
      repeats: type === "income",
      selectedMonth: b.selectedMonth.getTime(),
    });

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <MonthSwitcher onBand={showBand} showDay />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {showBand && (
          // Pulling down past the top shows more of the band, not a gap.
          <View style={styles.bandOverscroll}>
            <BandFill />
          </View>
        )}

        {b.totalIncome <= 0 && checklist.active ? (
          // Getting started: the number is a question until the pay is in.
          <View style={[styles.band, styles.number]}>
            <BandFill />
            <Text style={[styles.caption, styles.onColor]}>{t("onboarding.title")}</Text>
            <Text style={[styles.amount, styles.onColor]}>?</Text>
            <Text style={[styles.amountLabel, styles.onColor]}>{t("onboarding.number_hint")}</Text>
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
          <View style={styles.band}>
            <BandFill />
            <Pressable
              onPress={() => toggle("today")}
              accessibilityRole="button"
              accessibilityState={{ expanded: why === "today" }}
              style={styles.number}
            >
              <Text style={[styles.caption, styles.onColor]}>
                {t(tight ? "home.none_left" : "home.left_to_spend")}
              </Text>
              {/* Nothing in hand until payday: how far short, with a minus,
                  so the amber figure cannot be read as money to spend. */}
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
                        ? colors.onBandWarning
                        : colors.onBand,
                  },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
              />
              <Text style={[styles.amountLabel, styles.onColor]}>
                {tight
                  ? t(today.waiting!.short > 0 ? "home.short_until" : "home.until_date", {
                      date: payday,
                    })
                  : today.left < 0
                  ? t("home.today_over")
                  : t("home.today")}
              </Text>
              {/* Saving up shows: what earlier days left that came into
                  today's amount (the same figure as "Rolled over" in the
                  breakdown, in whole cents). */}
              {!tight && today.roll && toCents(today.perDay) - toCents(today.roll.each) > 0 && (
                <View style={styles.rolled}>
                  <Ionicons name="trending-up" size={14} color={colors.onBand} />
                  <Text style={styles.rolledText}>
                    {t("today.rolled_in", {
                      amount: formatCurrency(toCents(today.perDay) - toCents(today.roll.each)),
                    })}
                  </Text>
                </View>
              )}
            </Pressable>

            {line && (
              <Pressable
                onPress={() => {
                  tapFeedback();
                  line.onPress();
                }}
                accessibilityRole="button"
                style={({ pressed }) => [styles.line, pressed && { opacity: 0.6 }]}
              >
                {line.icon && <Ionicons name={line.icon} size={16} color={colors.onBand} />}
                <Text style={[styles.lineText, styles.onColor]} numberOfLines={2}>
                  {line.text}
                </Text>
              </Pressable>
            )}

            {why && (
              <Animated.View key={why} entering={FadeIn.duration(180)} style={styles.why}>
                {whyRows.map((row, index) => (
                  <View
                    key={`${index}-${row.label}`}
                    style={[styles.whyRow, row.strong && styles.whyStrong]}
                  >
                    <Text style={[styles.whyLabel, styles.onColor, row.strong && styles.whyBold]}>
                      {row.label}
                    </Text>
                    <Text style={[styles.whyValue, styles.onColor, row.strong && styles.whyBold]}>
                      {row.value}
                    </Text>
                  </View>
                ))}
                {/* What to do with the number, where the number is explained:
                    check a purchase first, or put it right from the bank. */}
                <View style={styles.actions}>
                  {[
                    { icon: "pricetag" as const, label: t("home.afford_button"), to: "Afford" },
                    { icon: "wallet" as const, label: t("home.update_balance"), to: "CatchUp" },
                  ].map((action) => (
                    <Pressable
                      key={action.to}
                      onPress={() => {
                        tapFeedback();
                        navigation.navigate(action.to);
                      }}
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}
                    >
                      <Ionicons name={action.icon} size={16} color={colors.onBand} />
                      <Text style={styles.actionText} numberOfLines={1} adjustsFontSizeToFit>
                        {action.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </Animated.View>
            )}
          </View>
        ) : (
          // Another month: how it stands as a whole.
          <View style={styles.band}>
            <BandFill />
            <Text style={[styles.caption, styles.onColor]}>
              {b.intoSavings
                ? t("home.into_savings")
                : b.isOver
                ? t("home.over_by")
                : t("home.left_to_spend")}
            </Text>
            {/* Dipping into the saving shows how far into it; a month that is
                over even without the saving shows that overspend alone. */}
            <AnimatedAmount
              value={Math.abs(b.isOver && !b.intoSavings ? b.monthLeft : left)}
              format={formatCurrency}
              style={[styles.amount, { color: b.isOver ? colors.onBandWarning : colors.onBand }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            />
            <ProgressBar
              ratio={b.isOver ? 1 : b.spentRatio}
              color={b.isOver ? colors.onBandWarning : colors.onBand}
              trackColor={colors.bandSoft}
            />
            <View style={styles.totals}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.small, styles.onColor]}>{t("budget.income")}</Text>
                <Text style={[styles.total, styles.onColor]}>{formatCurrency(month.earned)}</Text>
              </View>
              <View style={{ flex: 1, alignItems: "flex-end" }}>
                <Text style={[styles.small, styles.onColor]}>{t("budget.spent")}</Text>
                {/* Money that has actually gone out: the same figure as on
                    the Spent tab. Bills still to pay are on Plan. */}
                <Text style={[styles.total, styles.onColor]}>
                  {formatCurrency(toCents(month.spent - b.unpaidTotal))}
                </Text>
              </View>
            </View>
          </View>
        )}

        {checklist.active && (
          <SetupChecklist
            navigation={navigation}
            selectedMonth={b.selectedMonth}
            payCount={sources("income")}
            billCount={recurringTransactions.filter((item: any) => item?.type === "expense" && item?.isActive !== false).length}
            payTotal={b.month.earned}
            billTotal={b.billsTotal}
            balanceSet={balanceSet}
            payDone={checklist.payDone}
            paidWith={checklist.paidWith}
            onPaidWith={checklist.choosePaidWith}
            billsDone={checklist.billsDone}
            onPayDone={checklist.markPayDone}
            onBillsDone={checklist.markBillsDone}
            onFinish={checklist.finish}
          />
        )}

        {/* Numbers that move every day. Only what is saved for now; the
            streak and bills paid are switched off (kept below to bring
            back). */}
        {today && (b.goal > 0 || b.savings !== 0) && (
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

        {/* The one thing done every day: say what was spent. It opens
            Quick add with the keyboard up, which reads "coffee 5" and saves
            it (at once for a name used before), and the number above moves. */}
        {!b.isNew && b.totalIncome > 0 && (
          <PressableScale
            haptic
            scaleTo={0.98}
            onPress={() =>
              navigation.navigate("QuickAdd", { selectedMonth: b.selectedMonth.getTime() })
            }
            accessibilityRole="button"
            accessibilityLabel={t("today.ask")}
            style={styles.ask}
          >
            <View style={styles.askIcon}>
              <Ionicons name="add" size={22} color={colors.buttonText} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.askText}>{t("today.ask")}</Text>
              <Text style={styles.askHint}>{t("today.example")}</Text>
            </View>
          </PressableScale>
        )}

        {/* For a guest with a budget worth keeping, now and then. */}
        <View style={styles.gutter}>
          <BackupNudge />
        </View>
      </ScrollView>
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { paddingBottom: 120 },
    // The colour band: the top of the screen, its foot rounded off.
    band: {
      overflow: "hidden",
      paddingHorizontal: 24,
      paddingTop: 24,
      paddingBottom: 24,
      borderBottomLeftRadius: 32,
      borderBottomRightRadius: 32,
      marginBottom: 20,
    },
    bandOverscroll: {
      position: "absolute",
      top: -1000,
      left: 0,
      right: 0,
      height: 1000,
      overflow: "hidden",
    },
    gutter: { paddingHorizontal: 20 },
    onColor: { color: colors.onBand },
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
    rolled: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      marginTop: 10,
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: colors.bandSoft,
    },
    rolledText: { fontSize: 14, fontWeight: "700", color: colors.onBand },
    line: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      marginTop: 14,
      paddingVertical: 6,
    },
    lineText: { fontSize: 15, fontWeight: "600", textAlign: "center", flexShrink: 1 },
    why: {
      marginTop: 14,
      paddingTop: 8,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.bandLine,
    },
    whyRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      paddingVertical: 5,
    },
    whyStrong: {
      marginTop: 4,
      paddingTop: 9,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.bandLine,
    },
    whyLabel: { flex: 1, fontSize: 14, opacity: 0.9 },
    whyValue: { fontSize: 14, fontVariant: ["tabular-nums"], opacity: 0.9 },
    whyBold: { fontWeight: "700", opacity: 1 },
    actions: { flexDirection: "row", gap: 10, marginTop: 14 },
    stats: { flexDirection: "row", marginHorizontal: 20, marginBottom: 18 },
    stat: { flex: 1, alignItems: "center", paddingVertical: 4 },
    statDivider: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.border },
    statTop: { flexDirection: "row", alignItems: "center", gap: 4 },
    statValue: {
      fontSize: 24,
      fontWeight: "800",
      color: colors.text,
      fontVariant: ["tabular-nums"],
    },
    statLabel: { fontSize: 12, fontWeight: "600", color: colors.textSecondary, marginTop: 2 },
    ask: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      marginHorizontal: 20,
      marginBottom: 16,
      paddingHorizontal: 14,
      minHeight: 68,
      borderRadius: 34,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    askIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
    },
    askText: { fontSize: 18, fontWeight: "700", color: colors.text },
    askHint: { fontSize: 14, color: colors.textSecondary, marginTop: 1 },
    action: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 7,
      minHeight: 44,
      paddingHorizontal: 10,
      borderRadius: 22,
      backgroundColor: colors.bandSoft,
    },
    actionText: { fontSize: 15, fontWeight: "700", color: colors.onBand, flexShrink: 1 },
    small: { fontSize: 13, fontWeight: "600", opacity: 0.85 },
    totals: { flexDirection: "row", marginTop: 16 },
    total: { fontSize: 18, fontWeight: "700", marginTop: 2, fontVariant: ["tabular-nums"] },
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
