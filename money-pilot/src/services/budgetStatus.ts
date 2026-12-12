// The budget as reminders describe it, from the same sums as the Budget
// card. No React and no device APIs here, so it can be tested.
import type { GoalSource } from "./savingsPlan";
import { monthFigures, shortfallOf } from "./monthSummary";
import { formatMoney } from "../utils/money";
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
  /** Set while pay is still to come: what is in hand until that day. */
  untilPayday: { amount: number; date: number } | null;
  /** The part of today's amount carried over from earlier days, if any. */
  rolledOver: number;
};

export const budgetStatusOf = (
  transactions: any[],
  recurringTransactions: any[],
  goal: GoalSource,
  now: Date,
  /** Money from earlier months in the budget's history (see cashInHand). */
  carried = 0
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
    todayAmount: today ? Math.max(Math.round(today.left * 100) / 100, 0) : 0,
    shortfall: shortfallOf(left, saving),
    untilPayday: today?.waiting
      ? // Late pay is not expected "on" a day that has gone: the figure
        // runs to the day the money in hand is counted up to.
        { amount: today.waiting.inHand, date: today.waiting.until }
      : null,
    rolledOver: today?.roll
      ? Math.max(Math.round(today.roll.rolledOver * 100) / 100, 0)
      : 0,
  };
};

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
    return status.shortfall
      ? {
          title: say("alert_title", "⚠️ Budget Alert"),
          body: say(
            "tight_private",
            "Your spending cushion is getting tight. Check your budget before your next purchase."
          ),
        }
      : {
          title: say("update_title", "💰 Budget Update"),
          body: say("update_private", "Your budget update is ready. Open Budget Geek to see it."),
        };
  }
  const money = (value: number) => formatMoney(Math.abs(value));
  if (status.shortfall) {
    return status.shortfall.intoSavings
      ? {
          title: say("update_title", "💰 Budget Update"),
          body: say("into_savings", "This month is {{amount}} into your savings.", {
            amount: money(status.shortfall.amount),
          }),
        }
      : {
          title: say("alert_title", "⚠️ Budget Alert"),
          body: say("over", "You're {{amount}} over this month.", {
            amount: money(status.shortfall.amount),
          }),
        };
  }
  const today = say("today", "Today you can spend {{amount}}.", {
    amount: money(status.todayAmount),
  });
  const title =
    reminderType === "weekly"
      ? say("month_end_title", "📊 End of Month Budget Check")
      : say("monthly_title", "💰 Monthly Budget Update");
  if (status.untilPayday) {
    return {
      title,
      body: `${say("until", "You have {{amount}} until {{date}}.", {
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
