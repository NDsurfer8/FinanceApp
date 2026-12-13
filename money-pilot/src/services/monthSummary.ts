// The one place a month's money is added up. Screens and notifications both
// use this, so they can never disagree. No React here: it must be usable
// from background services.
import {
  isAutoPaid,
  isExpectedIncome,
  incomeConfirmedFrom,
  isOccurrence,
  occurrencesForMonth,
} from "./recurring";
import { goalIn } from "./savingsPlan";
import type { GoalSource } from "./savingsPlan";
import { roundMoney } from "../utils/money";

/** Rounds a money amount to whole cents. */
// Rounded to the currency's smallest unit, the way money is written (see
// utils/money.roundMoney): cents for most, whole yen, thousandths of a
// dinar. The name is kept from when every currency used cents.
/**
 * The monthly saving a month keeps back: none without income, and never
 * more than the month's income (no more can be put aside than came in, so
 * a saving set too high reads as "everything is being saved", not as
 * money spent out of savings).
 */
export const keptBack = (goal: number, totalIncome: number) =>
  goal > 0 && totalIncome > 0 ? Math.min(goal, totalIncome) : 0;

export const toCents = (value: number) => roundMoney(value);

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
  // A balance that matched the entries is kept as a correction of nothing
  // (see correction.ts, pin): not listed.
  const adjustments = all
    .filter((tx) => isCorrection(tx) && Number(tx.amount) !== 0)
    .sort(byNewest);
  const adjustment = toCents(correctionOf(income, expenses));

  // Whether the budget was already being kept before this month began:
  // something entered for an earlier month, or a repeating item set up
  // before it. Decides where the month's day-to-day count starts.
  const monthStart = new Date(year, monthIndex, 1).getTime();
  const usedBefore =
    transactions.some((tx) => Number(tx.date) < monthStart) ||
    recurringTransactions.some(
      (item) => Number(item.createdAt) > 0 && Number(item.createdAt) < monthStart
    );

  // Totals are rounded to cents so that adding decimals never leaves a
  // sliver such as -0.00000000001 that would read as "over".
  return {
    income,
    expenses,
    usedBefore,
    totalIncome: toCents(sum(income)),
    totalExpenses: toCents(sum(expenses)),
    /** The month's corrections, newest first (normally none or one). */
    adjustments,
    /** Their net effect on what is left: more (+) or less (−). */
    adjustment,
    /** Income without corrections, and without refunds (they give money
     * back that was spent; they are not money earned). */
    earned: toCents(
      sum(income.filter((tx) => !isCorrection(tx) && !isRefund(tx)))
    ),
    /** Expenses without corrections, less refunds: what was really spent. */
    spent: toCents(
      sum(expenses.filter((tx) => !isCorrection(tx))) -
        sum(income.filter((tx) => isRefund(tx) && !isCorrection(tx)))
    ),
    /** Refunds: money back for something bought (see isRefund). */
    refunds: toCents(sum(income.filter((tx) => isRefund(tx) && !isCorrection(tx)))),
  };
};

const sumOf = (items: any[]) =>
  items.reduce((total, tx) => total + (Number(tx.amount) || 0), 0);

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/**
 * A refund: money back for something bought, saved as income marked
 * `refund` (to the card it was bought on, or to the bank). It adds to what
 * is left like any income, but in what was earned and spent it counts as
 * spending reversed, never as money earned.
 */
