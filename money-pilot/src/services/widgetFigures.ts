// The figures the home-screen widget and Quick add's "left today" read,
// worked out exactly as Today works them out (useBudgetMonth): the month
// read as of now, so income overdue by now is in no total (round 4
// decision 2, README §3 Exp), and each later day of the widget read as Today
// will read it on that day if nothing more is entered or ticked
// (monthFigures at that day: every pay still unticked after its day is
// overdue from the next day on; the audit of the it7 freeze, 2026-12-24).
// Each later day is Today's own full reading; the work is split over idle
// slices instead (widgetSlice), never shortened (the audit of the it9
// freeze found the shortcut wrong for entries made later in the day and for
// P-10 deposits in question).
import {
  behindOf,
  keptBack,
  monthFigures,
  shortfallOf,
  spendableToday,
  summarizeMonth,
  toCents,
} from "./monthSummary";
import type { Carried, LaterMonth } from "./monthSummary";
import { goalIn } from "./savingsPlan";
import type { GoalSource } from "./savingsPlan";

/**
 * One month as the screens read it. `now` given: as of then, as Today has
 * it (overdue income left out, D8 and dated-ahead entries as of then).
 * Without it, every entry of the month (the Spent list).
 */
export const monthDataOf = (transactions: any[], recurringTransactions: any[], month: Date, now?: Date) =>
  summarizeMonth(transactions, recurringTransactions, month.getFullYear(), month.getMonth(), now ? { now } : {});

export type WidgetMonth = {
  income: any[];
  expenses: any[];
  left: number;
  /** The monthly saving kept back in `left`. */
  saving: number;
  usedBefore: boolean;
  hasIncome: boolean;
  carried?: Carried;
  later?: LaterMonth[];
  card?: number;
  /** Reads a later day of the month as Today will read it then (no new entries or ticks). */
  onDay?: (at: Date) => ReturnType<typeof monthFigures>;
};

/** The current month for the widget, as Today reads it at `now`. */
export const widgetMonthOf = (
  transactions: any[],
  recurringTransactions: any[],
  /** The saving goal: the budget's plan by month (as Today has it), or one amount. */
  goal: GoalSource,
  now: Date,
  carried: Carried,
  card: number,
  later?: LaterMonth[]
): WidgetMonth => {
  const current = monthDataOf(transactions, recurringTransactions, now, now);
  const kept = keptBack(goalIn(goal, now), current.savingBase);
  const left = toCents(current.totalIncome - current.totalExpenses - kept + behindOf(current.income, current.expenses, carried));
  return {
    income: current.income,
    expenses: current.expenses,
    left,
    saving: kept,
    usedBefore: current.usedBefore,
    // Something to show, as on Today: income, money left from before (D3),
    // or a shortfall (never hidden).
    hasIncome: current.totalIncome > 0 || left > 0 || !!shortfallOf(left, kept),
    card,
    carried,
    later,
    onDay: (at: Date) => monthFigures(transactions, recurringTransactions, goal, at, carried),
  };
};

/**
 * The widget's reading for one day of this month: today as Today has it,
 * a later day from the month as Today will read it then (round 4: what is
 * overdue by that day is in no total). Nothing more spent is assumed.
 */
export const widgetReadingOn = (month: WidgetMonth, at: Date, isToday: boolean) => {
  const day = !isToday ? month.onDay?.(at) : undefined;
  if (day) return { left: day.left, saving: day.saving, reading: day.today };
  return {
    left: month.left,
    saving: month.saving,
    reading: spendableToday(month.income, month.expenses, month.left, at, month.usedBefore, month.saving, month.carried ?? 0, month.later, month.card ?? 0),
  };
};

/**
 * One slice of the widget's later days (the audit of the it9 freeze): reads
 * days `days[from]`, `days[from + 1]`, … each exactly as Today will read it
 * that day (widgetReadingOn: a full monthFigures), until `budgetMs` has
 * passed, at least one. So no slice blocks for much longer than one day's
 * reading; the widget hook runs one slice per idle callback.
 */
export const widgetSlice = (
  month: WidgetMonth,
  days: Date[],
  from: number,
  budgetMs: number,
  clock: () => number = () => Date.now()
) => {
  const started = clock();
  const readings: { at: Date; day: ReturnType<typeof widgetReadingOn> }[] = [];
  let next = from;
  while (next < days.length) {
    readings.push({ at: days[next], day: widgetReadingOn(month, days[next], false) });
    next++;
    if (clock() - started >= budgetMs) break;
  }
  return { readings, next };
};

/** The later days of this month after `now` (local midnights), for the widget. */
export const widgetLaterDays = (now: Date) => {
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const days: Date[] = [];
  for (let d = now.getDate() + 1; d <= last; d++) days.push(new Date(now.getFullYear(), now.getMonth(), d));
  return days;
};
