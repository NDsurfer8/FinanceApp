// The one place a month's money is added up. Screens and notifications both
// use this, so they can never disagree. No React here: it must be usable
// from background services.
import { isAutoPaid, isOccurrence, occurrencesForMonth } from "./recurring";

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

  // Corrections ("I really have this much left") are kept as entries, so
  // the totals above include them and what is left comes out right. They
  // are not money earned or money spent, though, so they are also given
  // on their own for anything that reports income or spending.
  const adjustments = all.filter(isCorrection).sort(byNewest);
  const adjustment = toCents(correctionOf(income, expenses));

  // Totals are rounded to cents so that adding decimals never leaves a
  // sliver such as -0.00000000001 that would read as "over".
  return {
    income,
    expenses,
    totalIncome: toCents(sum(income)),
    totalExpenses: toCents(sum(expenses)),
    /** The month's corrections, newest first (normally none or one). */
    adjustments,
    /** Their net effect on what is left: more (+) or less (−). */
    adjustment,
    /** Income without corrections. */
    earned: toCents(sum(income.filter((tx) => !isCorrection(tx)))),
    /** Expenses without corrections. */
    spent: toCents(sum(expenses.filter((tx) => !isCorrection(tx)))),
  };
};

const sumOf = (items: any[]) =>
  items.reduce((total, tx) => total + (Number(tx.amount) || 0), 0);

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** A correction entry: not income earned, not money spent. */
export const isCorrection = (tx: any) => !!tx?.isAdjustment;

/** The net effect of the corrections among these entries. */
export const correctionOf = (income: any[], expenses: any[]) =>
  toCents(
    sumOf(income.filter(isCorrection)) - sumOf(expenses.filter(isCorrection))
  );

/**
 * Everyday spending that counts against today's amount.
 *
 * A correction made today says "this is what I have now", so the day starts
 * afresh from it: what was entered earlier in the day is already part of
 * that balance and is not held against today a second time.
 */
export const spentTodayOf = (income: any[], expenses: any[], now: Date) => {
  const today = startOfDay(now);
  const isToday = (tx: any) => startOfDay(new Date(tx.date)) === today;
  const madeAt = (tx: any) => Number(tx.createdAt) || Number(tx.date) || 0;
  const since = Math.max(
    0,
    ...[...income, ...expenses]
      .filter((tx) => isCorrection(tx) && isToday(tx))
      .map(madeAt)
  );
  return sumOf(
    expenses.filter(
      (tx) =>
        !tx.recurringTransactionId &&
        !isCorrection(tx) &&
        isToday(tx) &&
        madeAt(tx) > since
    )
  );
};

/**
 * What the month's entries say the balance is: income that has arrived,
 * less everything entered as spent or paid, less bills on autopay whose day
 * has come (the bank has taken those), plus any correction. Money carried
 * in from earlier months is not known to the app, which is one reason the
 * real balance can differ and a correction is needed.
 */
export const balanceByEntries = (income: any[], expenses: any[], now: Date) => {
  const tomorrow = startOfDay(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  );
  const toCome = income.filter((tx) => isOccurrence(tx) && tx.date >= tomorrow);
  const received = sumOf(
    income.filter((tx) => !toCome.includes(tx) && !isCorrection(tx))
  );
  const paid = sumOf(
    expenses.filter((tx) => !isOccurrence(tx) && !isCorrection(tx))
  );
  const takenByBank = sumOf(
    expenses.filter((tx) => isAutoPaid(tx, now.getTime()))
  );
  return toCents(
    received - paid - takenByBank + correctionOf(income, expenses)
  );
};

/** Bills not yet paid by anyone: not ticked, and not taken by autopay. */
export const billsStillDue = (expenses: any[], now: Date, before = Infinity) =>
  toCents(
    sumOf(
      expenses.filter(
        (tx) =>
          isOccurrence(tx) && !isAutoPaid(tx, now.getTime()) && tx.date < before
      )
    )
  );

