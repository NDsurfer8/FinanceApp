// The morning check-in: one notification a day saying what can be spent
// today, and on a payday that the pay has been counted. The words are
// worked out here from the same sums as the Budget card. No React and no
// device APIs, so it can be tested.
import type { GoalSource } from "./savingsPlan";
import { budgetStatusOf, shortUntilText } from "./budgetStatus";
import type { BudgetStatus } from "./budgetStatus";
import { summarizeMonth } from "./monthSummary";
import type { Carried } from "./monthSummary";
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
  /** For a morning with nothing to spend, or a month that has gone over. */
  headsUpTitle: string;
  today: (amount: string) => string;
  todayCarried: (amount: string, carried: string) => string;
  /**
   * A morning written days ahead: nobody has opened the app since, so the
   * figure is what the entries add up to, and is said to be an estimate.
   */
  estimate: (amount: string) => string;
  untilPayday: (amount: string, day: string) => string;
  /**
   * Short of the bills due before payday: "You’re $X short until Dec 20."
   * Optional: without it the notification words (notify.short_until) are
   * used.
   */
  shortUntil?: (amount: string, day: string) => string;
  nothingToday: string;
  over: (amount: string) => string;
  intoSavings: (amount: string) => string;
  /**
   * Pay that is planned for today. The app has no way of seeing a bank
   * account, so this never says the money has arrived.
   */
  payday: (name: string, amount: string) => string;
  /**
   * The same, for pay that waits to be confirmed: it is planned for today
   * and counts once it has been marked as received.
   */
  paydayConfirm?: (name: string, amount: string) => string;
  paydayToday: (amount: string) => string;
  /** The same messages with no amounts in them, for a private lock screen. */
  privateToday: string;
  privateHeadsUp: string;
  privatePayday: string;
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
  // Pay that counts by itself (direct deposit) and pay that waits to be
  // ticked are told apart: each is said as what it is. A name is given
  // only for a single paycheck; two together are said by their total.
  const group = (entries: any[]) =>
    entries.length === 0
      ? null
      : {
          name: entries.length === 1 ? String(entries[0].description || "") : "",
          amount: entries.reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0),
        };
  return {
    counts: group(due.filter((entry) => !entry.awaitsConfirming)),
    /** These count only once they have been marked as received. */
    waits: group(due.filter((entry) => !!entry.awaitsConfirming)),
  };
};

/** True when the morning is a warning, not an amount to spend. */
const isTight = (status: BudgetStatus) =>
  !!status.shortfall || (status.untilPayday?.short ?? 0) > 0 || !(status.todayAmount > 0);

/** What the morning says about the budget itself. */
export const checkInBody = (
  status: BudgetStatus,
  words: CheckInWords,
  options: { hideAmounts?: boolean; estimate?: boolean } = {}
) => {
  if (options.hideAmounts) {
    return isTight(status) ? words.privateHeadsUp : words.privateToday;
  }
  // Short until payday: how far short, never "nothing to spend" or $0
  // (README §4.2). While pay is still to come this is the deeper of the
  // two when the month is over as well.
  const short = status.untilPayday?.short ?? 0;
  if (short > 0 && status.untilPayday) {
    return words.shortUntil
      ? words.shortUntil(words.money(short), words.day(status.untilPayday.date))
      : shortUntilText(short, status.untilPayday.date);
  }
  if (status.shortfall) {
    const amount = words.money(status.shortfall.amount);
    return status.shortfall.intoSavings
      ? words.intoSavings(amount)
      : words.over(amount);
  }
  if (!(status.todayAmount > 0)) return words.nothingToday;
  const amount = words.money(status.todayAmount);
  if (options.estimate) return words.estimate(amount);
  if (status.untilPayday) {
    return `${words.untilPayday(
      words.money(status.untilPayday.amount),
      words.day(status.untilPayday.date)
    )} ${words.today(amount)}`;
  }
  return status.rolledOver > 0 && status.todayAmount >= status.rolledOver
    ? words.todayCarried(amount, words.money(status.rolledOver))
    : words.today(amount);
};

/**
 * The coming mornings. Each is written as the budget will stand that
 * morning if nothing more is entered (what is not spent until then has
 * rolled over); whenever something is entered they are written again.
 */
export const planCheckIns = (options: {
  transactions: any[];
  recurringTransactions: any[];
  goal: GoalSource;
  now: Date;
  /** Money from earlier months for a morning's month (see cashInHand). */
  carriedFor?: (at: Date) => Carried;
  hour: number;
  minute: number;
  /** A notification every morning. */
  daily: boolean;
  /** A notification on the mornings pay is planned for. */
  payday: boolean;
  /** Leaves every amount out, for a lock screen others can see. */
  hideAmounts?: boolean;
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
      at,
      options.carriedFor ? options.carriedFor(at) : 0
    );
    // Nothing to say about a month with nothing in it.
    if (status.totalIncome === 0 && status.totalExpenses === 0 && !isPayday) {
      if (ahead > 31) break;
      continue;
    }
    // Only the first morning is the figure as it stood when the app was
    // last used; the ones after it are worked out ahead and say so.
    const estimate = plan.length > 0;
    const hideAmounts = !!options.hideAmounts;
    let title = isTight(status) ? words.headsUpTitle : words.title;
    let body = checkInBody(status, words, { hideAmounts, estimate });
    if (isPayday && pay) {
      title = words.paydayTitle;
      if (hideAmounts) {
        body = words.privatePayday;
      } else {
        const confirm = !!pay.waits && !!words.paydayConfirm;
        const planned = [
          pay.counts && words.payday(pay.counts.name, words.money(pay.counts.amount)),
          pay.waits &&
            (confirm ? words.paydayConfirm! : words.payday)(
              pay.waits.name,
              words.money(pay.waits.amount)
            ),
        ]
          .filter(Boolean)
          .join(" ");
        // With the daily check-in on, this is also that morning's figure.
        // Pay that waits to be confirmed is not part of it yet, so the
        // figure is given as it is, not as "with it".
        body =
          options.daily && !isTight(status) && !confirm
            ? `${planned} ${words.paydayToday(words.money(status.todayAmount))}`
            : options.daily
            ? `${planned} ${body}`
            : planned;
      }
    }
    plan.push({
      year: at.getFullYear(),
      month: at.getMonth() + 1,
      day: at.getDate(),
      hour: options.hour,
      minute: options.minute,
      title,
      body,
      payday: isPayday,
    });
  }
  return plan;
};