export const isRefund = (tx: any) => tx?.type === "income" && tx?.refund === true;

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
  const counts = (tx: any) =>
    !tx.recurringTransactionId &&
    !isCorrection(tx) &&
    isToday(tx) &&
    madeAt(tx) > since;
  // Money back today for something bought gives back today's spending
  // (never below nothing: a larger refund goes to the rest of the month).
  return Math.max(
    toCents(sumOf(expenses.filter(counts)) - sumOf(income.filter((tx) => isRefund(tx) && counts(tx)))),
    0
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
  const toCome = income.filter((tx) => isExpectedIncome(tx, now));
  const received = sumOf(
    income.filter((tx) => !toCome.includes(tx) && !isCorrection(tx))
  );
  // Only what has left the bank by today: something entered for a later
  // day (rent entered ahead for the 28th) is still in the balance.
  const paid = sumOf(
    expenses.filter(
      (tx) => !isOccurrence(tx) && !isCorrection(tx) && tx.date < tomorrow
    )
  );
  const takenByBank = sumOf(
    expenses.filter((tx) => isAutoPaid(tx, now.getTime()))
  );
  return toCents(
    received - paid - takenByBank + correctionOf(income, expenses)
  );
};

/**
 * Money still to come out of the bank: bills not yet paid by anyone (not
 * ticked, not taken by autopay), and anything entered with a date still to
 * come (rent entered ahead for the 28th has not left the bank yet).
 */
export const billsStillDue = (expenses: any[], now: Date, before = Infinity) => {
  const tomorrow = startOfDay(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  );
  return toCents(
    sumOf(
      expenses.filter(
        (tx) =>
          tx.date < before &&
          (isOccurrence(tx)
            ? !isAutoPaid(tx, now.getTime())
            : !isCorrection(tx) && tx.date >= tomorrow)
      )
    )
  );
};

/**
 * Money from earlier months as this month counts it. A balance given this
 * month was worked out against the savings figure of that moment (see
 * correction.ts, carriedAt): savings that change later (last month's pay
 * ticked late, savings reset) do not change what was in the bank then, so
 * that figure is used, not today's.
 */
export const carriedOf = (income: any[], expenses: any[], carried: number) => {
  const pinned = [...income, ...expenses]
    .filter(
      (tx) =>
        isCorrection(tx) &&
        tx.carriedAt !== null &&
        tx.carriedAt !== undefined &&
        Number.isFinite(Number(tx.carriedAt))
    )
    .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))[0];
  return toCents(pinned ? Number(pinned.carriedAt) : carried);
};

/**
 * Earlier months overspent: what this month's plan must make up, as a
 * negative amount (0 when savings are not behind). The bank holds that
 * much less, so the month never shows it as money to spend; leftovers
 * from now on make it up (see savings.carryInto).
 */
export const behindOf = (income: any[], expenses: any[], carried: number) =>
  Math.min(carriedOf(income, expenses, carried), 0);

/**
 * The money actually in hand while more income is still on its way this
 * month, or null when that is not the situation (no pay still to come, or
 * nothing known to be in hand: none received and no balance given).
 *
 * Income that has not arrived is never part of it. A correction is: it
 * says what the real balance is, so from then on what is in hand is known
 * even if no pay has come in this month.
 */
