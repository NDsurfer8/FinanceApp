// The one place a month's money is added up. Screens and notifications both
// use this, so they can never disagree. No React here: it must be usable
// from background services.
import { isOccurrence, occurrencesForMonth } from "./recurring";

/** Rounds a money amount to whole cents. */
export const toCents = (value: number) => Math.round(value * 100) / 100;

// Newest day first; entries of the same day in the order they were made.
const byNewest = (a: any, b: any) =>
  (b.date || 0) - (a.date || 0) || (b.createdAt || 0) - (a.createdAt || 0);

/**
 * One month's income and expenses: what was entered, plus the repeating
 * bills and income that apply to that month.
 */
export const summarizeMonth = (
  transactions: any[],
  recurringTransactions: any[],
  year: number,
  monthIndex: number
) => {
  const entered = transactions.filter((tx) => {
    const date = new Date(tx.date);
    return date.getMonth() === monthIndex && date.getFullYear() === year;
  });
  const repeating = occurrencesForMonth(
    recurringTransactions,
    entered,
    year,
    monthIndex
  );

  const all = [...entered, ...repeating];
  const income = all.filter((tx) => tx.type === "income").sort(byNewest);
  const expenses = all.filter((tx) => tx.type === "expense").sort(byNewest);
  const sum = (items: any[]) =>
    items.reduce((total, tx) => total + (Number(tx.amount) || 0), 0);

  // Totals are rounded to cents so that adding decimals never leaves a
  // sliver such as -0.00000000001 that would read as "over".
  return {
    income,
    expenses,
    totalIncome: toCents(sum(income)),
    totalExpenses: toCents(sum(expenses)),
  };
};

const sumOf = (items: any[]) =>
  items.reduce((total, tx) => total + (Number(tx.amount) || 0), 0);

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/**
 * What can be spent today in the current month.
 *
 * The plan: what the month has left after bills (and the monthly saving),
 * spread evenly over the days that remain, today included.
 *
 * Money that has not arrived yet is not spendable, though. When part of the
 * month's income has come in and more is expected on a later day (a second
 * paycheck), today's amount is also held to what is really in hand: income
 * received so far, less everything spent, less the bills that fall due
 * before the next payday, spread over the days until that payday. The lower
 * of the two is used, so the plan is never exceeded and a bill due before
 * payday is never left short. `waiting` describes that next payday.
 *
 * Income counts as received once it is saved (ticked or entered), or once
 * its day has come. Returns null when the month has nothing left to give.
 */
export const spendableToday = (
  income: any[],
  expenses: any[],
  left: number,
  now: Date
) => {
  const today = startOfDay(now);
  const tomorrow = startOfDay(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  );
  const spentToday = sumOf(
    expenses.filter(
      (tx) =>
        !tx.recurringTransactionId &&
        !tx.isAdjustment &&
        startOfDay(new Date(tx.date)) === today
    )
  );
  const pool = toCents(left + spentToday);
  if (pool <= 0 || left < 0) return null;

  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = lastDay - now.getDate() + 1;
  const plan = pool / daysLeft;
  // How the day's amount is reached, for the screen to spell out.
  const fromMonth = { kind: "month" as const, pool, days: daysLeft };

  const expected = income
    .filter((tx) => isOccurrence(tx) && tx.date >= tomorrow)
    .sort((a, b) => a.date - b.date);
  const received = sumOf(income.filter((tx) => !expected.includes(tx)));
  const next = expected[0];
  if (!next || received <= 0) {
    return {
      perDay: plan,
      spentToday,
      left: plan - spentToday,
      waiting: null,
      basis: fromMonth,
    };
  }

  const payday = startOfDay(new Date(next.date));
  const paid = sumOf(expenses.filter((tx) => !isOccurrence(tx)));
  const dueFirst = sumOf(
    expenses.filter((tx) => isOccurrence(tx) && tx.date < payday)
  );
  const inHand = toCents(received - paid - dueFirst + spentToday);
  const days = Math.max(1, Math.round((payday - today) / 86400000));
  const limit = Math.max(inHand, 0) / days;
  // The lower of the two; either way the screen shows what is in hand
  // rather than a month total that includes money still to come.
  const perDay = Math.min(plan, limit);

  // What will be in hand once that pay arrives. Any income expected later
  // still (a third payday) is not part of it, and the bills due before that
  // later payday are already taken out. Never more than the month's plan.
  const later = expected.find(
    (tx) => startOfDay(new Date(tx.date)) > payday
  );
  const horizon = later ? startOfDay(new Date(later.date)) : Infinity;
  const arriving = sumOf(
    expected.filter((tx) => startOfDay(new Date(tx.date)) === payday)
  );
  const dueByThen = sumOf(
    expenses.filter((tx) => isOccurrence(tx) && tx.date < horizon)
  );
  const afterPayInHand = toCents(received + arriving - paid - dueByThen);
  const afterPay = Math.max(toCents(Math.min(afterPayInHand, left)), 0);
  return {
    perDay,
    spentToday,
    left: perDay - spentToday,
    // Held to what is in hand when that is the lower of the two.
    basis:
      limit < plan
        ? {
            kind: "hand" as const,
            pool: inHand,
            days,
            received: toCents(received),
            paidBefore: toCents(paid - spentToday),
            dueFirst: toCents(dueFirst),
          }
        : fromMonth,
    waiting: {
      // What is in hand until that payday, after bills due before it.
      inHand: Math.max(toCents(inHand - spentToday), 0),
      // How far spending has run past what is in hand; 0 when it has not.
      short: Math.max(toCents(spentToday - inHand), 0),
      afterPay,
      // The parts those figures are made of.
      received: toCents(received),
      paid: toCents(paid),
      dueFirst: toCents(dueFirst),
      arriving: toCents(arriving),
      dueByThen: toCents(dueByThen),
      // The month's plan is the lower limit on what is left after that pay.
      afterPayCapped: afterPayInHand > left,
      // The payday after that one, when there is one.
      laterDate: later ? (later.date as number) : null,
      name: next.description as string,
      amount: Number(next.amount) || 0,
      date: next.date as number,
    },
  };
};
