import React, { useMemo, useState } from "react";
import Animated, { FadeIn } from "react-native-reanimated";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "../components/ui/Text";
import { PressableScale } from "../components/ui/PressableScale";
import { ProgressBar } from "../components/ui/ProgressBar";
import { AnimatedAmount } from "../components/ui/AnimatedAmount";
import { MonthSwitcher } from "../components/MonthSwitcher";
import { BackupNudge } from "../components/BackupNudge";
import { cardDueDate, cardDueDay, cardOwed } from "../services/creditCard";
import { TransactionRow } from "../components/TransactionRow";
import { useBillPayment } from "../hooks/useBillPayment";
import { useCarryInto, useCarryOverSetting } from "../hooks/useCarryOver";
import { summarizeMonth, toCents, useMonthData } from "../hooks/useMonthData";
import { behindOf, isRefund, keptBack, readingOn, spendableToday } from "../services/monthSummary";
import {
  isAutoPaid,
  isExpectedIncome,
  isOccurrence,
} from "../services/recurring";
import { useToday } from "../hooks/useToday";
import { useTodayWidget } from "../hooks/useTodayWidget";
import { useSavingsGoal } from "../hooks/useSavingsGoal";
import { goalFor, monthIndexOf } from "../services/savingsPlan";
import { carryInto } from "../services/savings";
import { SavingsJar } from "../components/ui/SavingsJar";
import { useData } from "../contexts/DataContext";
import { useDeleteTransaction } from "../hooks/useDeleteTransaction";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";
import { Card, GlassFill, glassClear } from "../components/ui/Card";
import { useCurrency } from "../contexts/CurrencyContext";
import { useSelectedMonth } from "../contexts/SelectedMonthContext";
import { tapFeedback } from "../utils/feedback";

interface BudgetScreenProps {
  navigation: any;
}