export const cashInHand = (
  income: any[],
  expenses: any[],
  now: Date,
  /**
   * Money from earlier months, as the budget's own history records it
   * (what tracked months left over, or overspent: see savings.carryInto).
   * Nothing else from before this month is ever assumed to exist.
   */
  carried = 0
) => {
  const today = startOfDay(now);
  const tomorrow = startOfDay(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  );
  // Pay that is late (its day has come and it has not been confirmed) is
  // not in hand; the earliest it can arrive now is tomorrow.
  const dayOf = (tx: any) => Math.max(startOfDay(new Date(tx.date)), tomorrow);
  const expected = income
    .filter((tx) => isExpectedIncome(tx, now))
    .sort((a, b) => a.date - b.date);
  const arrived = income.filter(
    (tx) => !expected.includes(tx) && !isCorrection(tx)
  );
  const received = sumOf(arrived);
  const next = expected[0];
  if (!next) return null;
  // What is in hand is what is known: money from earlier months that the
  // budget's history records, a balance given this month (a correction),
  // and income received this month. Nothing else is assumed, so bills
  // that come before the first pay with no history and no balance given
  // show as short until payday, which is honest: updating the balance
  // says what is really there.
  const corrected = [...income, ...expenses].some(isCorrection);
  const known = carriedOf(income, expenses, carried);

  const payday = dayOf(next);
  const late = next.date < tomorrow;
  // Only what has gone out by today. Something entered for a later day
  // (a bill ticked ahead, rent entered for the 28th) is still to go out:
  // it counts like a bill on its own day, before payday or after it.
  const saved = (tx: any) => !isOccurrence(tx) && !isCorrection(tx);
  const owing = (tx: any) =>
    isOccurrence(tx) || (saved(tx) && tx.date >= tomorrow);
  const paid = sumOf(expenses.filter((tx) => saved(tx) && tx.date < tomorrow));
  const dueFirst = sumOf(
    expenses.filter((tx) => owing(tx) && tx.date < payday)
  );
  const correction = correctionOf(income, expenses);
  // Once that pay arrives: any income expected later still (a third payday)
  // is not part of it, and the bills due before that later payday are.
  const later = expected.find((tx) => dayOf(tx) > payday);
  const horizon = later ? dayOf(later) : Infinity;
  const arriving = sumOf(expected.filter((tx) => dayOf(tx) === payday));
  const dueByThen = sumOf(
    expenses.filter((tx) => owing(tx) && tx.date < horizon)
  );
  return {
    next,
    payday,
    /** That pay's day has come or gone and it has not been confirmed. */
    late,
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
    untilPayday: toCents(known + received + correction - paid - dueFirst),
    /** In hand once that pay has arrived. */
    afterPayday: toCents(
      known + received + arriving + correction - paid - dueByThen
    ),
    /** Money from earlier months counted in these (see `carried`). */
    carried: known,
    /** A balance was given this month. */
    corrected,
  };
};

/**
 * The day the day-to-day count starts from this month.
 *
 * A correction ("this is my balance now") starts it afresh, from the moment
 * it was made. Otherwise, for a budget already being kept before this
 * month, it starts on the 1st. For one begun this month it starts the first
 * day anything was entered: days before the app was in use are not days of
 * unspent money to hand out. With nothing entered yet, that is today.
 */
const countStart = (
  income: any[],
  expenses: any[],
  now: Date,
  usedBefore = false
) => {
  const today = startOfDay(now);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const madeAt = (tx: any) => Number(tx.createdAt) || Number(tx.date) || 0;
  // Entries dated ahead count too: they show the app was in use the day
  // they were made, and the start must not jump back when their day comes.
  const saved = [...income, ...expenses].filter((tx) => !isOccurrence(tx));
  const corrections = saved.filter(
    (tx) => isCorrection(tx) && startOfDay(new Date(tx.date)) <= today
  );
  if (corrections.length > 0) {
    const last = corrections.reduce((a, b) => (madeAt(b) > madeAt(a) ? b : a));
    return { day: startOfDay(new Date(last.date)), after: madeAt(last) };
  }
  // Someone already keeping their budget gets every day of the month,
  // quiet first days included: not spending is what is being rewarded.
  if (usedBefore) return { day: monthStart, after: 0 };
  if (saved.length === 0) return { day: today, after: 0 };
  const first = Math.min(...saved.map(madeAt));
  return {
    day:
      first < monthStart
        ? monthStart
        : Math.min(startOfDay(new Date(first)), today),
    after: 0,
  };
};

/** Everyday spending since the count started, up to (not including) `before`. */
const spentSince = (
  expenses: any[],
  start: { day: number; after: number },
  before: number,
  /** The month's income: refunds in the same days take spending back. */
  income: any[] = []
) => {
  const madeAt = (tx: any) => Number(tx.createdAt) || Number(tx.date) || 0;
  const inDays = (tx: any) => {
    if (tx.recurringTransactionId || isCorrection(tx)) return false;
    const day = startOfDay(new Date(tx.date));
    return (
      day < before &&
      (day > start.day || (day === start.day && madeAt(tx) > start.after))
    );
  };
  // Money back on one of those days gives that day back, as it does today
  // (see spentTodayOf): what earlier days left is what they really spent.
  return toCents(sumOf(expenses.filter(inDays)) - sumOf(income.filter((tx) => isRefund(tx) && inDays(tx))));
};

