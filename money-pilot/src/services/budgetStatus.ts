// The budget as reminders describe it, from the same sums as the Budget
// card. No React and no device APIs here, so it can be tested.
import type { GoalSource } from "./savingsPlan";
import { monthFigures, shortfallOf } from "./monthSummary";
import type { Carried } from "./monthSummary";
import { formatMoney, roundMoney } from "../utils/money";
import { say, shortDay } from "./notifyText";

export type BudgetStatus = {
  /** Income for the month, corrections aside. */
  totalIncome: number;
  /** Expenses for the month, corrections aside. */
  totalExpenses: number;
  /** Left to spend this month, after bills and the monthly saving. */
  remainingBudget: number;
  budgetLimit: number;
  /** Days of the month still to come after today. */
  daysLeft: number;
  /** What can still be spent today: rolled-over money included, never more
   * than is in hand while pay is still to come. */
  todayAmount: number;
  /** Set when the month has nothing left: over, or into the saving. */
  shortfall: { intoSavings: boolean; amount: number } | null;
  /**
   * Set while pay is still to come: what is in hand until that day (P), or
   * how far short of it the money is (README §4.2 Short: never shown as
   * $0 to last).
   */
  untilPayday: { amount: number; date: number; short: number } | null;
  /** The part of today's amount carried over from earlier days, if any. */
  rolledOver: number;
};

export const budgetStatusOf = (
  transactions: any[],
  recurringTransactions: any[],
  goal: GoalSource,
  now: Date,
  /** Money from earlier months in the budget's history (see cashInHand). */
  carried: Carried = 0
): BudgetStatus => {
  const { month, left, saving, today } = monthFigures(
    transactions,
    recurringTransactions,
    goal,
    now,
    carried
  );
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return {
    totalIncome: month.earned,
    totalExpenses: month.spent,
    remainingBudget: left,
    budgetLimit: month.earned,
    daysLeft: Math.max(0, daysInMonth - now.getDate()),
    todayAmount: today ? Math.max(roundMoney(today.left), 0) : 0,
    shortfall: shortfallOf(left, saving),
    untilPayday: today?.held
      ? // Late pay is not expected "on" a day that has gone: the figure
        // runs to the day the money in hand is counted up to (with no
        // repeating pay, short until the 1st of next month, README §4.2).
        {
          amount: today.held.inHand,
          date: today.held.until,
          short: Math.max(roundMoney(today.held.short), 0),
        }
      : null,
    rolledOver: today?.roll
      ? Math.max(roundMoney(today.roll.rolledOver), 0)
      : 0,
  };
};

/** "You’re $X short until <date>." (notify.short_until). */
export const shortUntilText = (short: number, date: number) =>
  say("short_until", "You’re {{amount}} short until {{date}}.", {
    amount: formatMoney(Math.abs(short)),
    date: shortDay(date),
  });

/**
 * The words of a budget reminder. They follow the figures, not the kind of
 * reminder that was planned: a month that has gone over never reads as
 * money left, and pay that has not arrived is not called money you have.
 */
export const budgetMessage = (
  reminderType: "urgent" | "weekly" | "monthly",
  status: BudgetStatus,
  /** Leaves the amounts out, for a lock screen others can see. */
  hideAmounts = false
): { title: string; body: string } => {
  if (hideAmounts) {
    return status.shortfall || (status.untilPayday?.short ?? 0) > 0
      ? {
          title: say("alert_title", "Budget alert ⚠️"),
          body: say(
            "tight_private",
            "Your spending cushion is getting tight. Check your budget before your next purchase."
          ),
        }
      : {
          title: say("update_title", "Budget update 💰"),
          body: say("update_private", "Your budget update is ready. Open Budget Geek to see it."),
        };
  }
  const money = (value: number) => formatMoney(Math.abs(value));
  // Short of the bills due before payday (README §4.2): said as it is, as
  // Today and the widget say it, before anything else. While pay is still
  // to come this is also the deeper of the two when the month is over.
  if (status.untilPayday && status.untilPayday.short > 0) {
    return {
      title: say("alert_title", "Budget alert ⚠️"),
      body: shortUntilText(status.untilPayday.short, status.untilPayday.date),
    };
  }
  if (status.shortfall) {
    return status.shortfall.intoSavings
      ? {
          title: say("update_title", "Budget update 💰"),
          body: say("into_savings", "You’ve used {{amount}} of this month’s saving.", {
            amount: money(status.shortfall.amount),
          }),
        }
      : {
          title: say("alert_title", "Budget alert ⚠️"),
          body: say("over", "You’re {{amount}} over this month.", {
            amount: money(status.shortfall.amount),
          }),
        };
  }
  const today = say("today", "Today you can spend {{amount}}.", {
    amount: money(status.todayAmount),
  });
  const title =
    reminderType === "weekly"
      ? say("month_end_title", "End-of-month check 📊")
      : say("monthly_title", "Monthly update 💰");
  if (status.untilPayday) {
    return {
      title,
      body: `${say("until", "You have {{amount}} to last until {{date}}.", {
        amount: money(status.untilPayday.amount),
        date: shortDay(status.untilPayday.date),
      })} ${today}`,
    };
  }
  return {
    title,
    body: `${say("left_month", "You have {{amount}} left this month.", {
      amount: money(status.remainingBudget),
    })} ${today}`,
  };
};
