// The morning check-in: one notification a day saying what can be spent
// today, and on a payday that the pay has been counted. The words are
// worked out here from the same sums as the Budget card. No React and no
// device APIs, so it can be tested.
import { budgetStatusOf } from "./budgetStatus";
import type { BudgetStatus } from "./budgetStatus";
import { summarizeMonth } from "./monthSummary";
import { isOccurrence } from "./recurring";

/** How many mornings ahead are written each time. */
export const CHECK_IN_DAYS = 7;

export type CheckInWords = {
  /** An amount in the person's currency. */
  money: (amount: number) => string;
  /** A day as "Dec 16", in the person's language. */
  day: (timestamp: number) => string;
  title: string;
  paydayTitle: string;
  today: (amount: string) => string;
  carried: (amount: string) => string;
  untilPayday: (amount: string, day: string) => string;
  over: (amount: string) => string;
  intoSavings: (amount: string) => string;
  paydayCounted: (name: string, amount: string) => string;
};

export type CheckIn = {
  /**
   * The morning it is for, as the clock on the phone reads it: these are
   * calendar parts, not an instant, so 8:00 stays 8:00 wherever the phone
   * is when the day comes.
   */
  year: number;
  /** 1 to 12. */
  month: number;
  day: number;
  hour: number;
  minute: number;
  title: string;
  body: string;
  payday: boolean;
};

/** Pay expected on the given day from a repeating income. */
const payOn = (transactions: any[], recurring: any[], at: Date) => {
  const { income } = summarizeMonth(
    transactions,
    recurring,
    at.getFullYear(),
    at.getMonth()
  );
  const due = income.filter(
    (entry) =>
      isOccurrence(entry) &&
      !entry.isAdjustment &&
      new Date(entry.date).getDate() === at.getDate()
  );
  if (due.length === 0) return null;
  return {
    name: String(due[0].description || ""),
    amount: due.reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0),
    several: due.length > 1,
  };
};

/** What the morning says about the budget itself. */
export const checkInBody = (status: BudgetStatus, words: CheckInWords) => {
  if (status.shortfall) {
    const amount = words.money(status.shortfall.amount);
    return status.shortfall.intoSavings
      ? words.intoSavings(amount)
      : words.over(amount);
  }
  const today = words.today(words.money(status.todayAmount));
  if (status.untilPayday) {
    return `${words.untilPayday(
      words.money(status.untilPayday.amount),
      words.day(status.untilPayday.date)
    )} ${today}`;
  }
  return status.rolledOver >= 0.01 && status.todayAmount >= status.rolledOver
    ? `${today} ${words.carried(words.money(status.rolledOver))}`
    : today;
};

/**
 * The coming mornings. Each is written as the budget will stand that
 * morning if nothing more is entered (what is not spent until then has
 * rolled over); whenever something is entered they are written again.
 */
export const planCheckIns = (options: {
  transactions: any[];
  recurringTransactions: any[];
  goal: number;
  now: Date;
  hour: number;
  minute: number;
  /** A notification every morning. */
  daily: boolean;
  /** A notification on the mornings pay is counted. */
  payday: boolean;
  words: CheckInWords;
  days?: number;
}): CheckIn[] => {
  const { transactions, recurringTransactions, goal, now, words } = options;
  if (!options.daily && !options.payday) return [];
  const plan: CheckIn[] = [];
  for (let ahead = 0; plan.length < (options.days ?? CHECK_IN_DAYS); ahead++) {
    if (ahead > 60) break;
    const at = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + ahead,
      options.hour,
      options.minute
    );
    if (at.getTime() <= now.getTime()) continue;
    const pay = payOn(transactions, recurringTransactions, at);
    const isPayday = options.payday && !!pay;
    if (!options.daily && !isPayday) {
      // Paydays only: look no further than a month ahead.
      if (ahead > 31) break;
      continue;
    }
    const status = budgetStatusOf(
      transactions,
      recurringTransactions,
      goal,
      at
    );
    // Nothing to say about a month with nothing in it.
    if (status.totalIncome === 0 && status.totalExpenses === 0 && !isPayday) {
      if (ahead > 31) break;
      continue;
    }
    const body = checkInBody(status, words);
    plan.push({
      year: at.getFullYear(),
      month: at.getMonth() + 1,
      day: at.getDate(),
      hour: options.hour,
      minute: options.minute,
      title: isPayday ? words.paydayTitle : words.title,
      body:
        isPayday && pay
          ? `${words.paydayCounted(pay.name, words.money(pay.amount))} ${body}`
          : body,
      payday: isPayday,
    });
  }
  return plan;
};