/**
 * The day a paycheck counts from. A tick saves the day it was ticked and
 * the day it was due (`scheduledFor`). Pay that was waiting to be
 * confirmed arrived when it was ticked. Pay from before the budget began
 * waiting for ticks (see recurring.incomeConfirmedFrom) already counted
 * from its own day, and ticking it later changes nothing.
 */
const arrivedOn = (tx: any): number => {
  const due = Number(tx?.scheduledFor);
  const from = incomeConfirmedFrom();
  return due > 0 && (from === null || due < from) ? due : Number(tx.date);
};

/**
 * Today's amount when money is shared out over a run of days.
 *
 * Each day gets an equal share. What was not spent on earlier days rolls
 * into today, so a quiet day makes the next one bigger. Overspending is
 * treated more kindly: instead of leaving a day with nothing (or less than
 * nothing), what remains is shared out again over the days left. The two
 * meet exactly when spending has kept to the daily share, and the amount is
 * never more than the money that is left.
 */
const rolling = (options: {
  /** The money for the whole run, as it stood when the run started. */
  money: number;
  /** Days in the run. */
  days: number;
  /** Today's place in it, from 1. */
  dayNumber: number;
  /** Spent on its earlier days. */
  spentBefore: number;
}) => {
  const days = Math.max(options.days, 1);
  const dayNumber = Math.min(Math.max(options.dayNumber, 1), days);
  const each = options.money / days;
  const rolledOver = each * (dayNumber - 1) - options.spentBefore;
  const shared =
    Math.max(options.money - options.spentBefore, 0) / (days - dayNumber + 1);
  // `each` is the day's own share either way: after overspending, the
  // amount is below it, and the gap is what earlier days took.
  return rolledOver > 0.005
    ? { amount: each + rolledOver, roll: { each, rolledOver }, each }
    : { amount: shared, roll: null, each };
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
 * The monthly saving (`saving`, already taken off `left`) is shared out
 * between the month's paychecks by size: pay received so far keeps back its
 * part of the saving from what is in hand, and the rest is planned from the
 * pay still to come. So setting a saving lowers today's amount at once,
 * whether the month is paid once or every two weeks.
 *
 * Income counts as received once it is saved (ticked or entered). In a
 * budget kept since before income was confirmed, repeating income dated
 * before the changeover also counts once its day has come (see
 * recurring.ts). Returns null when the month has nothing left to give.
 */
export const spendableToday = (
  income: any[],
  expenses: any[],
  left: number,
  now: Date,
  /** The budget was already in use before this month (see summarizeMonth). */
  usedBefore = false,
  /** The monthly saving included in `left`. */
  saving = 0,
  /** Money from earlier months in the budget's history (see cashInHand). */
  carried = 0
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
  // How the day's amount is reached, for the screen to spell out.
  const fromMonth = { kind: "month" as const, pool, days: daysLeft };

  // What is not spent one day rolls into the next: see `rolling`.
  const start = countStart(income, expenses, now, usedBefore);
  const daysBetween = (from: number, to: number) =>
    Math.round((to - from) / 86400000);
  const month = rolling({
    money: pool + spentSince(expenses, start, today, income),
    days: lastDay - new Date(start.day).getDate() + 1,
    dayNumber: daysBetween(start.day, today) + 1,
    spentBefore: spentSince(expenses, start, today, income),
  });
  const plan = month.amount;

  const cash = cashInHand(income, expenses, now, carried);
  if (!cash) {
    return {
      perDay: plan,
      spentToday,
      // To the cent, as shown: spending exactly the amount on screen
      // leaves 0, not a sliver below it that reads "over by $0.00".
      left: toCents(toCents(plan) - spentToday),
      waiting: null,
      basis: fromMonth,
      roll: month.roll,
      share: month.each,
    };
  }

  const { next, received, paid, dueFirst, arriving, dueByThen, days } = cash;
  // The part of the saving each paycheck keeps back, by its share of the
  // month's pay: what has come in so far, and what will have once the next
  // pay arrives. All of it, when no pay is known yet.
  const toCome = sumOf(income.filter((tx) => isExpectedIncome(tx, now)));
  const monthPay = received + toCome;
  const savingShare = (paidIn: number) =>
    saving > 0 && monthPay > 0
      ? toCents(saving * Math.min(paidIn / monthPay, 1))
      : 0;
  // Never more than is in hand (as it stood this morning): a saving the pay
  // so far cannot cover yet is planned from the pay still to come, rather
  // than shown as being short. The month's plan keeps all of it either way.
  const savingNow = Math.min(
    savingShare(Math.max(received, 0)),
    Math.max(toCents(cash.untilPayday + spentToday), 0)
  );
  const savingAfter = Math.max(
    savingShare(Math.max(received + arriving, 0)),
    savingNow
  );
  // As it stood this morning: today's spending is taken off further down.
  const inHand = toCents(cash.untilPayday + spentToday - savingNow);
  // The money in hand is shared out from the day the last paycheck came
  // in (or from the start of the count, when none has this month) up to
  // the day before the next payday. Starting it earlier would share a
  // paycheck out over days that had already passed, and hand those days
  // back as "rolled over": today would jump on payday and later days
  // would pay for it. Only a paycheck restarts it (repeating income that
  // has arrived), never a refund, a correction or a one-off sum, so a
  // small refund cannot reshuffle the days.
  const lastPayday = Math.max(
    0,
    ...income
      .filter(
        (tx) =>
          (!!tx.recurringTransactionId || isOccurrence(tx)) &&
          !isExpectedIncome(tx, now) &&
          !isCorrection(tx) &&
          !isRefund(tx) &&
          startOfDay(new Date(tx.date)) <= today
      )
      .map((tx) => startOfDay(new Date(arrivedOn(tx))))
  );
  const handStart = lastPayday > start.day ? { day: lastPayday, after: 0 } : start;
  const hand = rolling({
    money: Math.max(inHand + spentSince(expenses, handStart, today, income), 0),
    days: daysBetween(handStart.day, cash.payday),
    dayNumber: daysBetween(handStart.day, today) + 1,
    spentBefore: spentSince(expenses, handStart, today, income),
  });
  const limit = hand.amount;
  // The lower of the two; either way the screen shows what is in hand
  // rather than a month total that includes money still to come.
  const perDay = Math.min(plan, limit);

  // What will be in hand once that pay arrives. Never more than the
  // month's plan.
  const afterPayInHand = toCents(cash.afterPayday - savingAfter);
  const afterPay = Math.max(toCents(Math.min(afterPayInHand, left)), 0);
  return {
    perDay,
    spentToday,
    left: toCents(toCents(perDay) - spentToday),
    roll: limit < plan ? hand.roll : month.roll,
    // The day's own share in that run; the amount less this is what
    // earlier days added (or, after overspending, took away).
    share: limit < plan ? hand.each : month.each,
    // Held to what is in hand when that is the lower of the two, and
    // whenever nothing is in hand (the card then shows how far short).
    basis:
      limit < plan || toCents(inHand - spentToday) <= 0
        ? {
            kind: "hand" as const,
            pool: inHand,
            days,
            received: toCents(received),
            carried: cash.carried,
            paidBefore: toCents(paid - spentToday),
            dueFirst: toCents(dueFirst),
            correction: cash.correction,
            saving: savingNow,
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
      carried: cash.carried,
      paid: toCents(paid),
      dueFirst: toCents(dueFirst),
      arriving: toCents(arriving),
      dueByThen: toCents(dueByThen),
      correction: cash.correction,
      // The saving kept back from pay so far, and once the next pay is in.
      saving: savingNow,
      savingAfter,
      // The month's plan is the lower limit on what is left after that pay.
      afterPayCapped: afterPayInHand > left,
      // The payday after that one, when there is one.
      laterDate: cash.laterDate,
      name: next.description as string,
      amount: Number(next.amount) || 0,
      /** The day it was planned for. */
      date: next.date as number,
      /** Planned for a day that has come or gone, and not confirmed. */
      late: cash.late,
      /** The day the money in hand is counted up to. */
      until: cash.payday,
    },
  };
};

/**
 * How a month with less than nothing left is described, or null when it has
 * something left. Spending that has only eaten into the monthly saving is
 * "into your savings by" that much. A month that is over even without the
 * saving is "over by" the overspend alone: the saving that could not be
 * made is not added on top. The card, the widget, reminders and the balance
 * screen all say it this way.
 */
export const shortfallOf = (left: number, saving: number) => {
  if (left >= 0) return null;
  const withoutSaving = toCents(left + Math.max(saving, 0));
  return saving > 0 && withoutSaving >= 0
    ? { intoSavings: true, amount: toCents(-left) }
    : { intoSavings: false, amount: toCents(-withoutSaving) };
};

/**
 * Everything the Budget card shows for the month `now` is in, from the
 * saved data. The one place this is put together, so the card, the widget,
 * reminders and corrections cannot disagree.
 */
export const monthFigures = (
  transactions: any[],
  recurringTransactions: any[],
  /** The monthly saving: one amount, or the budget's plan by month. */
  goal: GoalSource,
  now: Date,
  /** Money from earlier months in the budget's history (see cashInHand). */
  carried = 0
) => {
  const month = summarizeMonth(
    transactions,
    recurringTransactions,
    now.getFullYear(),
    now.getMonth()
  );
  // The monthly saving is kept back first, like a bill.
  const amount = goalIn(goal, now);
  const saving = keptBack(amount, month.totalIncome);
  const left = toCents(
    month.totalIncome -
      month.totalExpenses -
      saving +
      behindOf(month.income, month.expenses, carried)
  );
  return {
    month,
    saving,
    left,
    today: spendableToday(
      month.income,
      month.expenses,
      left,
      now,
      month.usedBefore,
      saving,
      carried
    ),
  };
};

/**
 * A day that has gone by, as it stood at the end of that day: the amount
 * there was to spend on it (with what had rolled over by then) and what was
 * spent. Worked out by the same function as today's, from the same entries,
 * leaving out what came later: everyday spending on later days, and
 * corrections made since.
 */
export const readingOn = (
  income: any[],
  expenses: any[],
  left: number,
  day: Date,
  usedBefore = false,
  /** The monthly saving included in `left`. */
  saving = 0,
  /** Money from earlier months in the budget's history (see cashInHand). */
  carried = 0
) => {
  const dayStart = startOfDay(day);
  const next = startOfDay(
    new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)
  );
  const dayOf = (tx: any) => startOfDay(new Date(tx.date));
  const everyday = (tx: any) =>
    !tx.recurringTransactionId && !isCorrection(tx) && !isOccurrence(tx);
  const laterCorrection = (tx: any) => isCorrection(tx) && dayOf(tx) >= next;
  // Spending dated after the day and entered after it too: not known then.
  // One entered ahead (rent put in on the 1st for the 10th) was already
  // part of that day's figures, so it stays.
  const laterSpending = (tx: any) =>
    everyday(tx) && dayOf(tx) >= next && !(Number(tx.createdAt) < next);
  // Income or a refund entered after the day, by hand (not pay that was
  // expected and confirmed later, which was counted as on its way): not
  // known then either.
  const laterIncome = (tx: any) =>
    everyday(tx) && Number(tx.createdAt) >= next;

  const leftThen = toCents(
    left -
      correctionOf(income.filter(laterCorrection), expenses.filter(laterCorrection)) +
      sumOf(expenses.filter(laterSpending)) -
      sumOf(income.filter(laterIncome))
  );
  const reading = spendableToday(
    income.filter((tx) => !laterCorrection(tx) && !laterIncome(tx)),
    expenses.filter((tx) => !laterCorrection(tx) && !laterSpending(tx)),
    leftThen,
    new Date(next - 1),
    usedBefore,
    saving,
    carried
  );
  const spentThatDay = sumOf(
    expenses.filter((tx) => everyday(tx) && dayOf(tx) === dayStart)
  );
  return {
    allowance: reading ? reading.perDay : 0,
    spent: reading ? reading.spentToday : spentThatDay,
    logged: spentThatDay > 0,
    rolledOver: reading?.roll ? reading.roll.rolledOver : 0,
  };
};