export const BudgetScreen: React.FC<BudgetScreenProps> = ({ navigation }) => {
  const { colors, glass } = useTheme();
  const { t, i18n } = useTranslation();
  const { formatCurrency, getCurrencySymbol, isCurrencySymbolAfter, selectedCurrency } =
    useCurrency();
  const { selectedMonth } = useSelectedMonth();
  const month = useMonthData(selectedMonth);
  const { income, expenses, totalExpenses } = month;
  const totalIncome = month.totalIncome;
  // Changes when the day does, so "today" figures never go stale.
  const todayKey = useToday();
  // What earlier months left over is savings. It is shown on its own and is
  // never counted as this month's income, so old months cannot change what
  // there is to spend now.
  const savings = useCarryInto(selectedMonth);
  const { setCarryStart } = useCarryOverSetting();
  // The monthly saving, as it is for each month: a change applies from its
  // month on, and months gone by keep what they had.
  const { plan: savingsPlan, goalIn } = useSavingsGoal();
  // Money from earlier months, as recorded by the budget's own history.
  const { carryStart } = useCarryOverSetting();
  const carriedNow = useCarryInto(new Date());
  const goal = goalIn(selectedMonth);
  // How the number was reached, folded away until the card is tapped.
  const [why, setWhy] = useState<null | "today" | "other">(null);
  // A day of the week strip that was tapped, to read its figures.
  const [pickedDay, setPickedDay] = useState<number | null>(null);
  // Paid bills are folded into one row, so the list shrinks as they are paid.
  const [showPaid, setShowPaid] = useState(false);
  const [showReceived, setShowReceived] = useState(false);

  const resetSavings = () =>
    Alert.alert(
      `${t(
        savings < 0 ? "home.savings_behind" : "home.savings"
      )}: ${formatCurrency(Math.abs(savings))}`,
      t("home.savings_reset_message"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("home.savings_reset"),
          style: "destructive",
          onPress: () => {
            // From the month on screen, but never from a month ahead: that
            // would leave out the months between now and then.
            const now = new Date();
            setCarryStart(
              Math.min(
                selectedMonth.getFullYear() * 12 + selectedMonth.getMonth(),
                now.getFullYear() * 12 + now.getMonth()
              )
            );
          },
        },
      ]
    );
  const { transactions, recurringTransactions, hasLoadedOnce } = useData();

  const isThisMonth = useMemo(() => {
    const now = new Date();
    return (
      selectedMonth.getFullYear() === now.getFullYear() &&
      selectedMonth.getMonth() === now.getMonth()
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMonth, todayKey]);

  // Nothing entered for three days: the numbers have probably drifted, so
  // the way to put them right is offered in words, not just the pencil.
  const beenAway = useMemo(() => {
    if (transactions.length === 0) return false;
    const latest = Math.max(
      ...transactions.map(
        (tx: any) => tx.updatedAt || tx.createdAt || tx.date || 0
      )
    );
    return Date.now() - latest > 3 * 24 * 60 * 60 * 1000;
  }, [transactions]);

  // The pencil asks for the balance; what that leaves to spend is worked
  // out there, for the same figure the card shows.
  const catchUp = () => navigation.navigate("CatchUp");

  // Nothing has ever been entered: show a single first step, nothing else.
  // (Only once loading has finished, so someone with data never sees it.)
  const isNew =
    hasLoadedOnce &&
    transactions.length === 0 &&
    recurringTransactions.length === 0;

  // The last seven days for the strip on the headline card: what was spent
  // each day against the amount there was for that day, with whatever had
  // rolled over by then. Each is read by the same sum as today's number, as
  // it stood at the end of that day. A day with nothing entered is shown as
  // blank, not as a good day.
  const lastWeek = useMemo(() => {
    const now = new Date();
    const thisMonth = now.getFullYear() * 12 + now.getMonth();
    const months = new Map<
      number,
      {
        income: any[];
        expenses: any[];
        left: number;
        keptBack: number;
        usedBefore: boolean;
        carried: number;
      }
    >();
    const monthOf = (year: number, monthIndex: number) => {
      const key = year * 12 + monthIndex;
      let info = months.get(key);
      if (!info) {
        const summary = summarizeMonth(
          transactions,
          recurringTransactions,
          year,
          monthIndex
        );
        // The saving was kept back on those days too, last month's included,
        // at the amount that month had.
        const monthGoal = goalFor(savingsPlan, key);
        const kept = keptBack(monthGoal, summary.totalIncome);
        // Money from earlier months, as that month's card counted it.
        const carried = carryInto(
          transactions,
          recurringTransactions,
          carryStart,
          key,
          now
        );
        info = {
          income: summary.income,
          expenses: summary.expenses,
          usedBefore: summary.usedBefore,
          keptBack: kept,
          left: toCents(
            summary.totalIncome -
              summary.totalExpenses -
              kept +
              behindOf(summary.income, summary.expenses, carried)
          ),
          carried,
        };
        months.set(key, info);
      }
      return info;
    };

    return Array.from({ length: 7 }, (_, index) => {
      const day = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - (6 - index)
      );
      const info = monthOf(day.getFullYear(), day.getMonth());
      const reading = readingOn(
        info.income,
        info.expenses,
        info.left,
        day,
        info.usedBefore,
        info.keptBack,
        info.carried
      );
      return {
        key: day.getTime(),
        letter: day
          .toLocaleDateString(i18n.language, { weekday: "narrow" })
          .toUpperCase(),
        label: day.toLocaleDateString(i18n.language, { weekday: "long" }),
        spent: reading.spent,
        allowance: reading.allowance,
        logged: reading.logged,
        isToday: index === 6,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, recurringTransactions, savingsPlan, carryStart, i18n.language, todayKey, selectedCurrency]);
  const deleteTransaction = useDeleteTransaction();
  const { isPaid, togglePaid } = useBillPayment();
  // What is owed on credit cards now: shown among this month's bills once
  // a card is in use. Already counted as spent, so not held back again.
  const card = useMemo(
    () => cardOwed(transactions, recurringTransactions, new Date()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, recurringTransactions, todayKey]
  );
  const showCard = isThisMonth && card.inUse;
  const openCard = () => {
    tapFeedback();
    navigation.navigate("Card");
  };
  const styles = useMemo(() => makeStyles(colors), [colors]);

  // Repeating expenses are the month's bills: set aside before anything else.
  // Unpaid ones come first, the next one due on top.
  const bills = expenses
    .filter((tx) => tx.recurringTransactionId)
    .sort(
      (a, b) =>
        Number(isPaid(a)) - Number(isPaid(b)) ||
        (a.date || 0) - (b.date || 0) ||
        (Number(b.amount) || 0) - (Number(a.amount) || 0)
    );
  const unpaidBills = bills.filter((tx) => !isPaid(tx));
  // Done things read the other way round: the one paid last on top, as
  // in the Received fold under Money in.
  const paidBills = bills
    .filter(isPaid)
    .sort((a, b) => (b.date || 0) - (a.date || 0));
  const paidCount = paidBills.length;
  const paidTotal = paidBills.reduce(
    (total, tx) => total + (Number(tx.amount) || 0),
    0
  );
  const allPaid = bills.length > 0 && paidCount === bills.length;
  // Once paid, a bill counts as spent; until then it is money set aside.
  const unpaidTotal = bills
    .filter((tx) => !isPaid(tx))
    .reduce((total, tx) => total + (Number(tx.amount) || 0), 0);
  const billsTotal = bills.reduce(
    (total, tx) => total + (Number(tx.amount) || 0),
    0
  );

  // The monthly saving is kept back first, like a bill, for this month and
  // the ones ahead. Months already gone are shown as they were.
  const monthLeft = toCents(totalIncome - totalExpenses);
  const isPastMonth = useMemo(() => {
    const now = new Date();
    return (
      selectedMonth.getFullYear() * 12 + selectedMonth.getMonth() <
      now.getFullYear() * 12 + now.getMonth()
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMonth, todayKey]);
  const setAside = isPastMonth ? 0 : keptBack(goal, totalIncome);
  // Earlier months overspent: this month makes it up (see behindOf).
  const behind = isThisMonth ? behindOf(income, expenses, carriedNow) : 0;
  const left = toCents(monthLeft - setAside + behind);
  // Spending past what is left eats into the saving before it is "over".
  const savingsUsed = Math.min(Math.max(-left, 0), setAside);
  const intoSavings = setAside > 0 && left < 0 && monthLeft >= 0;

  const isOver = left < 0;
  const spentRatio =
    totalIncome > 0 ? Math.min(totalExpenses / totalIncome, 1) : 0;

  // The one number for the current month: what can still be spent today.
  // Repeating bills are already set aside in `left`; what remains is spread
  // evenly over the days that are left, today included.
  const today = useMemo(() => {
    const now = new Date();
    const isCurrentMonth =
      selectedMonth.getFullYear() === now.getFullYear() &&
      selectedMonth.getMonth() === now.getMonth();
    if (!isCurrentMonth || totalIncome <= 0) return null;

    // Income that has not arrived yet is held back: see spendableToday.
    // Money from earlier months that the budget's history records is part
    // of what is in hand; nothing else from before is assumed.
    return spendableToday(
      income,
      expenses,
      left,
      now,
      month.usedBefore,
      setAside,
      carriedNow
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // The currency too: amounts are rounded to its decimals.
  }, [selectedMonth, totalIncome, income, expenses, left, todayKey, month.usedBefore, setAside, carriedNow, selectedCurrency]);

  // More income is on its way and nothing is in hand until it arrives.
  const tight = !!today?.waiting && today.waiting.inHand <= 0;
  const payday = today?.waiting
    ? new Date(today.waiting.until).toLocaleDateString(i18n.language, {
        month: "short",
        day: "numeric",
      })
    : "";

  // The home-screen widget shows the same number, from the same figures.
  // It always follows the current month, whichever month is on screen, so
  // a change made anywhere in the app reaches it straight away.
  const thisMonthDate = useMemo(
    () => new Date(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [todayKey]
  );
  const current = useMonthData(thisMonthDate);
  const widgetMonth = useMemo(() => {
    const currentGoal = goalFor(savingsPlan, monthIndexOf(thisMonthDate));
    const kept =
      keptBack(currentGoal, current.totalIncome);
    return {
      income: current.income,
      expenses: current.expenses,
      left: toCents(
        current.totalIncome -
          current.totalExpenses -
          kept +
          behindOf(current.income, current.expenses, carriedNow)
      ),
      saving: kept,
      usedBefore: current.usedBefore,
      hasIncome: current.totalIncome > 0,
      carried: carriedNow,
    };
  }, [current, savingsPlan, thisMonthDate, carriedNow, selectedCurrency]);
  useTodayWidget(widgetMonth, String(todayKey));

  // Income of the current month that is still to come (a paycheck later
  // this month). It is listed, but not counted as money in until its day.
  const expectedIncome = useMemo(() => {
    const now = new Date();
    const ahead =
      selectedMonth.getFullYear() * 12 +
      selectedMonth.getMonth() -
      (now.getFullYear() * 12 + now.getMonth());
    // A month ahead is all plan; nothing in it is singled out.
    if (ahead > 0) return [];
    // A month gone by: pay that waited to be confirmed and never was.
    return income.filter((tx) => isExpectedIncome(tx, now));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMonth, income, todayKey]);
  // Refunds are spending taken back: they are listed on the Expenses tab,
  // not here as income.
  const earnedIncome = income.filter((tx) => !tx.isAdjustment && !isRefund(tx));
  // Repeating income is ticked when it arrives, like a bill when it is
  // paid; until then it is expected, not received.
  const isTickable = (tx: any) =>
    !!(
      tx.awaitsConfirming ||
      (tx.paidByCheck && tx.recurringTransactionId) ||
      // On direct deposit: the circle ticks itself when the day comes.
      (tx.autoPay && isOccurrence(tx))
    );
  // Income that has arrived folds away, as paid bills do: ticked pay, pay
  // from before ticking began, and income added by hand. What is left in
  // view is what is still to come or still to tick.
  const isTicked = (tx: any) =>
    !expectedIncome.includes(tx) &&
    !(isTickable(tx) && isOccurrence(tx) && !isAutoPaid(tx)) &&
    new Date(tx.date).getTime() <= Date.now();
  // Soonest first: the next payday is the one that matters.
  const openIncome = earnedIncome
    .filter((tx) => !isTicked(tx))
    .sort((a, b) => a.date - b.date);
  const tickedIncome = earnedIncome.filter(isTicked);
  const tickedTotal = tickedIncome.reduce(
    (total, tx) => total + (Number(tx.amount) || 0),
    0
  );
  // A correction is shown on its own: more (+) or less (−) than the
  // entries add up to.
  const signed = (value: number) =>
    `${value < 0 ? "−" : "+"}${formatCurrency(Math.abs(value))}`;
  const pendingIncome = toCents(
    expectedIncome.reduce((total, tx) => total + (Number(tx.amount) || 0), 0)
  );

  // Ticking pay before its day counts it as money in hand at once, so
  // that is asked about first: a slip here makes today's amount too big.
  const tickIncome = (transaction: any) => {
    const now = new Date();
    const tomorrow = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1
    ).getTime();
    const early = isOccurrence(transaction) && transaction.date >= tomorrow;
    if (!early) {
      togglePaid(transaction);
      return;
    }
    Alert.alert(
      t("home.early_income_title"),
      t("home.early_income_message", {
        amount: formatCurrency(Number(transaction.amount) || 0),
        date: new Date(transaction.date).toLocaleDateString(i18n.language, {
          weekday: "short",
          month: "short",
          day: "numeric",
        }),
      }),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("home.received"), onPress: () => togglePaid(transaction) },
      ]
    );
  };

  const shortDate = (date: number) =>
    new Date(date).toLocaleDateString(i18n.language, {
      month: "short",
      day: "numeric",
    });

  // Whole calendar days from today to `date`: 0 today, 1 tomorrow, -1
  // yesterday. Rounded, so a clock change in between does not matter.
  const daysUntil = (date: number) => {
    const now = new Date();
    const day = new Date(date);
    return Math.round(
      (new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime() -
        new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) /
        86400000
    );
  };
  // When pay still to come arrives, counted in days.
  const arrivesText = (date: number) => {
    const days = daysUntil(date);
    if (days < -1) return t("home.late_days", { count: -days });
    if (days === -1) return t("home.late_yesterday");
    if (days === 0) return t("home.arrives_today");
    if (days === 1) return t("home.arrives_tomorrow");
    return t("home.arrives_in", { count: days });
  };

  const incomeRow = (transaction: any, index: number, isLast: boolean) => (
            <TransactionRow
              key={transaction.id || index}
              transaction={transaction}
              {...(isTickable(transaction)
                ? {
                    paid: !isOccurrence(transaction) || isAutoPaid(transaction),
                    onTogglePaid: () => tickIncome(transaction),
                    toggleLabel: t("home.received"),
                  }
                : {})}
              subtitle={
                expectedIncome.includes(transaction)
                  ? // How far off it is, in days: "Arrives in 5 days".
                    arrivesText(transaction.date)
                  : isTicked(transaction)
                  ? // In the Received fold: when it came in.
                    `${t("home.received")} · ${shortDate(transaction.date)}`
                  : transaction.description
                  ? transaction.category
                  : undefined
              }
              isLast={isLast}
              onDelete={() => deleteTransaction(transaction)}
              onPress={() => editTransaction(transaction)}
            />
  );

  // When an unpaid bill is due, in the words that matter: today, tomorrow,
  // or already past. Further off, the date is enough.
  const billDue = (tx: any): { text: string; color?: string } => {
    const date = new Date(tx.date).toLocaleDateString(i18n.language, {
      month: "short",
      day: "numeric",
    });
    if (tx.autoPay) return { text: t("home.autopay_on", { date }) };
    if (!isThisMonth) return { text: t("home.due", { date }) };
    const startOf = (value: Date) =>
      new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
    const days = Math.round(
      (startOf(new Date(tx.date)) - startOf(new Date())) / 86400000
    );
    if (days < 0) return { text: t("home.overdue", { date }), color: colors.warning };
    if (days === 0) return { text: t("home.due_today"), color: colors.warning };
    if (days === 1) return { text: t("home.due_tomorrow") };
    return { text: t("home.due", { date }) };
  };

  // The sum behind today's number, line by line. It follows whichever of
  // the two limits is in force: the month's plan, or what is in hand until
  // the next payday.
  // Below nothing (refunds larger than the spending), shown as money back,
  // so the rows still add up.
  const minus = (value: number) =>
    toCents(value) > 0
      ? `−${formatCurrency(value)}`
      : toCents(value) < 0
      ? `+${formatCurrency(-value)}`
      : formatCurrency(0);
  // Each of the two figures has its own sum, and each sum ends in exactly
  // the number and the label that are on the card.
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
        t(waiting.short > 0 ? "home.short_until" : "home.until_date", {
          date: payday,
        }),
        formatCurrency(waiting.short),
        true
      );
    } else if (why === "today" && today.roll) {
      // Keeping under the daily amount: the unspent part came with you.
      // In whole cents, so the rows add up to the figure on the card.
      row(t("home.each_day"), formatCurrency(toCents(today.roll.each)));
      row(
        t("home.rolled_over"),
        signed(toCents(today.perDay) - toCents(today.roll.each))
      );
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
        row(
          t("home.spent_before_today"),
          minus(month.spent - billsTotal - today.spentToday)
        );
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
      row(
        t("home.arriving_on", { date: payday }),
        `+${formatCurrency(waiting.arriving)}`
      );
      row(t("home.spent_paid"), minus(waiting.paid));
      row(
        laterDate
          ? t("home.bills_before", { date: laterDate })
          : t("home.bills_to_pay"),
        minus(waiting.dueByThen)
      );
      correction(waiting.correction);
      if (waiting.savingAfter > 0) {
        row(t("home.savings"), minus(waiting.savingAfter));
      }
      row(
        t("home.after_date", { date: payday }),
        formatCurrency(waiting.afterPay),
        true
      );
    } else if (waiting && !tight) {
      // What is in hand until the next pay.
      row(t("home.money_in_so_far"), formatCurrency(waiting.received));
      if (waiting.carried) row(t("home.savings_note"), signed(waiting.carried));
      row(t("home.spent_paid"), minus(waiting.paid));
      row(t("home.bills_before", { date: payday }), minus(waiting.dueFirst));
      correction(waiting.correction);
      if (waiting.saving > 0) row(t("home.savings"), minus(waiting.saving));
      row(
        t("home.until_date", { date: payday }),
        formatCurrency(waiting.inHand),
        true
      );
    } else {
      // The whole month.
      monthRows();
      // Bills have their own row above: this is the rest of the spending,
      // named so it is not mistaken for the Expenses tab's "Spent".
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
  const picked = lastWeek.find((day) => day.key === pickedDay && !day.isToday);

  const billRow = (transaction: any, index: number, isLast: boolean) => {
    const due = isPaid(transaction) ? null : billDue(transaction);
    return (
      <TransactionRow
        key={transaction.id || index}
        transaction={transaction}
        subtitle={
          due
            ? due.text
            : // In the Paid fold: when it was paid.
              `${t(isAutoPaid(transaction) ? "home.paid_auto" : "home.paid")} · ${shortDate(
                transaction.date
              )}`
        }
        subtitleColor={due?.color}
        paid={isPaid(transaction)}
        onTogglePaid={() => togglePaid(transaction)}
        isLast={isLast}
        onDelete={() => deleteTransaction(transaction)}
        onPress={() => editTransaction(transaction)}
      />
    );
  };

  const addTransaction = (type: "income" | "expense") =>
    navigation.navigate("AddTransaction", {
      type,
      // Income is usually a monthly paycheck; one switch turns that off.
      repeats: type === "income",
      selectedMonth: selectedMonth.getTime(),
    });

  const editTransaction = (transaction: any) =>
    navigation.navigate("AddTransaction", {
      type: transaction.type,
      editMode: true,
      transaction,
    });

  const addBill = () =>
    navigation.navigate("AddTransaction", {
      type: "expense",
      repeats: true,
      selectedMonth: selectedMonth.getTime(),
    });

  const barColor = (ratio: number) =>
    ratio > 1 ? colors.error : ratio >= 0.8 ? colors.warning : colors.primary;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
    <MonthSwitcher />
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* The headline */}
      {totalIncome <= 0 ? (
        // Nothing to work from yet: one clear first step.
        <PressableScale
          haptic
          onPress={() => addTransaction("income")}
          style={[styles.card, styles.start, glass ? glassClear : {}]}
        >
          <GlassFill radius={20} />
          <View style={styles.startIcon}>
            <Ionicons name="wallet" size={26} color={colors.primary} />
          </View>
          <Text style={styles.startText}>{t("home.no_income")}</Text>
          <View style={styles.button}>
            <Text style={styles.buttonText}>{t("home.add_income")}</Text>
          </View>
          {/* What setting up takes, so the first step is not the only one
              in sight: money in, then bills, then what gets spent. */}
          {isNew && (
            <View style={styles.steps}>
              {[t("home.money_in"), t("home.bills"), t("budget.spent")].map(
                (label, index) => (
                  <View key={label} style={styles.step}>
                    <View
                      style={[
                        styles.stepDot,
                        index === 0 && { backgroundColor: colors.primary },
                      ]}
                    >
                      <Text
                        style={[
                          styles.stepNumber,
                          index === 0 && { color: colors.buttonText },
                        ]}
                      >
                        {index + 1}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.stepLabel,
                        index === 0 && { color: colors.text },
                      ]}
                      numberOfLines={1}
                    >
                      {label}
                    </Text>
                  </View>
                )
              )}
            </View>
          )}
        </PressableScale>
      ) : today ? (
        <PressableScale
          onPress={() => {
            tapFeedback();
            setWhy((open) => (open ? null : "today"));
          }}
          scaleTo={0.985}
          accessibilityState={{ expanded: !!why }}
          style={[styles.card, styles.todayCard]}
        >
          <View style={styles.cardTop}>
            <View style={styles.captionRow}>
              <Text style={[styles.caption, styles.onColor, { opacity: 0.85 }]}>
                {t(tight ? "home.none_left" : "home.left_to_spend")}
              </Text>
              <Ionicons
                name={why ? "chevron-up" : "chevron-down"}
                size={14}
                color="rgba(255,255,255,0.8)"
              />
            </View>
          </View>
          {/* The two answers side by side: what is left for today, and what
              is left for the whole month. */}
          <View style={styles.figures}>
            <Pressable
              style={styles.figureMain}
              onPress={() => {
                tapFeedback();
                setWhy((open) => (open === "today" ? null : "today"));
              }}
            >
              {/* Nothing in hand until payday (a big purchase, say): two
                  zeros would explain nothing, so show how far short it is
                  and, beside it, what the month has once the pay arrives. */}
              <AnimatedAmount
                value={tight ? today.waiting!.short : Math.abs(today.left)}
                // Short until payday is shown with a minus, so the amber
                // figure cannot be read as money to spend. (Over for today
                // already says so in its label: "Over today by".)
                format={
                  tight && today.waiting!.short > 0
                    ? (value: number) => `−${formatCurrency(value)}`
                    : formatCurrency
                }
                style={[
                  styles.figureAmount,
                  {
                    color:
                      (tight ? today.waiting!.short > 0 : today.left < 0)
                        ? "#fbbf24"
                        : "#ffffff",
                  },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
              />
              <Text style={[styles.figureLabel, styles.onColor]}>
                {tight
                  ? t(
                      today.waiting!.short > 0
                        ? "home.short_until"
                        : "home.until_date",
                      { date: payday }
                    )
                  : today.left < 0
                  ? t("home.today_over")
                  : t("home.today")}
              </Text>
            </Pressable>
            <View style={styles.figureDivider} />
            <Pressable
              style={styles.figure}
              onPress={() => {
                tapFeedback();
                setWhy((open) => (open === "other" ? null : "other"));
              }}
            >
              {/* While more income is still on its way, this is what is in
                  hand until it arrives, not the whole month's plan. */}
              <AnimatedAmount
                value={
                  tight
                    ? today.waiting!.afterPay
                    : today.waiting
                    ? today.waiting.inHand
                    : left
                }
                format={formatCurrency}
                style={[styles.figureSmall, styles.onColor]}
                numberOfLines={1}
                adjustsFontSizeToFit
              />
              <Text style={[styles.figureLabel, styles.onColor]}>
                {tight
                  ? t("home.after_date", { date: payday })
                  : today.waiting
                  ? t("home.until_date", { date: payday })
                  : t("home.this_month")}
              </Text>
            </Pressable>
          </View>
          {/* The last seven days as a row of small glasses, each filling
              with what was spent out of that day's amount. Today's is the
              bright one, so it doubles as today's progress; a day that went
              over is amber. */}
          <View style={styles.week}>
            {lastWeek.map((day) => {
              const spent = day.isToday ? today.spentToday : day.spent;
              const allowance = day.isToday ? today.perDay : day.allowance;
              const over = toCents(spent) > toCents(allowance);
              const fill =
                allowance > 0 ? Math.min(spent / allowance, 1) : spent > 0 ? 1 : 0;
              return (
                <Pressable
                  key={day.key}
                  style={styles.weekDay}
                  hitSlop={{ top: 8, bottom: 8 }}
                  onPress={() => {
                    tapFeedback();
                    setPickedDay(
                      day.isToday || day.key === pickedDay ? null : day.key
                    );
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${day.label}: ${formatCurrency(spent)}`}
                >
                  <View
                    style={[
                      styles.glass,
                      (picked ? day.key === picked.key : day.isToday) &&
                        styles.glassToday,
                    ]}
                  >
                    <View
                      style={{
                        height: `${Math.max(fill * 100, spent > 0 ? 12 : 0)}%`,
                        backgroundColor: over ? "#fbbf24" : "#ffffff",
                        opacity: day.isToday || over ? 1 : 0.7,
                      }}
                    />
                  </View>
                  <Text
                    style={[
                      styles.weekLetter,
                      styles.onColor,
                      { opacity: day.isToday ? 1 : 0.65 },
                    ]}
                  >
                    {day.letter}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {/* One line of words under it: more income on its way when there
              is some, otherwise today's spending so far. */}
          <View style={styles.monthLine}>
            {today.waiting && !picked && (
              <Ionicons name="time" size={15} color="#ffffff" />
            )}
            <Text
              style={[styles.heroNote, styles.onColor, { flex: 1 }]}
              numberOfLines={2}
            >
              {!picked &&
              today.waiting &&
              today.waiting.short > 0 &&
              !today.waiting.correction &&
              !today.waiting.carried
                ? // Short only because nothing is known about money from
                  // before this month: say how to tell the app.
                  t("home.balance_hint")
                : picked
                ? t("home.spent_day_of", {
                    day: picked.label,
                    spent: formatCurrency(picked.spent),
                    perDay: formatCurrency(picked.allowance),
                  })
                : today.waiting
                ? t(
                    today.waiting.late
                      ? "home.pay_late"
                      : daysUntil(today.waiting.date) <= 1
                      ? "home.pay_arrives_tomorrow"
                      : "home.pay_arrives_in",
                    {
                      name: today.waiting.name,
                      amount: formatCurrency(today.waiting.amount),
                      count: daysUntil(today.waiting.date),
                      date: new Date(today.waiting.date).toLocaleDateString(
                        i18n.language,
                        { weekday: "short", month: "short", day: "numeric" }
                      ),
                    }
                  )
                : today.roll
                ? t("home.rolled_note", {
                    spent: formatCurrency(today.spentToday),
                    perDay: formatCurrency(today.perDay),
                    rolled: formatCurrency(today.roll.rolledOver),
                  })
                : t("home.spent_today_of", {
                    spent: formatCurrency(today.spentToday),
                    perDay: formatCurrency(today.perDay),
                  })}
            </Text>
          </View>
          {why && (
            <Animated.View
              key={why}
              entering={FadeIn.duration(180)}
              style={styles.why}
            >
              {whyRows.map((row, index) => (
                <View
                  key={`${index}-${row.label}`}
                  style={[styles.whyRow, row.strong && styles.whyStrong]}
                >
                  <Text
                    style={[
                      styles.whyLabel,
                      styles.onColor,
                      row.strong && styles.whyBold,
                    ]}
                    numberOfLines={1}
                  >
                    {row.label}
                  </Text>
                  <Text
                    style={[
                      styles.whyValue,
                      styles.onColor,
                      row.strong && styles.whyBold,
                    ]}
                  >
                    {row.value}
                  </Text>
                </View>
              ))}
            </Animated.View>
          )}
          {/* The two things to do with the number, part of the same card:
              check a purchase before buying, and put the number right
              from the bank balance instead of logging every purchase.
              After a few quiet days the second one is marked. */}
          <View style={styles.actions}>
            <Pressable
              onPress={() => {
                tapFeedback();
                navigation.navigate("Afford");
              }}
              accessibilityRole="button"
              style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
            >
              <Ionicons name="pricetag" size={16} color="#ffffff" />
              <Text style={styles.actionText} numberOfLines={1} adjustsFontSizeToFit>
                {t("home.afford_button")}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                tapFeedback();
                catchUp();
              }}
              accessibilityRole="button"
              accessibilityHint={beenAway ? t("home.catch_up_nudge") : undefined}
              style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
            >
              <Ionicons name="wallet" size={16} color="#ffffff" />
              <Text style={styles.actionText} numberOfLines={1} adjustsFontSizeToFit>
                {t("home.update_balance")}
              </Text>
              {beenAway && <View style={styles.actionDot} />}
            </Pressable>
          </View>
        </PressableScale>
      ) : (
        <Card style={styles.card}>
          <Text style={[styles.caption, { marginTop: 10 }]}>
            {intoSavings
              ? t("home.into_savings")
              : isOver
              ? t("home.over_by")
              : t("home.left_to_spend")}
          </Text>
          {/* Dipping into the saving shows how far into it; a month that is
              over even without the saving shows that overspend alone (the
              lost saving is shown on the jar, not added on top here). */}
          <AnimatedAmount
            value={Math.abs(isOver && !intoSavings ? monthLeft : left)}
            format={formatCurrency}
            style={[
              styles.hero,
              isOver && {
                color: intoSavings ? colors.warning : colors.error,
              },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          />
          <ProgressBar
            ratio={isOver ? 1 : spentRatio}
            color={
              intoSavings
                ? colors.warning
                : isOver
                ? colors.error
                : barColor(spentRatio)
            }
            trackColor={colors.surfaceSecondary}
          />
          <View style={styles.totals}>
            <View style={{ flex: 1 }}>
              <Text style={styles.caption}>{t("budget.income")}</Text>
              <Text style={[styles.total, { color: colors.success }]}>
                {formatCurrency(month.earned)}
              </Text>
            </View>
            <View style={{ flex: 1, alignItems: "flex-end" }}>
              <Text style={styles.caption}>{t("budget.spent")}</Text>
              {/* Money that has actually gone out: everyday spending and
                  paid bills, the same figure as on the Expenses tab. Bills
                  still to pay are in the Bills section. */}
              <Text style={styles.total}>
                {formatCurrency(toCents(month.spent - unpaidTotal))}
              </Text>
            </View>
          </View>
          {isThisMonth && (
            <Pressable
              onPress={catchUp}
              hitSlop={8}
              style={({ pressed }) => [
                styles.fixLink,
                pressed && { opacity: 0.5 },
              ]}
            >
              <Ionicons name="sync" size={15} color={colors.primary} />
              <Text style={styles.linkText}>{t("home.catch_up_title")}</Text>
            </Pressable>
          )}
        </Card>
      )}

      {/* For a guest with a budget worth keeping, now and then. */}
      <BackupNudge />

      {/* A brand-new account sees only the one first step above. The
          sections appear once there is something to put in them. */}
      {!isNew && (
        <>
      {/* Top to bottom the sections read as the sum behind the number
          above: money in, less bills, less savings. Pay waiting to be
          ticked is also the first thing to see, not the last. */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>
          {t("home.money_in")}
          {totalIncome > 0 && (
            <Text
              style={[
                styles.sectionTotal,
                pendingIncome <= 0 &&
                  (isThisMonth || isPastMonth) && { color: colors.success },
              ]}
            >
              {"  "}
              {/* As with bills: the figure describes the rows showing. */}
              {pendingIncome > 0
                ? t("home.to_come", { amount: formatCurrency(pendingIncome) })
                : isThisMonth || isPastMonth
                ? `✓ ${t("home.all_received_short")}`
                : // A month ahead is all plan: just what it adds up to.
                  formatCurrency(toCents(month.earned))}
            </Text>
          )}
        </Text>
        <Pressable
          onPress={() => addTransaction("income")}
          hitSlop={10}
          style={({ pressed }) => [styles.link, pressed && { opacity: 0.5 }]}
        >
          <Ionicons name="add" size={18} color={colors.primary} />
          <Text style={styles.linkText}>{t("common.add")}</Text>
        </Pressable>
      </View>
      <Card style={styles.card}>
        {earnedIncome.length === 0 ? (
          <Pressable
            onPress={() => addTransaction("income")}
            style={styles.empty}
          >
            <Text style={[styles.emptyText, { color: colors.primary }]}>
              {t("home.add_income")}
            </Text>
          </Pressable>
        ) : (
          <>
            {openIncome.map((transaction, index) =>
              incomeRow(
                transaction,
                index,
                index === openIncome.length - 1 && tickedIncome.length === 0
              )
            )}
            {tickedIncome.length > 0 && (
              <Pressable
                onPress={() => {
                  tapFeedback();
                  setShowReceived((open) => !open);
                }}
                accessibilityRole="button"
                accessibilityState={{ expanded: showReceived }}
                style={({ pressed }) => [
                  styles.paidFold,
                  showReceived && styles.divider,
                  pressed && { opacity: 0.6 },
                ]}
              >
                <Ionicons
                  name="checkmark-circle"
                  size={20}
                  color={colors.success}
                />
                <Text style={styles.expectedLabel}>
                  {t("home.received")} · {tickedIncome.length}
                </Text>
                <Text style={styles.expectedAmount}>
                  +{formatCurrency(tickedTotal)}
                </Text>
                <Ionicons
                  name={showReceived ? "chevron-up" : "chevron-down"}
                  size={16}
                  color={colors.textTertiary}
                />
              </Pressable>
            )}
            {showReceived &&
              tickedIncome.map((transaction, index) =>
                incomeRow(
                  transaction,
                  index,
                  index === tickedIncome.length - 1
                )
              )}
          </>
        )}
      </Card>

      {/* Bills: repeating expenses */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>
          {t("home.bills")}
          {bills.length > 0 && (
            <Text
              style={[
                styles.sectionTotal,
                allPaid && { color: colors.success },
              ]}
            >
              {"  "}
              {/* The figure always describes the rows that are showing. */}
              {allPaid
                ? `✓ ${t("home.all_paid_short")}`
                : t("home.to_pay", { amount: formatCurrency(unpaidTotal) })}
            </Text>
          )}
        </Text>
        <Pressable
          onPress={addBill}
          hitSlop={10}
          style={({ pressed }) => [styles.link, pressed && { opacity: 0.5 }]}
        >
          <Ionicons name="add" size={18} color={colors.primary} />
          <Text style={styles.linkText}>{t("common.add")}</Text>
        </Pressable>
      </View>
      <Card style={styles.card}>
        {showCard && (
          <TransactionRow
            transaction={{
              id: "credit-card",
              type: "expense",
              amount: Math.abs(card.owed),
              description: t("home.card_title"),
              category: "Credit Card",
            }}
            subtitle={
              card.owed > 0
                ? t("home.card_due", {
                    date: shortDate(cardDueDate(new Date(), cardDueDay(transactions))),
                  })
                : card.owed < 0
                ? t("home.card_credit")
                : t("home.card_nothing_owed")
            }
            paid={card.owed <= 0}
            onTogglePaid={openCard}
            onPress={openCard}
            isLast={bills.length === 0}
          />
        )}
        {bills.length === 0 ? (
          showCard ? null : (
          <Pressable onPress={addBill} style={styles.empty}>
            <Text style={styles.emptyText}>{t("home.bills_hint")}</Text>
          </Pressable>
          )
        ) : (
          <>
            {unpaidBills.map((transaction, index) =>
              billRow(
                transaction,
                index,
                index === unpaidBills.length - 1 && paidCount === 0
              )
            )}
            {paidCount > 0 && (
              <Pressable
                onPress={() => {
                  tapFeedback();
                  setShowPaid((open) => !open);
                }}
                accessibilityRole="button"
                accessibilityState={{ expanded: showPaid }}
                style={({ pressed }) => [
                  styles.paidFold,
                  showPaid && styles.divider,
                  pressed && { opacity: 0.6 },
                ]}
              >
                <Ionicons
                  name="checkmark-circle"
                  size={20}
                  color={colors.success}
                />
                <Text style={styles.expectedLabel}>
                  {t("home.paid")} · {paidCount}
                </Text>
                <Text style={styles.expectedAmount}>
                  {formatCurrency(paidTotal)}
                </Text>
                <Ionicons
                  name={showPaid ? "chevron-up" : "chevron-down"}
                  size={16}
                  color={colors.textTertiary}
                />
              </Pressable>
            )}
            {showPaid &&
              paidBills.map((transaction, index) =>
                billRow(transaction, index, index === paidBills.length - 1)
              )}
          </>
        )}
      </Card>

      {/* Savings: the monthly amount kept back, and what has built up. */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{t("home.savings")}</Text>
      </View>
      <Card style={styles.card}>
        <Pressable
          // A month gone by keeps the saving it had; this month and the
          // ones ahead can be changed, from the month on screen on.
          onPress={
            isPastMonth
              ? undefined
              : () =>
                  navigation.navigate("SavingsGoal", {
                    month: monthIndexOf(selectedMonth),
                  })
          }
          disabled={isPastMonth}
          accessibilityRole={isPastMonth ? undefined : "button"}
          style={({ pressed }) => [
            styles.jarRow,
            savings !== 0 && styles.divider,
            pressed && { opacity: 0.6 },
          ]}
        >
          {/* The jar is full while the saving is untouched and drains when
              spending eats into it. */}
          <SavingsJar
            level={setAside > 0 ? 1 - savingsUsed / setAside : 0}
            color={savingsUsed > 0 ? colors.warning : colors.primary}
            outline={goal > 0 ? colors.primary : colors.textTertiary}
            empty={goal <= 0}
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.jarTitle}>
              {goal <= 0
                ? t("home.save_invite")
                : setAside > 0
                ? t("home.saving_this_month", { amount: formatCurrency(goal) })
                : t("home.save_title")}
            </Text>
            <Text
              style={[
                styles.jarNote,
                savingsUsed > 0 && { color: colors.warning },
              ]}
            >
              {goal <= 0
                ? t("home.save_invite_note")
                : setAside <= 0
                ? // A past month, or one with no income yet: nothing is being
                  // kept back here, so only the amount is shown.
                  formatCurrency(goal)
                : savingsUsed > 0
                ? t("home.saving_used", {
                    amount: formatCurrency(savingsUsed),
                  })
                : expectedIncome.length > 0 || !isThisMonth
                ? // Part of it is in pay that has not arrived yet: planned
                  // for, but not something to call safe.
                  t("home.saving_on_track")
                : t("home.saving_safe")}
            </Text>
          </View>
          {!isPastMonth && (
            <Ionicons
              name="chevron-forward"
              size={16}
              color={colors.textTertiary}
            />
          )}
        </Pressable>
        {savings !== 0 && (
          <Pressable
            onPress={resetSavings}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.carryRow,
              pressed && { opacity: 0.6 },
            ]}
          >
            {/* Earlier months that overspent are shown as such, in red, not
                hidden: later leftovers go towards making it up. */}
            <Ionicons
              name={savings < 0 ? "alert-circle" : "leaf"}
              size={18}
              color={savings < 0 ? colors.error : colors.primary}
            />
            <Text style={styles.carryLabel} numberOfLines={2}>
              {t(savings < 0 ? "home.savings_behind" : "home.savings_note")}
            </Text>
            <Text
              style={[
                styles.carryAmount,
                { color: savings < 0 ? colors.error : colors.success },
              ]}
            >
              {formatCurrency(Math.abs(savings))}
            </Text>
          </Pressable>
        )}
      </Card>

        </>
      )}
    </ScrollView>

      {/* Logging what you spend is the one thing done every day. */}
      {!isNew && (
      <SafeAreaView
        edges={["bottom", "right"]}
        pointerEvents="box-none"
        style={styles.fabArea}
      >
        <PressableScale
          haptic
          scaleTo={0.92}
          onPress={() =>
            navigation.navigate("QuickAdd", {
              selectedMonth: selectedMonth.getTime(),
            })
          }
          accessibilityRole="button"
          accessibilityLabel={t("home.add_expense")}
          style={styles.fab}
        >
          <Ionicons name="add" size={32} color={colors.buttonText} />
        </PressableScale>
      </SafeAreaView>
      )}
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    content: { padding: 16, paddingTop: 6, paddingBottom: 110 },
    fabArea: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      justifyContent: "flex-end",
      alignItems: "flex-end",
    },
    cardTop: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    fixLink: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginTop: 14,
      paddingBottom: 4,
    },
    jarRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      paddingVertical: 14,
    },
    jarTitle: { fontSize: 17, fontWeight: "700", color: colors.text },
    jarNote: {
      fontSize: 14,
      marginTop: 2,
      color: colors.textSecondary,
    },
    carryRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 56,
    },
    carryLabel: { flex: 1, fontSize: 16, fontWeight: "500", color: colors.text },
    carryAmount: {
      fontSize: 16,
      fontWeight: "700",
      fontVariant: ["tabular-nums"],
    },
    fab: {
      width: 62,
      height: 62,
      borderRadius: 31,
      marginRight: 20,
      marginBottom: 16,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
      shadowColor: colors.shadow,
      shadowOpacity: 0.25,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 6 },
      elevation: 6,
    },
    expectedLabel: {
      flex: 1,
      fontSize: 15,
      fontWeight: "600",
      color: colors.textSecondary,
    },
    expectedAmount: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.textSecondary,
      fontVariant: ["tabular-nums"],
    },
    sectionTotal: {
      fontSize: 15,
      fontWeight: "500",
      color: colors.textSecondary,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 20,
      paddingHorizontal: 18,
      paddingVertical: 8,
      marginBottom: 28,
    },
    caption: { fontSize: 13, fontWeight: "500", color: colors.textSecondary },
    hero: {
      fontSize: 44,
      fontWeight: "800",
      color: colors.text,
      marginTop: 2,
      marginBottom: 14,
      fontVariant: ["tabular-nums"],
    },
    heroNote: { fontSize: 14, opacity: 0.9 },
    totals: { flexDirection: "row", marginTop: 16, marginBottom: 10 },
    total: {
      fontSize: 18,
      fontWeight: "700",
      color: colors.text,
      marginTop: 2,
      fontVariant: ["tabular-nums"],
    },
    sectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 8,
      paddingHorizontal: 4,
    },
    sectionTitle: { fontSize: 19, fontWeight: "700", color: colors.text },
    link: { flexDirection: "row", alignItems: "center" },
    linkText: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.primary,
      marginLeft: 2,
    },
    empty: { paddingVertical: 14, alignItems: "center" },
    emptyText: {
      fontSize: 15,
      lineHeight: 21,
      color: colors.textSecondary,
      textAlign: "center",
    },
    button: {
      marginTop: 14,
      backgroundColor: colors.primary,
      borderRadius: 16,
      paddingVertical: 13,
      paddingHorizontal: 28,
    },
    buttonText: { fontSize: 16, fontWeight: "700", color: colors.buttonText },
    category: { paddingVertical: 14 },
    divider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    categoryTop: { flexDirection: "row", alignItems: "center" },
    showAll: { alignItems: "center", paddingVertical: 14 },
    showAllBorder: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    dot: {
      width: 34,
      height: 34,
      borderRadius: 17,
      marginRight: 12,
      alignItems: "center",
      justifyContent: "center",
    },
    start: { alignItems: "center", paddingVertical: 26 },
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
      paddingHorizontal: 12,
    },
    // Brand green in both themes, dark enough for white text.
    // At the foot of the main card: two equal buttons, light on its colour.
    actions: { flexDirection: "row", gap: 10, marginTop: 16 },
    action: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 7,
      minHeight: 44,
      paddingHorizontal: 10,
      borderRadius: 14,
      backgroundColor: "rgba(255,255,255,0.18)",
    },
    actionPressed: { backgroundColor: "rgba(255,255,255,0.3)" },
    actionText: { fontSize: 15, fontWeight: "600", color: "#ffffff", flexShrink: 1 },
    actionDot: {
      position: "absolute",
      top: 7,
      right: 9,
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: "#fbbf24",
    },
    todayCard: {
      backgroundColor: colors.hero,
      paddingVertical: 18,
      paddingHorizontal: 20,
    },
    figures: {
      flexDirection: "row",
      alignItems: "flex-end",
      marginTop: 6,
      marginBottom: 14,
    },
    figure: { flex: 1 },
    // Today's amount is the answer; the other figure supports it.
    figureMain: { flex: 1.5 },
    figureSmall: {
      fontSize: 22,
      fontWeight: "700",
      fontVariant: ["tabular-nums"],
    },
    captionRow: { flexDirection: "row", alignItems: "center", gap: 4 },
    why: {
      marginTop: 14,
      paddingTop: 8,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: "rgba(255,255,255,0.35)",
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
      borderTopColor: "rgba(255,255,255,0.25)",
    },
    whyLabel: { flex: 1, fontSize: 14, opacity: 0.9 },
    whyValue: { fontSize: 14, fontVariant: ["tabular-nums"], opacity: 0.9 },
    whyBold: { fontWeight: "700", opacity: 1 },
    paidFold: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minHeight: 52,
    },
    steps: { flexDirection: "row", gap: 10, marginTop: 22 },
    step: { flex: 1, alignItems: "center", gap: 6 },
    stepDot: {
      width: 24,
      height: 24,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
    },
    stepNumber: { fontSize: 12, fontWeight: "700", color: colors.textSecondary },
    stepLabel: { fontSize: 12, fontWeight: "600", color: colors.textSecondary },
    figureDivider: {
      width: StyleSheet.hairlineWidth,
      alignSelf: "stretch",
      marginHorizontal: 14,
      backgroundColor: "rgba(255,255,255,0.45)",
    },
    figureAmount: {
      fontSize: 36,
      fontWeight: "800",
      fontVariant: ["tabular-nums"],
    },
    figureLabel: { fontSize: 13, fontWeight: "600", opacity: 0.85, marginTop: 2 },
    monthLine: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginTop: 10,
    },
    week: { flexDirection: "row", gap: 6 },
    weekDay: { flex: 1, alignItems: "center" },
    // A small glass: the fill rises from the bottom.
    glass: {
      alignSelf: "stretch",
      height: 34,
      borderRadius: 9,
      overflow: "hidden",
      justifyContent: "flex-end",
      backgroundColor: "rgba(255,255,255,0.2)",
    },
    glassToday: {
      backgroundColor: "rgba(255,255,255,0.32)",
      borderWidth: 1.5,
      borderColor: "#ffffff",
    },
    weekLetter: { fontSize: 11, fontWeight: "700", marginTop: 4 },
    todayHero: { fontSize: 56, marginBottom: 14 },
    onColor: { color: "#ffffff" },
    breakdown: {
      flexDirection: "row",
      gap: 12,
      marginTop: 18,
      paddingTop: 14,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: "rgba(255,255,255,0.35)",
    },
    breakdownLabel: { fontSize: 12, fontWeight: "500", opacity: 0.8 },
    breakdownValue: {
      fontSize: 16,
      fontWeight: "700",
      marginTop: 2,
      fontVariant: ["tabular-nums"],
    },
    categoryName: {
      flex: 1,
      fontSize: 16,
      fontWeight: "600",
      color: colors.text,
      marginRight: 10,
    },
    categorySpent: {
      fontSize: 15,
      fontWeight: "700",
      color: colors.text,
      fontVariant: ["tabular-nums"],
    },
    categoryLimit: {
      fontSize: 13,
      fontWeight: "500",
      color: colors.textSecondary,
    },
    categoryNote: {
      fontSize: 13,
      color: colors.textSecondary,
      marginTop: 6,
    },
  });
