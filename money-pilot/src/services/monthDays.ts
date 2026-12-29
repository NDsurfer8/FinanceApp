// The month day by day: what each day had to spend and what was spent,
// with the bills and pay that fall on it. One place works this out for the
// week strip on the Budget card and for the month calendar, so the two can
// never disagree. No React here, so it can be tested.

import { countedEntries } from "./duplicates";
import {
  behindOf,
  isCorrection,
  isFromSavings,
  isQuestionAhead,
  isRefund,
  keptBack,
  laterMonthsOf,
  readingOn,
  summarizeMonth,
  toCents,
} from "./monthSummary";
import { isAutoPaid, isExpectedIncome, isOccurrence, isOverdueIncome } from "./recurring";
import { moneyDigits, roundMoney } from "../utils/money";
import { carryOf } from "./savings";
import { cardOwed } from "./creditCard";
import { goalFor } from "./savingsPlan";
import { onTheirDays } from "../utils/dateUtils";
import type { SavingsPlan } from "./savingsPlan";

export interface DaysSource {
  transactions: any[];
  recurringTransactions: any[];
  /** The budget's monthly saving, by month. */
  plan: SavingsPlan | null | undefined;
  /** "Put leftover into savings": the first month counted, or null. */
  carryStart: number | null;
  now: Date;
}

export interface DayFigures {
  /** Noon on the day. */
  date: number;
  /** Before today, today, or still to come. */
  when: "past" | "today" | "future";
  /** What there was to spend that day (with what had rolled over); null
   * for days still to come. */
  allowance: number | null;
  /** Everyday spending that day, less refunds made the same day. */
  spent: number;
  /** Anything was entered as spent that day. */
  logged: boolean;
  /** Unspent money from earlier days that came into this day's amount. */
  rolledOver: number;
  /** What the day left: above zero it rolls into the next day; below zero
   * it was overspent, and comes off the days ahead. Null for days to come. */
  leftover: number | null;
  /** Short before payday that day, as Today showed it: "short X until P"
   * (README §4.2, MR-60). 0 when not short, and for days to come. */
  short: number;
  /** P, the payday it was short until; null when not short. */
  until: number | null;
}

export interface MonthDay extends DayFigures {
  /** Day of the month, 1 to 31. */
  day: number;
  /** Spending, refunds and income entered by hand that day. */
  entries: any[];
  /** Repeating bills on that day, and whether each is paid. */
  bills: { bill: any; paid: boolean }[];
  /** Pay on that day: received, or still expected. */
  income: { entry: any; expected: boolean }[];
}

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
const sameDay = (value: number, day: Date) =>
  startOfDay(new Date(value)) === startOfDay(day);

/**
 * Reads days from one source of entries, working each month out once.
 * Each day is read by the same sum as today's amount, as it stood at the
 * end of that day (see monthSummary.readingOn).
 */
