import React, { useCallback, useEffect, useMemo, useState } from "react";
import { oldAppNoticeDue, partnersOnOldApp } from "../services/partnerVersion";
import { updateQuestionsOf, withUpdateAnswer } from "../services/updateQuestions";
import { updateTransaction as saveAnswer } from "../services/userData";
import { askUpdateInBalance } from "../utils/entryAlerts";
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
import { widgetMonthOf } from "../services/widgetFigures";
import { useSavingsGoal } from "../hooks/useSavingsGoal";
import { useTodayWidget } from "../hooks/useTodayWidget";
import { useCarryOverSetting } from "../hooks/useCarryOver";
import { useData } from "../contexts/DataContext";
import { useAuth } from "../hooks/useAuth";
import { askForNotificationsOnce } from "../services/notificationPrompt";
// Days in a row kept within their amount: a crown on the glasses (see extra).
import { streakOf, yesterdayOf } from "../services/monthDays";
import { isOccurrence } from "../services/recurring";
import { cardOwed } from "../services/creditCard";
import { showToast } from "../components/Toast";
import {
  graphDays,
  isCorrection,
  laterMonthsOf,
  monthFigures,
  shortfallOf,
  toCents,
} from "../services/monthSummary";
import { DayPath } from "../components/DayPath";
import { DayMood, Extra, Mood } from "../components/DayMood";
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
  const { transactions, recurringTransactions, hasLoadedOnce } = useData();
  const { month, today, tight, payday, left } = b;
  // P-5: the day the money runs out inside the planning period.
  const runsOutOn = (today?.basis as { runsOut?: { date: number; overdrawn: boolean } | null } | undefined)?.runsOut;
  const shortBy =
    runsOutOn && !runsOutOn.overdrawn
      ? new Date(runsOutOn.date).toLocaleDateString(i18n.language, { month: "short", day: "numeric" })
      : null;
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
  // Notifications, asked once: the first time Today is in front with setup
  // done or skipped (never over setup). A moment's wait lets setup open
  // first when it is about to.
  const { user } = useAuth();
  const uid = user?.uid;
  useEffect(() => {
    if (!uid || !dataReady || !checklist.loaded || checklist.active || !focused) return;
    const wait = setTimeout(() => {
      if (navigation.isFocused()) askForNotificationsOnce(uid).catch(() => {});
    }, 800);
    return () => clearTimeout(wait);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, dataReady, checklist.loaded, checklist.active, focused]);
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
  // Nothing to work from yet: no income this month, nothing short and
  // nothing left over. A month without income that is short (bills, an
  // earlier overspend) shows its shortfall instead: it is never hidden
  // (README §4.2, P5). One with rollover or a balance given shows what it
  // has (README D3).
  const nothingYet = b.totalIncome <= 0 && !short && left <= 0;

  // Where the money is heading (see DayPath): today's short sum, and the
  // rest of the month as it stands if nothing more is spent, with pay to
  // come counted on its day. Worked out by the same sums as today's amount.
  // `pretend` is a spend tried out by dragging a day down on the chart: the
  // days are worked out as if it had been entered on that day (today is 0).
  // Nothing is saved.
  // Every day is what Today shows or will show on it (README §5.5,
  // monthSummary.graphDays): short or over days sit below zero.
  const pathWith = useCallback(
    (pretend?: { index: number; amount: number }) => {
      if (nothingYet || !b.isThisMonth) return null;
      return graphDays(
        b.income,
        b.expenses,
        left,
        new Date(),
        b.month.usedBefore,
        b.setAside,
        b.carriedNow,
        // The rest of the month: the chart scrolls through it.
        31,
        pretend && { ahead: pretend.index, amount: pretend.amount },
        // The months after this one: protection runs past month end (D2).
        b.later,
        // What is owed on the card on each day, as Today will hold it (MR-69).
        (day: Date) => cardOwed(transactions, recurringTransactions, day).owed,
        // The month as Today will read it on each later day: what is dated
        // ahead (a refund, a savings move) counts from its own day.
        b.monthOnDay
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nothingYet, b.isThisMonth, b.income, b.expenses, left, b.setAside, b.carriedNow, b.todayKey, b.later, transactions, recurringTransactions, b.monthOnDay]
  );
  const path = useMemo(() => pathWith(), [pathWith]);
  // The page holds still while a day on the chart is being dragged.
  const [dragging, setDragging] = useState(false);


  // The home-screen widget shows the same number, from the same figures.
  // It always follows the current month, whichever month is on screen.
  const { plan: savingsPlan, goalIn } = useSavingsGoal();

  // The day as a game: days in a row kept within their amount, and how
  // yesterday went. Read from the same day figures as the calendar.
  const { carryStart } = useCarryOverSetting();
  const source = useMemo(
    () => ({ transactions, recurringTransactions, plan: savingsPlan, carryStart, now: new Date() }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, recurringTransactions, savingsPlan, carryStart, b.todayKey]
  );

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
          // A kept day gets the tick; an over day, the amber mark.
          kind: result.won ? "done" : "problem",
        });
      })
      .catch(() => {});
    // Once a day, after the budget has loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasLoadedOnce, b.todayKey, b.isThisMonth]);
  // README §8.5 round 3 (P-8): a partner still on the released app writes
  // entries without the rules version; after the budget moved to version 2
  // their saves of the plan are refused and their numbers differ. One line,
  // at most once a week, asks to have them update.
  const { budgetPlan: planForNotice } = useData();
  const { user: me } = useAuth();
  useEffect(() => {
    if (!hasLoadedOnce || !me?.uid) return;
    const since = typeof planForNotice?.rolloverFrom === "number" ? planForNotice.rolloverFrom : null;
    if (partnersOnOldApp(transactions, me.uid, since).length === 0) return;
    AsyncStorage.getItem("oldAppNoticeAt")
      .then((last) => {
        const now = Date.now();
        if (!oldAppNoticeDue(Number(last), now)) return;
        AsyncStorage.setItem("oldAppNoticeAt", String(now)).catch(() => {});
        showToast({ message: t("partner.old_version", { name: t("partner.your_partner") }), kind: "problem" });
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasLoadedOnce, b.todayKey]);
  // README §8.5 round 3 (D3, the user's decision "Ask once"): after the
  // update, money in marked after the released app's newest balance, for a
  // day on or before it, may already have been inside it. Until answered it
  // is (cautious: never counted twice). One line under the number offers
  // the few questions (at most 3), once; nothing interrupts opening the app.
  const { updateTransactionsOptimistically: showAnswer } = useData() as any;
  const updateQuestions = useMemo(
    () => updateQuestionsOf(transactions, planForNotice),
    [transactions, planForNotice]
  );
  const [updateAskDone, setUpdateAskDone] = useState(true);
  useEffect(() => {
    AsyncStorage.getItem("updateAskDone")
      .then((done) => setUpdateAskDone(done === "1"))
      .catch(() => setUpdateAskDone(false));
  }, []);
  const askUpdateQuestions = useCallback(async () => {
    tapFeedback();
    setUpdateAskDone(true);
    AsyncStorage.setItem("updateAskDone", "1").catch(() => {});
    for (const { entry, balance } of updateQuestions) {
      const answer = await askUpdateInBalance(t, i18n.language, {
        amount: formatCurrency(Number(entry.amount) || 0),
        name: String(entry.description || entry.category || ""),
        balance: formatCurrency(Number(balance.adjustmentTo ?? balance.amount) || 0),
        givenAt: Number(balance.createdAt) || Number(balance.date) || 0,
      });
      // Dismissed: the rest stay unanswered (inside, the cautious reading).
      if (answer === null) break;
      const changed = withUpdateAnswer(entry, answer);
      showAnswer?.((current: any[]) => current.map((item) => (item.id === entry.id ? changed : item)));
      saveAnswer({ ...changed, userId: entry.userId || me?.uid } as any).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [updateQuestions, i18n.language]);
  const thisMonthDate = useMemo(
    () => new Date(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [b.todayKey]
  );
  // The widget's month, read as Today reads it now (widgetFigures): overdue
  // income in no total, and each later day as Today will read it then.
  const widgetMonth = useMemo(
    () =>
      widgetMonthOf(
        transactions,
        recurringTransactions,
        // The plan by month, as Today reads it (each later widget day too).
        savingsPlan ?? 0,
        // Read now, as Today is, whenever the entries change (not the first
        // render of the day: an entry made since then must count, the audit
        // of the it9 freeze).
        new Date(),
        b.carriedNow,
        b.card.owed,
        // The months after this one, as Today has them (D2).
        b.isThisMonth ? b.later : laterMonthsOf(transactions, recurringTransactions, goalIn, thisMonthDate)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [savingsPlan, thisMonthDate, b.carriedNow, selectedCurrency, b.isThisMonth, b.later, transactions, recurringTransactions, goalIn, b.card.owed]
  );
  useTodayWidget(widgetMonth, String(b.todayKey));
  // This month's saving held but not funded (round 4 decision 3: named in
  // the shortfall), and whether the savings are more than the bank holds
  // (decision 5: a "Review savings" note), as the Savings screen reads them.
  const savingFigures = useMemo(
    () => {
      const f = monthFigures(transactions, recurringTransactions, savingsPlan ?? 0, thisMonthDate, b.carriedNow);
      return { behind: f.savingBehind, review: f.reviewSavings };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, recurringTransactions, savingsPlan, thisMonthDate, b.carriedNow]
  );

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
        !today.waiting.carried &&
        !(b.savingsNow > 0)
      ? // Short only because nothing is known about money from before
        // this month (no balance, no rollover, no savings): say how to
        // tell the app.
        { text: t("home.balance_hint"), icon: "wallet", tone: colors.primary, onPress: () => navigation.navigate("CatchUp") }
      : urgentBill
      ? {
          text: `${urgentBill.name || urgentBill.description} · ${billWhen(urgentBill)}`,
          icon: "alert-circle",
          tone: colors.warning,
          onPress: () => navigation.navigate("Plan"),
        }
      : !updateAskDone && updateQuestions.length > 0
      ? {
          text: t("update.check_line", { count: updateQuestions.length }),
          icon: "help-circle",
          tone: colors.primary,
          onPress: askUpdateQuestions,
        }
      : savingFigures.review
      ? // Round 4 decision 5: savings above the bank. A note only; nothing
        // changes until the savings are set (D18) on the Savings screen.
        { text: t("savings.review"), icon: "alert-circle", tone: colors.warning, onPress: () => navigation.navigate("Savings") }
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
        ) : nothingYet ? (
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
                value={tight ? today.held!.short : Math.abs(today.left)}
                format={
                  tight && today.held!.short > 0
                    ? (value: number) => `−${formatCurrency(value)}`
                    : formatCurrency
                }
                style={[
                  styles.amount,
                  {
                    color:
                      (tight ? today.held!.short > 0 : today.left < 0)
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
                  {/* P-5: with no regular payday, short by the day the money runs out. */}
                  {b.planning && today.held!.short > 0 && shortBy
                    ? t("home.short_by", { date: shortBy })
                    : t(today.held!.short > 0 ? "home.short_until" : "home.until_date", {
                        date: payday,
                      })}
                  {/* Round 4 decision 3: the saving is kept in the shortfall, and said so. */}
                  {today.held!.short > 0 && savingFigures.behind > 0
                    ? ` · ${t("home.short_includes_saving", {
                        amount: formatCurrency(Math.min(today.held!.short, savingFigures.behind)),
                      })}`
                    : ""}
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
                  // A quiet note under the number, not a second headline:
                  // a faint tint, softer text; the icon keeps the colour
                  // that says what kind of note it is.
                  { backgroundColor: seeThrough(line.tone ?? colors.primary, 0.07) },
                  pressed && line.onPress && { opacity: 0.6 },
                ]}
              >
                {line.icon && (
                  <Ionicons name={line.icon} size={15} color={line.tone ?? colors.primary} />
                )}
                <Text
                  style={[styles.lineText, { color: colors.textSecondary }]}
                  // One line across the screen: a long note gets smaller
                  // to fit rather than wrapping onto a second line.
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {line.text}
                </Text>
              </Pressable>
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





        {/* For a guest with a budget worth keeping, now and then. */}
        <View style={styles.gutter}>
          <BackupNudge />
        </View>
      </ScrollView>

      {/* Logging what is spent is the one thing done every day. */}
      {!b.isNew && !nothingYet && (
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
      {!b.isNew && !checklist.active && !nothingYet && b.isThisMonth && (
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
      maxWidth: "100%",
      gap: 6,
      marginTop: 12,
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 999,
      borderCurve: "continuous",
    },
    lineText: { fontSize: 14, fontWeight: "500", textAlign: "center", flexShrink: 1 },
    captionRow: { flexDirection: "row", alignItems: "center", gap: 4 },
    numberTap: { alignSelf: "stretch", alignItems: "center" },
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
      borderCurve: "continuous",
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
      borderRadius: 999,
      borderCurve: "continuous",
      paddingVertical: 13,
      paddingHorizontal: 28,
    },
    buttonText: { fontSize: 16, fontWeight: "700", color: colors.buttonText },
  });
