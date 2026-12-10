// The budget as reminders describe it, from the same sums as the Budget
// card. No React and no device APIs here, so it can be tested.
import { monthFigures } from "./monthSummary";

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
};

export const budgetStatusOf = (
  transactions: any[],
  recurringTransactions: any[],
  goal: number,
  now: Date
): BudgetStatus => {
  const { month, left, today } = monthFigures(
    transactions,
    recurringTransactions,
    goal,
    now
  );
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return {
    totalIncome: month.earned,
    totalExpenses: month.spent,
    remainingBudget: left,
    budgetLimit: month.earned,
    daysLeft: Math.max(0, daysInMonth - now.getDate()),
    todayAmount: today ? Math.max(Math.round(today.left * 100) / 100, 0) : 0,
  };
};

/** The words of a budget reminder. */
export const budgetMessage = (
  reminderType: "urgent" | "weekly" | "monthly",
  remainingBudget: number,
  daysLeft: number,
  totalIncome: number,
  todayAmount?: number
): { title: string; body: string } => {
  const money = (value: number) => `$${Math.abs(value).toFixed(2)}`;
  // Today's amount is the same figure as on the Budget card. Older callers
  // that do not have it fall back to an even share of what is left.
  const today =
    todayAmount ?? Math.max(remainingBudget, 0) / Math.max(daysLeft + 1, 1);

  if (reminderType === "urgent") {
    if (remainingBudget < 0) {
      return {
        title: "⚠️ Budget Alert",
        body: `You're ${money(remainingBudget)} over budget this month. Consider reducing expenses.`,
      };
    }
    return {
      title: "⚠️ Low Budget Warning",
      body: `Only ${money(remainingBudget)} left in your budget this month (${daysLeft} days remaining).`,
    };
  }
  return {
    title:
      reminderType === "weekly"
        ? "📊 End of Month Budget Check"
        : "💰 Monthly Budget Update",
    body: `You have ${money(remainingBudget)} left this month. Today you can spend ${money(today)}.`,
  };
};