export const dayReader = (source: DaysSource) => {
  const { recurringTransactions, plan, carryStart, now } = source;
  // Each entry on the local day it was made for (README §2.2, MR-59).
  const transactions = countedEntries(onTheirDays(source.transactions));
  const months = new Map<string, ReturnType<typeof monthOf>>();
  // The dates of the balances given (corrections), sorted: a day before a
  // balance is read without it and without every later one, as it stood
  // then (README §5.5: past days are frozen as shown; D22 point 4: each
  // earlier balance stays a balance of its own, with its own pins). The
  // earlier balances themselves are kept (only the newest of a month
  // counts), so leaving the later ones out reads exactly what was shown.
  const balanceDays = transactions
    .filter(isCorrection)
    .map((tx) => startOfDay(new Date(Number(tx.date))))
    .filter((time) => Number.isFinite(time))
    .sort((a, b) => a - b);
  function monthOf(year: number, monthIndex: number, entries: any[]) {
    const key = year * 12 + monthIndex;
    const transactions = entries;
    // Round 4 decision 2: which income is overdue depends on the day read
    // (due before it, not received), so the month is read here with none
    // left out, and each day leaves out what was overdue on it (read).
    const summary = summarizeMonth(transactions, recurringTransactions, year, monthIndex, { now, overdueAt: new Date(0) });
    // The saving was kept back on those days too, at that month's amount.
    const kept = keptBack(goalFor(plan, key), summary.savingBase);
    // Money from earlier months, as that month's card counted it: rollover
    // and protected savings kept apart (D3), as Today has them.
    const carried = carryOf(transactions, recurringTransactions, plan ?? 0, carryStart, key, now);
    // The months after it, so payday protection runs past its end (D2), as
    // Today's did.
    const later = laterMonthsOf(
      transactions,
      recurringTransactions,
      (date) => goalFor(plan, date.getFullYear() * 12 + date.getMonth()),
      new Date(year, monthIndex, 1)
    );
    return {
      summary,
      kept,
      carried,
      later,
      left: toCents(
        summary.totalIncome -
          summary.totalExpenses -
          kept +
          behindOf(summary.income, summary.expenses, carried)
      ),
    };
  }
  const month = (day: Date) => {
    const key = day.getFullYear() * 12 + day.getMonth();
    // The first balance given on a later day than `day`: it and every
    // balance after it are left out.
    const next = startOfDay(new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1));
    const cut = balanceDays.find((time) => time >= next) ?? Infinity;
    const cacheKey = `${key}|${cut}`;
    let info = months.get(cacheKey);
    if (!info) {
      const entries =
        cut === Infinity
          ? transactions
          : transactions.filter((tx) => !isCorrection(tx) || startOfDay(new Date(Number(tx.date))) < cut);
      info = monthOf(day.getFullYear(), day.getMonth(), entries);
      months.set(cacheKey, info);
    }
    return info;
  };
  const today = startOfDay(now);
  /**
   * The month as it read on `day` (round 4 decision 2): income of the month
   * due before that day and not received is in no total that day, as
   * Today had it then (README §5.5: every day is what Today showed on it).
   */
  const overdueOn = (info: ReturnType<typeof month>, day: Date) => {
    // Judged as the day stood: pay due before it and ticked only after it
    // (readingOn reads that tick as late that day, MR-42), and income
    // entered ahead for a day before it and confirmed only after it, were
    // not received that day, so they were overdue then (the audit of
    // 2026-12-24: judged by today's ticks, they looked counted).
    const dayStart = startOfDay(day);
    const dayEnd = startOfDay(new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1));
    const monthStart = new Date(day.getFullYear(), day.getMonth(), 1).getTime();
    const inMonthBefore = (time: number) => time >= monthStart && time < dayStart;
    const lateThen = (tx: any) =>
      tx?.type === "income" &&
      !isCorrection(tx) &&
      !isRefund(tx) &&
      !isFromSavings(tx) &&
      tx.inQuestion !== true &&
      ((!!tx.recurringTransactionId && inMonthBefore(Number(tx.scheduledFor)) && Number(tx.createdAt) >= dayEnd) ||
        (inMonthBefore(Number(tx.enteredFor)) && Number(tx.date) >= dayEnd));
    const gone = info.summary.income.filter((tx: any) => isOverdueIncome(tx, day) || lateThen(tx));
    if (!gone.length) return info;
    const key = day.getFullYear() * 12 + day.getMonth();
    const units = (value: number) => Math.round(roundMoney(Number(value) || 0) * 10 ** moneyDigits());
    const minus = (total: number, rows: any[]) =>
      roundMoney((units(total) - rows.reduce((sum, tx) => sum + units(tx.amount), 0)) / 10 ** moneyDigits());
    const totalIncome = minus(info.summary.totalIncome, gone);
    const savingBase = minus(info.summary.savingBase, gone.filter((tx: any) => !isRefund(tx) && !isFromSavings(tx) && !isCorrection(tx)));
    const kept = keptBack(goalFor(plan, key), savingBase);
    return {
      ...info,
      kept,
      left: toCents(totalIncome - info.summary.totalExpenses - kept + behindOf(info.summary.income, info.summary.expenses, info.carried)),
    };
  };

  const read = (day: Date): DayFigures => {
    const start = startOfDay(day);
    const date = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12).getTime();
    if (start > today) {
      return {
        date,
        when: "future",
        allowance: null,
        spent: 0,
        logged: false,
        rolledOver: 0,
        leftover: null,
        short: 0,
        until: null,
      };
    }
    const info = overdueOn(month(day), day);
    const reading = readingOn(
      info.summary.income,
      info.summary.expenses,
      info.left,
      day,
      info.summary.usedBefore,
      info.kept,
      info.carried,
      info.later,
      // What was owed on the card that day: a credit is not cash (MR-69).
      cardOwed(transactions, recurringTransactions, new Date(start)).owed
    );
    return {
      date,
      when: start === today ? "today" : "past",
      allowance: reading.allowance,
      spent: reading.spent,
      logged: reading.logged,
      rolledOver: toCents(reading.rolledOver),
      leftover: toCents(toCents(reading.allowance) - reading.spent),
      short: reading.short,
      until: reading.until,
    };
  };

  /** The month's L as a day read it (overdue income as of that day out). */
  const leftOn = (day: Date) => overdueOn(month(day), day).left;
  return { read, month, leftOn };
};

