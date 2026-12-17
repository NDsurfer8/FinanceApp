// The Year screen's figures, month by month (README D12), and the one
// planned figure the export shares with it. No React here, so it can be
// tested.
//
//   a month that has ended  In = income received, Out = money spent,
//                           Left = the month's result (monthResult.ts).
//                           A month nothing was entered in is left out
//                           (empty), as is pay that never came.
//   this month              In and Out so far; Left = L, the month's plan
//                           (README §4.1, with rollover or Behind from
//                           earlier months), labelled "planned"
//   a month still to come   the plan from repeating pay and bills, less
//                           that month's saving
//
// Moves into and out of savings, card payments and an older card balance
// are not In or Out (D12, D15). Everything is added in whole minor units.
import { keptBack, monthFigures, summarizeMonth } from "./monthSummary";
import { carryOf } from "./savings";
import { goalIn } from "./savingsPlan";
import type { GoalSource, SavingsPlan } from "./savingsPlan";
import { fromUnits, monthEndOf, monthIsTracked, monthMoney, unitsOf } from "./monthResult";

/** What the figures are read from (the same as monthDays' DaysSource). */
export interface YearSource {
  transactions: any[];
  recurringTransactions: any[];
  /** The budget's monthly saving, by month (or one amount). */
  plan: SavingsPlan | GoalSource | null | undefined;
  /** The first month earlier months are counted from (savings), or null. */
  carryStart: number | null;
  now: Date;
}

export type YearMonth = {
  monthIndex: number;
  moneyIn: number;
  moneyOut: number;
  /** Ended: the result. This month: L (planned). Ahead: the plan. */
  left: number;
  /** This month's own part of `left`: L less what earlier months hand on (R). */
  own: number;
  when: "past" | "now" | "future";
  /** Nothing to show: a month not tracked, or with nothing in it. */
  empty: boolean;
};

const goalOf = (plan: YearSource["plan"]): GoalSource => (plan ?? 0) as GoalSource;

/**
 * This month's plan L (README §4.1), as Today counts it, with R, the part
 * of it that earlier months hand on (rollover, or Behind below zero).
 */
export const plannedLeft = (source: YearSource) => {
  const { transactions, recurringTransactions, carryStart, now } = source;
  const goal = goalOf(source.plan);
  const target = now.getFullYear() * 12 + now.getMonth();
  const carry = carryOf(transactions, recurringTransactions, goal, carryStart, target, now);
  const figures = monthFigures(transactions, recurringTransactions, goal, now, carry);
  return { left: figures.left, rollover: figures.rollover };
};

/** One month of the Year screen (see the top of this file). */
export const yearMonth = (source: YearSource, year: number, monthIndex: number): YearMonth => {
  const { transactions, recurringTransactions, now } = source;
  const value = year * 12 + monthIndex;
  const thisMonth = now.getFullYear() * 12 + now.getMonth();
  if (value < thisMonth) {
    if (!monthIsTracked(transactions, recurringTransactions, year, monthIndex)) {
      return { monthIndex, moneyIn: 0, moneyOut: 0, left: 0, own: 0, when: "past", empty: true };
    }
    const money = monthMoney(transactions, recurringTransactions, year, monthIndex, monthEndOf(year, monthIndex));
    return {
      monthIndex,
      moneyIn: money.received,
      moneyOut: money.spent,
      left: money.result,
      own: money.result,
      when: "past",
      empty: false,
    };
  }
  if (value === thisMonth) {
    const money = monthMoney(transactions, recurringTransactions, year, monthIndex, now);
    const planned = plannedLeft(source);
    const own = fromUnits(unitsOf(planned.left) - unitsOf(planned.rollover));
    const month = summarizeMonth(transactions, recurringTransactions, year, monthIndex, { now });
    return {
      monthIndex,
      moneyIn: money.received,
      moneyOut: money.spent,
      left: planned.left,
      own,
      when: "now",
      empty: month.income.length === 0 && month.expenses.length === 0 && planned.left === 0,
    };
  }
  // Ahead: all plan. Bills of ended months still owed are this month's (D8).
  const month = summarizeMonth(transactions, recurringTransactions, year, monthIndex, { carriedDue: false });
  const saving = keptBack(goalIn(goalOf(source.plan), new Date(year, monthIndex, 1)), month.savingBase);
  const left = fromUnits(unitsOf(month.totalIncome) - unitsOf(month.totalExpenses) - unitsOf(saving));
  return {
    monthIndex,
    moneyIn: month.earned,
    moneyOut: month.spent,
    left,
    own: left,
    when: "future",
    empty: month.totalIncome === 0 && month.totalExpenses === 0,
  };
};

/** The twelve months of `year` (see yearMonth). */
export const yearFigures = (source: YearSource, year: number): YearMonth[] =>
  Array.from({ length: 12 }, (_, monthIndex) => yearMonth(source, year, monthIndex));

/**
 * The twelve months and the year's totals. The year's Left adds each
 * month's own figure: this month counts without what earlier months hand
 * on (R), which is already in their results, so nothing is counted twice
 * (principle 4). Added in whole minor units, so a year that nets exactly
 * zero is exactly 0 (MR-46).
 */
export const yearSummary = (
  transactions: any[],
  recurringTransactions: any[],
  plan: YearSource["plan"],
  year: number,
  now: Date,
  carryStart: number | null = null
) => {
  const months = yearFigures({ transactions, recurringTransactions, plan, carryStart, now }, year);
  const total = (pick: (month: YearMonth) => number) =>
    fromUnits(months.reduce((sum, month) => sum + unitsOf(pick(month)), 0));
  return {
    months,
    totalIn: total((month) => month.moneyIn),
    totalOut: total((month) => month.moneyOut),
    left: total((month) => month.own),
  };
};