type AheadDay = {
  date: number;
  amount: number;
  short: boolean;
  share: number;
  fromEarlier: number;
  /** A spend tried on it (see `tried`). */
  spent?: number;
};

/**
 * The month's spending and what is left as they would be with a spend tried
 * out on a coming day (`ahead` days from today; 0 is today), as if it had
 * been entered. For trying a spend on the chart; nothing is saved.
 */
export const withTriedSpend = (
  expenses: any[],
  left: number,
  now: Date,
  ahead: number,
  amount: number
): { expenses: any[]; left: number } => {
  const spend = toCents(amount);
  if (!(spend > 0)) return { expenses, left };
  const tried = {
    id: "tried-spend",
    type: "expense",
    amount: spend,
    date: new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, 12).getTime(),
    createdAt: now.getTime(),
    description: "",
    category: "Other",
  };
  return { expenses: [...expenses, tried], left: toCents(left - spend) };
};

/**
 * The coming days of this month as today's figures make them: what each
 * would have to spend if nothing more is spent today, worked out by the
 * same sum as today's amount (as the home-screen widget does). Days past
 * the month's end are left out: a new month needs its own figures.
 *
 * `tried` is a spend tried out on one day (`ahead` days from today; 0 is
 * today), as if it had been entered (see withTriedSpend). Days before it
 * are not touched, since it has not happened yet on them; the day itself
 * shows what it would have left, and the days after it follow.
 */