/** The last `count` days, today last: the week strip. */
export const recentDays = (source: DaysSource, count = 7): DayFigures[] => {
  const { read } = dayReader(source);
  const { now } = source;
  return Array.from({ length: count }, (_, index) =>
    read(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (count - 1 - index)))
  );
};

/** Every day of a month, with what happened or is due on it. */
export const monthDays = (
  source: DaysSource,
  year: number,
  monthIndex: number
): MonthDay[] => {
  const { read, month } = dayReader(source);
  const nowMs = source.now.getTime();
  const { income, expenses } = month(new Date(year, monthIndex, 1)).summary;
  const isBill = (tx: any) => !!tx.recurringTransactionId || isOccurrence(tx);
  const last = new Date(year, monthIndex + 1, 0).getDate();
  return Array.from({ length: last }, (_, index) => {
    const day = new Date(year, monthIndex, index + 1);
    const on = (tx: any) => sameDay(Number(tx.date), day);
    return {
      ...read(day),
      day: index + 1,
      entries: [
        ...expenses.filter((tx) => on(tx) && !isBill(tx) && !isCorrection(tx)),
        ...income.filter((tx) => on(tx) && !isBill(tx) && !isCorrection(tx)),
      ].sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)),
      bills: expenses
        .filter((tx) => on(tx) && isBill(tx))
        .map((bill) => ({ bill, paid: !isOccurrence(bill) || isAutoPaid(bill, nowMs) })),
      income: income
        .filter((tx) => on(tx) && isBill(tx) && !isRefund(tx))
        // A direct deposit in question (P-10) with its amount, not received.
        .map((entry) =>
          isQuestionAhead(entry)
            ? { entry: { ...entry, amount: entry.questionAmount }, expected: true }
            : { entry, expected: isExpectedIncome(entry, source.now) }
        ),
    };
  });
};

/**
 * A day kept within its amount: there was money for it, and no more than
 * that was spent. Days still to come are neither won nor lost.
 */
export const dayWon = (day: DayFigures) =>
  day.allowance !== null &&
  day.allowance > 0 &&
  toCents(day.spent) <= toCents(day.allowance);

/** When the budget began: the first thing ever entered or set up. */
export const startedOn = (source: DaysSource) => {
  const times = [...source.transactions, ...source.recurringTransactions]
    .map((item) => Number(item?.createdAt) || Number(item?.date) || 0)
    .filter((time) => time > 0);
  return times.length > 0 ? startOfDay(new Date(Math.min(...times))) : null;
};

/**
 * Days in a row kept within their amount, up to yesterday (today is still
 * being played). Days before the budget began never count, so a new
 * budget starts at nought, not with the month's earlier days.
 */
export const streakOf = (source: DaysSource, maxDays = 366): number => {
  const began = startedOn(source);
  if (began === null) return 0;
  const { read } = dayReader(source);
  const { now } = source;
  let count = 0;
  for (let back = 1; back <= maxDays; back++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
    if (startOfDay(day) < began) break;
    if (!dayWon(read(day))) break;
    count++;
  }
  return count;
};

/**
 * How yesterday went: kept within its amount (by how much), or over (by
 * how much). Null when the budget was not in use yet.
 */
export const yesterdayOf = (
  source: DaysSource
): { won: boolean; by: number } | null => {
  const began = startedOn(source);
  const { now } = source;
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (began === null || startOfDay(day) < began) return null;
  const reading = dayReader(source).read(day);
  if (reading.allowance === null || reading.allowance <= 0) return null;
  const left = toCents(toCents(reading.allowance) - reading.spent);
  return { won: left >= 0, by: Math.abs(left) };
};
