import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useData } from "../contexts/DataContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useSelectedMonth } from "../contexts/SelectedMonthContext";
import { useBillPayment } from "./useBillPayment";
import { useCarryInto } from "./useCarryOver";
import { toCents, useMonthData } from "./useMonthData";
import { useSavingsGoal } from "./useSavingsGoal";
import { useToday } from "./useToday";
import { behindOf, isFromSavings, isRefund, jarHeldNow, keptBack, spendableToday } from "../services/monthSummary";
import { cardOwed } from "../services/creditCard";
import { isAutoPaid, isExpectedIncome, isOccurrence } from "../services/recurring";

/**
 * The month on screen as the Today and Plan tabs show it: every figure
 * they need, worked out once, in one place. Screens only display these;
 * the sums themselves live in services/monthSummary and friends.
 */
export const useBudgetMonth = () => {
  const { selectedCurrency } = useCurrency();
  const { i18n } = useTranslation();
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
  // The monthly saving, as it is for each month: a change applies from its
  // month on, and months gone by keep what they had.
  const { goalIn } = useSavingsGoal();
  // Money from earlier months, as recorded by the budget's own history.
  const carriedNow = useCarryInto(new Date());
  const goal = goalIn(selectedMonth);
  const { transactions, recurringTransactions, hasLoadedData } = useData();
  const { isPaid, togglePaid } = useBillPayment();

  const isThisMonth = useMemo(() => {
    const now = new Date();
    return (
      selectedMonth.getFullYear() === now.getFullYear() &&
      selectedMonth.getMonth() === now.getMonth()
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMonth, todayKey]);
  const isPastMonth = useMemo(() => {
    const now = new Date();
    return (
      selectedMonth.getFullYear() * 12 + selectedMonth.getMonth() <
      now.getFullYear() * 12 + now.getMonth()
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMonth, todayKey]);

  // Nothing entered for three days: the numbers have probably drifted, so
  // the way to put them right is offered in words.
  const beenAway = useMemo(() => {
    if (transactions.length === 0) return false;
    const latest = Math.max(
      ...transactions.map((tx: any) => tx.updatedAt || tx.createdAt || tx.date || 0)
    );
    return Date.now() - latest > 3 * 24 * 60 * 60 * 1000;
    // The day too: an app left open for days notices it has been quiet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactions, todayKey]);

  // Nothing has ever been entered: a single first step, nothing else.
  // (Only after a load that succeeded: a failed one, offline at start,
  // also leaves the lists empty, and someone with data must not see it.)
  const isNew =
    hasLoadedData && transactions.length === 0 && recurringTransactions.length === 0;

  // What is owed on credit cards now: shown among this month's bills once
  // a card is in use. Already counted as spent, so not held back again.
  const card = useMemo(
    () => cardOwed(transactions, recurringTransactions, new Date()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, recurringTransactions, todayKey]
  );
  const showCard = isThisMonth && card.inUse;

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
  // Done things read the other way round: the one paid last on top.
  const paidBills = bills.filter(isPaid).sort((a, b) => (b.date || 0) - (a.date || 0));
  const paidCount = paidBills.length;
  const paidTotal = paidBills.reduce((total, tx) => total + (Number(tx.amount) || 0), 0);
  const allPaid = bills.length > 0 && paidCount === bills.length;
  // Once paid, a bill counts as spent; until then it is money set aside.
  const unpaidTotal = unpaidBills.reduce((total, tx) => total + (Number(tx.amount) || 0), 0);
  const billsTotal = bills.reduce((total, tx) => total + (Number(tx.amount) || 0), 0);

  // The monthly saving is kept back first, like a bill, for this month and
  // the ones ahead. Months already gone are shown as they were.
  const monthLeft = toCents(totalIncome - totalExpenses);
  const setAside = isPastMonth ? 0 : keptBack(goal, month.savingBase);
  // Earlier months overspent: this month makes it up (see behindOf).
  const behind = isThisMonth ? behindOf(income, expenses, carriedNow) : 0;
  const left = toCents(monthLeft - setAside + behind);
  // Spending past what is left eats into the saving before it is "over".
  const savingsUsed = Math.min(Math.max(-left, 0), setAside);
  const intoSavings = setAside > 0 && left < 0 && monthLeft >= 0;
  const isOver = left < 0;
  const spentRatio = totalIncome > 0 ? Math.min(totalExpenses / totalIncome, 1) : 0;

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
    return spendableToday(income, expenses, left, now, month.usedBefore, setAside, carriedNow);
    // The currency too: amounts are rounded to its decimals.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMonth, totalIncome, income, expenses, left, todayKey, month.usedBefore, setAside, carriedNow, selectedCurrency]);

  // More income is on its way and nothing is in hand until it arrives.
  const tight = !!today?.waiting && today.waiting.inHand <= 0;
  const payday = today?.waiting
    ? new Date(today.waiting.until).toLocaleDateString(i18n.language, {
        month: "short",
        day: "numeric",
      })
    : "";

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
  // Refunds are spending taken back: they are listed with spending, not
  // as income.
  const earnedIncome = income.filter((tx) => !tx.isAdjustment && !isRefund(tx) && !isFromSavings(tx));
  // Repeating income is ticked when it arrives, like a bill when it is
  // paid; until then it is expected, not received.
  const isTickable = (tx: any) =>
    !!(
      tx.awaitsConfirming ||
      (tx.paidByCheck && tx.recurringTransactionId) ||
      // On direct deposit: the circle ticks itself when the day comes.
      (tx.autoPay && isOccurrence(tx))
    );
  // Income that has arrived folds away, as paid bills do.
  const isTicked = (tx: any) =>
    !expectedIncome.includes(tx) &&
    !(isTickable(tx) && isOccurrence(tx) && !isAutoPaid(tx)) &&
    new Date(tx.date).getTime() <= Date.now();
  // Soonest first: the next payday is the one that matters.
  const openIncome = earnedIncome.filter((tx) => !isTicked(tx)).sort((a, b) => a.date - b.date);
  const tickedIncome = earnedIncome.filter(isTicked);
  const tickedTotal = tickedIncome.reduce((total, tx) => total + (Number(tx.amount) || 0), 0);
  const pendingIncome = toCents(
    expectedIncome.reduce((total, tx) => total + (Number(tx.amount) || 0), 0)
  );

  // Money in the savings jar, still in the bank (see jarHeld).
  const held = useMemo(
    () => jarHeldNow(transactions, income, expenses, new Date()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, income, expenses, todayKey]
  );

  return {
    selectedMonth,
    month,
    held,
    income,
    expenses,
    totalIncome,
    totalExpenses,
    todayKey,
    savings,
    goal,
    carriedNow,
    isThisMonth,
    isPastMonth,
    beenAway,
    isNew,
    card,
    showCard,
    bills,
    unpaidBills,
    paidBills,
    paidCount,
    paidTotal,
    allPaid,
    unpaidTotal,
    billsTotal,
    monthLeft,
    setAside,
    behind,
    left,
    savingsUsed,
    intoSavings,
    isOver,
    spentRatio,
    today,
    tight,
    payday,
    expectedIncome,
    earnedIncome,
    isTickable,
    isTicked,
    openIncome,
    tickedIncome,
    tickedTotal,
    pendingIncome,
    isPaid,
    togglePaid,
  };
};