/**
 * The money actually in hand while more income is still on its way this
 * month, or null when that is not the situation (no pay still to come, or
 * none received yet).
 *
 * Income that has not arrived is never part of it. A correction is: it
 * says the real balance is higher or lower than the entries add up to. It
 * is not income, though, so a correction alone never counts as pay having
 * arrived.
 */
export const cashInHand = (income: any[], expenses: any[], now: Date) => {
  const today = startOfDay(now);
  const tomorrow = startOfDay(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  );
  const expected = income
    .filter((tx) => isOccurrence(tx) && tx.date >= tomorrow)
    .sort((a, b) => a.date - b.date);
  const received = sumOf(
    income.filter((tx) => !expected.includes(tx) && !isCorrection(tx))
  );
  const next = expected[0];
  if (!next || received <= 0) return null;

  const payday = startOfDay(new Date(next.date));
  const paid = sumOf(
    expenses.filter((tx) => !isOccurrence(tx) && !isCorrection(tx))
  );
  const dueFirst = sumOf(
    expenses.filter((tx) => isOccurrence(tx) && tx.date < payday)
  );
  const correction = correctionOf(income, expenses);
  // Once that pay arrives: any income expected later still (a third payday)
  // is not part of it, and the bills due before that later payday are.
  const later = expected.find((tx) => startOfDay(new Date(tx.date)) > payday);
  const horizon = later ? startOfDay(new Date(later.date)) : Infinity;
  const arriving = sumOf(
    expected.filter((tx) => startOfDay(new Date(tx.date)) === payday)
  );
  const dueByThen = sumOf(
    expenses.filter((tx) => isOccurrence(tx) && tx.date < horizon)
  );
  return {
    next,
    payday,
    days: Math.max(1, Math.round((payday - today) / 86400000)),
    received: toCents(received),
    paid: toCents(paid),
    dueFirst: toCents(dueFirst),
    correction,
    arriving: toCents(arriving),
    dueByThen: toCents(dueByThen),
    laterDate: later ? (later.date as number) : null,
    /** In hand until that payday, after the bills due before it. May be
     * below zero when spending has run ahead of the money. */
    untilPayday: toCents(received + correction - paid - dueFirst),
    /** In hand once that pay has arrived. */
    afterPayday: toCents(received + arriving + correction - paid - dueByThen),
  };
};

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
  const spentToday = spentTodayOf(income, expenses, now);
  const pool = toCents(left + spentToday);
  if (pool <= 0 || left < 0) return null;

  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = lastDay - now.getDate() + 1;
  const plan = pool / daysLeft;
  // How the day's amount is reached, for the screen to spell out.
  const fromMonth = { kind: "month" as const, pool, days: daysLeft };

  const cash = cashInHand(income, expenses, now);
  if (!cash) {
    return {
      perDay: plan,
      spentToday,
      left: plan - spentToday,
      waiting: null,
      basis: fromMonth,
    };
  }

  const { next, received, paid, dueFirst, arriving, dueByThen, days } = cash;
  // As it stood this morning: today's spending is taken off further down.
  const inHand = toCents(cash.untilPayday + spentToday);
  const limit = Math.max(inHand, 0) / days;
  // The lower of the two; either way the screen shows what is in hand
  // rather than a month total that includes money still to come.
  const perDay = Math.min(plan, limit);

  // What will be in hand once that pay arrives. Never more than the
  // month's plan.
  const afterPayInHand = cash.afterPayday;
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
            correction: cash.correction,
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
      correction: cash.correction,
      // The month's plan is the lower limit on what is left after that pay.
      afterPayCapped: afterPayInHand > left,
      // The payday after that one, when there is one.
      laterDate: cash.laterDate,
      name: next.description as string,
      amount: Number(next.amount) || 0,
      date: next.date as number,
    },
  };
};
