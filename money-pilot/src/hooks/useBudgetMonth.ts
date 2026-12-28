import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useData } from "../contexts/DataContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { useSelectedMonth } from "../contexts/SelectedMonthContext";
import { useBillPayment } from "./useBillPayment";
import { useCarry, useCarryInto } from "./useCarryOver";
import { toCents } from "./useMonthData";
import { useSavingsGoal } from "./useSavingsGoal";
import { useToday } from "./useToday";
import {
  carryParts,
  isFromSavings,
  isQuestionAhead,
  isRefund,
  jarHeldNow,
  keptBack,
  laterMonthsOf,
  monthOnDays,
  spendableToday,
  planningOf,
  summarizeMonth,
} from "../services/monthSummary";
import { cardOwed } from "../services/creditCard";
import { pastMonthResult } from "../services/monthResult";
import { dayHasCome, isAutoPaid, isExpectedIncome, isOccurrence } from "../services/recurring";
import { useAuth } from "./useAuth";
import { migrationDue, runBudgetMigrations } from "../services/migrationsSync";

/**
 * The month on screen as the Today and Plan tabs show it: every figure
 * they need, worked out once, in one place. Screens only display these;
 * the sums themselves live in services/monthSummary and friends.
 */
export const useBudgetMonth = () => {
  const { selectedCurrency } = useCurrency();
  const { i18n } = useTranslation();
  const { selectedMonth } = useSelectedMonth();
  // Changes when the day does, so "today" figures never go stale.
  const todayKey = useToday();
  const { transactions, storedTransactions, recurringTransactions, hasLoadedData, budgetPlan, updateBudgetPlan } = useData();
  const { user } = useAuth();
  // The versioned migration (README D20, §10): once the budget has loaded,
  // the steps add what its stored data still lacks (the rules version, the
  // legacy figure, balance anchors), each only where absent, so a second
  // run writes nothing. Nothing an entry says is changed.
  useEffect(() => {
    if (!hasLoadedData || !user?.uid) return;
    // The stored entries: the figures read them anchored already (MR-84),
    // the migration writes what they still lack.
    const data = { plan: budgetPlan, transactions: storedTransactions, recurringTransactions };
    if (!migrationDue(data)) return;
    let live = true;
    runBudgetMigrations(user.uid, data)
      .then((plan) => {
        if (live && plan) updateBudgetPlan(() => plan);
      })
      .catch(() => {
        // Not reachable: tried again next time.
      });
    return () => {
      live = false;
    };
  }, [hasLoadedData, user?.uid, budgetPlan, storedTransactions, recurringTransactions, updateBudgetPlan]);
  // What earlier months hand on (README §3, D3): rollover R, inside what is
  // left to spend (below zero, Behind), and protected savings, shown on their
  // own and never cash. Worked out with the budget's plan.
  const carrySelected = useCarry(selectedMonth);
  const carryNow = useCarry(new Date());
  // The month on screen. Bills of months that have ended and are still
  // unpaid are owed in it (D8): read as of now, so a month ahead does not
  // count this month's bills twice.
  const month = useMemo(
    () =>
      summarizeMonth(transactions, recurringTransactions, selectedMonth.getFullYear(), selectedMonth.getMonth(), {
        now: new Date(),
      }),
    // carryNow changes with the rule for splitting months (rolloverFrom).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, recurringTransactions, selectedMonth, todayKey, carryNow]
  );
  const { income, expenses, totalExpenses } = month;
  const totalIncome = month.totalIncome;
  // For the Plan tab's savings row: earlier months overspent (Behind), or
  // the savings there were when the month began.
  const selectedParts = carryParts([], [], carrySelected);
  const savings =
    selectedParts.rollover < 0
      ? selectedParts.rollover
      : toCents(carrySelected.saved + carrySelected.movedBefore);
  // The monthly saving, as it is for each month: a change applies from its
  // month on, and months gone by keep what they had.
  const { goalIn } = useSavingsGoal();
  // Money from earlier months, as recorded by the budget's own history,
  // split (see savings.carryOf). Passed on as it is to every money function.
  const carriedNow = useCarryInto(new Date());
  const goal = goalIn(selectedMonth);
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
  // What earlier months hand on (R): rollover left over, or, below zero,
  // an overspend this month makes up (README §4.1). Savings are not in it.
  const parts = useMemo(
    () => carryParts(income, expenses, carryNow, new Date()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [income, expenses, carryNow, todayKey]
  );
  const behind = isThisMonth ? parts.rollover : 0;
  // A month gone by shows its result (README §3 result(m), D12): pay that
  // never came is not income and an unpaid bill is still owed, not spent
  // then (MR-17), the same figure as Year and the export.
  const pastResult = useMemo(
    () =>
      isPastMonth
        ? pastMonthResult(transactions, recurringTransactions, selectedMonth.getFullYear(), selectedMonth.getMonth())
        : 0,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isPastMonth, transactions, recurringTransactions, selectedMonth, todayKey]
  );
  const left = isPastMonth ? toCents(pastResult) : toCents(monthLeft - setAside + behind);
  // Spending past what is left eats into the saving before it is "over".
  const savingsUsed = Math.min(Math.max(-left, 0), setAside);
  const intoSavings = setAside > 0 && left < 0 && monthLeft >= 0;
  const isOver = left < 0;
  const spentRatio = totalIncome > 0 ? Math.min(totalExpenses / totalIncome, 1) : 0;

  // The months after this one, so payday protection runs past month end to
  // the horizon (README §4.2, D2): next month's bills and pay. The same
  // input monthFigures gives every other screen; pass it on to daysAhead
  // and readingOn too.
  const later = useMemo(
    () => (isThisMonth ? laterMonthsOf(transactions, recurringTransactions, goalIn, new Date()) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isThisMonth, transactions, recurringTransactions, goalIn, todayKey]
  );

  // The month as Today will read it on a later day of this month, once
  // something dated ahead has reached it (a refund, money taken out of or
  // moved to savings): the chart's days from then on show it (README §5.5,
  // monthSummary.monthOnDays). Worked out by the same sums as `month`,
  // `setAside` and `left` above.
  const monthOnDay = useMemo(
    () => (isThisMonth ? monthOnDays(transactions, recurringTransactions, goal, carryNow, new Date()) : () => null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isThisMonth, transactions, recurringTransactions, goal, carryNow, todayKey]
  );

  // The one number for the current month: what can still be spent today.
  // Repeating bills are already set aside in `left`; what remains is spread
  // evenly over the days that are left, today included. Worked out as
  // monthFigures does for every other screen: also in a month with no
  // income yet, where rollover or a balance given is money in hand
  // (README D3), or a shortfall is shown, never hidden (§4.2).
  const today = useMemo(() => {
    const now = new Date();
    const isCurrentMonth =
      selectedMonth.getFullYear() === now.getFullYear() &&
      selectedMonth.getMonth() === now.getMonth();
    if (!isCurrentMonth) return null;
    // Income that has not arrived yet is held back: see spendableToday.
    // Money from earlier months that the budget's history records is part
    // of what is in hand; nothing else from before is assumed. What is
    // owed on the card is held; a credit on it is not cash (MR-69).
    return spendableToday(income, expenses, left, now, month.usedBefore, setAside, carriedNow, later, card.owed);
    // The currency too: amounts are rounded to its decimals.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMonth, income, expenses, left, todayKey, month.usedBefore, setAside, carriedNow, selectedCurrency, later, card.owed]);

  // P-5 (round 3): with no repeating pay, the planning period's end and the
  // projected gap after it (Plan's line, How Today's explanation); null
  // when repeating pay is set up (D23 applies) or in another month.
  const planning = useMemo(
    () =>
      isThisMonth
        ? planningOf(income, expenses, new Date(), carriedNow, setAside, left, card.owed, later)
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isThisMonth, income, expenses, left, todayKey, setAside, carriedNow, later, card.owed]
  );

  // More income is on its way and nothing is in hand until it arrives.
  // With no repeating pay, short until P (the end of the planning period, P-5) too
  // (README §4.2): `held` is the same figure either way.
  const tight = !!today?.held && today.held.inHand <= 0;
  // P: from `held`, or (no repeating pay, A below L) the basis How Today
  // totals until (P-5's day).
  const until = today?.held?.until ?? (today?.basis as { until?: number } | undefined)?.until;
  const payday = until
    ? new Date(until).toLocaleDateString(i18n.language, {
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
  // A direct deposit in question (P-10, README §8.5) is a row of nothing in
  // the month's sums; Plan shows it open, with its amount, to tick or skip.
  const earnedIncome = income
    .filter((tx) => !tx.isAdjustment && !isRefund(tx) && !isFromSavings(tx))
    .map((tx) => (isQuestionAhead(tx) ? { ...tx, amount: tx.questionAmount } : tx));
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
    dayHasCome(tx, new Date());
  // Soonest first: the next payday is the one that matters.
  const openIncome = earnedIncome.filter((tx) => !isTicked(tx)).sort((a, b) => a.date - b.date);
  const tickedIncome = earnedIncome.filter(isTicked);
  const tickedTotal = tickedIncome.reduce((total, tx) => total + (Number(tx.amount) || 0), 0);
  // Still to come (Exp): overdue pay is not (round 4 decision 2); it is
  // listed on its own as "Pay not received yet".
  const pendingIncome = toCents(
    expectedIncome
      .filter((tx) => !(month.overdue ?? []).includes(tx))
      .reduce((total, tx) => total + (Number(tx.amount) || 0), 0)
  );
  const overdueIncome = month.overdueIncome ?? 0;

  // Money in the savings jar, still in the bank (see jarHeld), read with
  // the same split as what earlier months left (carriedOf), so the bank
  // figure on How Today is the one Update balance shows.
  const held = useMemo(
    () => jarHeldNow(transactions, income, expenses, new Date(), carryNow),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, income, expenses, todayKey, carryNow]
  );

  return {
    selectedMonth,
    month,
    planning,
    held,
    income,
    expenses,
    totalIncome,
    totalExpenses,
    todayKey,
    savings,
    goal,
    carriedNow,
    /** R: rollover from earlier months, inside `left` (below zero: Behind). */
    rollover: parts.rollover,
    /** S: protected savings now (README §3). Never cash (D3). */
    savingsNow: parts.savings,
    /** U: what automatic-only months left, waiting for a balance (D14). */
    unconfirmed: parts.unconfirmed,
    /** LB: legacy savings still counted as cash this month (§10). */
    bridge: parts.bridge,
    /** The months after this one (see laterMonthsOf), for daysAhead and readingOn. */
    later,
    /** The month as Today will read it on a later day of this month (see monthOnDays), for daysAhead. */
    monthOnDay,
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
    /** Round 4 decision 2: income due before today and not received, in no total. */
    overdueIncome,
    /** Those rows (summarizeMonth's overdue), so How Today leaves them out of every line. */
    overdue: (month.overdue ?? []) as any[],
    isPaid,
    togglePaid,
  };
};