export const daysAhead = (
  income: any[],
  expenses: any[],
  left: number,
  now: Date,
  usedBefore: boolean,
  saving: number,
  carried: number,
  count: number,
  tried?: { ahead: number; amount: number }
): AheadDay[] => {
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const days: AheadDay[] = [];
  const spend = tried ? toCents(tried.amount) : 0;
  const withSpend = tried && spend > 0 ? withTriedSpend(expenses, left, now, tried.ahead, spend) : null;
  for (let ahead = 1; ahead <= count && now.getDate() + ahead <= lastDay; ahead++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead);
    const use = withSpend && ahead >= tried!.ahead ? withSpend : { expenses, left };
    const reading = spendableToday(income, use.expenses, use.left, day, usedBefore, saving, carried);
    const short = !!reading?.waiting && reading.waiting.inHand <= 0;
    const amount = reading ? toCents(short ? 0 : reading.perDay) : 0;
    // How it is made up, as for today: its own share, and what the days
    // before it left or took (to the cent, so the two add up to the amount).
    // Below zero after overspending: earlier days took that much away.
    const fromEarlier = reading && !short ? toCents(amount - toCents(reading.share)) : 0;
    const onIt = withSpend && ahead === tried!.ahead ? spend : 0;
    days.push({
      date: new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12).getTime(),
      amount: onIt ? toCents(amount - onIt) : amount,
      short,
      share: toCents(amount - fromEarlier),
      fromEarlier,
      ...(onIt ? { spent: onIt } : {}),
    });
  }
  return days;
};
