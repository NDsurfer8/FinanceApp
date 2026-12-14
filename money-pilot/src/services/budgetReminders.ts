import { notificationService } from "./notifications";
import {
  getUserTransactions,
  getUserBudgetCategories,
  getUserRecurringTransactions,
} from "./userData";
import * as Notifications from "expo-notifications";
import { budgetMessage, budgetStatusOf, BudgetStatus } from "./budgetStatus";
import { occurrencesForMonth } from "./recurring";
import { isRefund } from "./monthSummary";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { amountsHidden } from "./checkInSchedule";
import { readBudgetPlan } from "./savingsPlanSync";
import { EMPTY_PLAN, carryStartOf } from "./savingsPlan";
import { carryInto } from "./savings";
import { setIncomeConfirmedFrom } from "./recurring";
import { formatMoney } from "../utils/money";
import { say } from "./notifyText";

// The words of a budget reminder: see budgetStatus.ts.
export const createBudgetNotificationContent = budgetMessage;

// Shared utility for checking notification permissions
/**
 * The next time the clock shows `hour`:00 (today if it is still to come),
 * on `weekday` (0 is Sunday) when one is given.
 */
const nextAt = (hour: number, weekday?: number) => {
  const now = new Date();
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, 0, 0, 0);
  const ahead =
    weekday === undefined ? 0 : (weekday - at.getDay() + 7) % 7;
  at.setDate(at.getDate() + ahead);
  if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + (weekday === undefined ? 1 : 7));
  return at;
};

export const checkNotificationPermission = async (
  notificationType: string
): Promise<boolean> => {
  try {
    const enabled = await AsyncStorage.getItem(
      `notification_${notificationType}`
    );
    return enabled === "true";
  } catch (error) {
    console.error(`Error checking ${notificationType} permission:`, error);
    return false;
  }
};

export interface BudgetReminder {
  id: string;
  type: "monthly" | "weekly" | "daily";
  message: string;
  amount?: number;
}

export class BudgetReminderService {
  private static instance: BudgetReminderService;

  private constructor() {}

  static getInstance(): BudgetReminderService {
    if (!BudgetReminderService.instance) {
      BudgetReminderService.instance = new BudgetReminderService();
    }
    return BudgetReminderService.instance;
  }

  // Schedule all budget reminders for a user
  // One run at a time, whoever asks: each run cancels the reminders and
  // writes them again, so two at once would leave two of each.
  private queue: Promise<void> = Promise.resolve();
  private inTurn(work: () => Promise<void>): Promise<void> {
    const run = this.queue.then(work);
    this.queue = run.catch(() => {});
    return run;
  }

  scheduleAllBudgetReminders(userId: string): Promise<void> {
    return this.inTurn(() => this.scheduleAllBudgetRemindersNow(userId));
  }

  private async scheduleAllBudgetRemindersNow(userId: string): Promise<void> {
    try {
      // Check if budget reminders are enabled before scheduling
      const isBudgetRemindersEnabled = await checkNotificationPermission(
        "budget-reminders"
      );

      if (!isBudgetRemindersEnabled) {
        // If not enabled, just cancel existing reminders and return
        await this.cancelAllBudgetReminders();
        return;
      }

      // Get user's transactions and recurring transactions
      const [transactions, recurringTransactions] =
        await Promise.all([
          getUserTransactions(userId),
          getUserRecurringTransactions(userId),
        ]);

      // Cancel existing budget reminders
      await this.cancelAllBudgetReminders();

      // Schedule different types of budget reminders using dynamic calculation
      await this.scheduleDynamicBudgetReminders(userId);

      // Category limits can no longer be set or seen in the app, so no
      // alert is sent about one (a limit saved by an older version would
      // otherwise warn about a number nobody can see). Any already on the
      // phone are taken off.
      await notificationService.cancelNotificationsByType("category-over-budget");

      // Schedule weekly budget check notification
      await this.scheduleWeeklyBudgetCheck();
    } catch (error) {
      console.error("Error scheduling budget reminders:", error);
    }
  }

  // Schedule weekly budget check notification
  async scheduleWeeklyBudgetCheck(): Promise<string> {
    try {
      // Check if user has budget reminders enabled
      const isBudgetRemindersEnabled = await checkNotificationPermission(
        "budget-reminders"
      );

      if (!isBudgetRemindersEnabled) {
        return "";
      }

      // Check if we already have a weekly budget check scheduled
      const existingNotifications =
        await notificationService.getScheduledNotifications();
      const existingWeeklyCheck = existingNotifications.find(
        (notification) =>
          notification.content.data?.type === "weekly-budget-check"
      );

      if (existingWeeklyCheck) {
        return existingWeeklyCheck.identifier;
      }

      // Schedule for next Sunday at 10 AM
      const now = new Date();
      const nextSunday = new Date(now);

      // Find next Sunday (or today if it's Sunday and before 10 AM)
      const isTodaySunday = now.getDay() === 0;
      const isBefore10AM = now.getHours() < 10;

      if (isTodaySunday && isBefore10AM) {
        // Today is Sunday and it's before 10 AM, schedule for today
        nextSunday.setHours(10, 0, 0, 0);
      } else {
        // Find next Sunday
        const daysUntilSunday = (7 - now.getDay()) % 7;
        nextSunday.setDate(
          now.getDate() + (daysUntilSunday === 0 ? 7 : daysUntilSunday)
        );
        nextSunday.setHours(10, 0, 0, 0);
      }

      const notificationId = await notificationService.scheduleNotification(
        {
          id: `weekly-budget-check-${Date.now()}`,
          title: say("weekly_title", "Weekly check 📊"),
          body: say(
            "weekly",
            "Take a minute to see how this month is going."
          ),
          data: {
            type: "weekly-budget-check",
            shouldReschedule: true, // Flag to reschedule after firing
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: nextSunday,
          },
        },
        "budget-reminders"
      );

      return notificationId;
    } catch (error) {
      console.error("Error scheduling weekly budget check:", error);
      return "";
    }
  }

  // Reschedule the next weekly budget check (called after notification fires)
  async rescheduleWeeklyBudgetCheck(): Promise<string> {
    try {
      // Check if user still has budget reminders enabled
      const isBudgetRemindersEnabled = await checkNotificationPermission(
        "budget-reminders"
      );

      if (!isBudgetRemindersEnabled) {
        return "";
      }

      // Cancel existing weekly budget check
      const existingNotifications =
        await notificationService.getScheduledNotifications();
      const existingWeeklyCheck = existingNotifications.find(
        (notification) =>
          notification.content.data?.type === "weekly-budget-check"
      );

      if (existingWeeklyCheck) {
        await notificationService.cancelNotification(
          existingWeeklyCheck.identifier
        );
      }

      // Schedule the next one (7 days from now)
      const nextWeek = new Date();
      nextWeek.setDate(nextWeek.getDate() + 7);
      nextWeek.setHours(10, 0, 0, 0);

      return await notificationService.scheduleNotification(
        {
          id: `weekly-budget-check-${Date.now()}`,
          title: say("weekly_title", "Weekly check 📊"),
          body: say(
            "weekly",
            "Take a minute to see how this month is going."
          ),
          data: {
            type: "weekly-budget-check",
            shouldReschedule: true,
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: nextWeek,
          },
        },
        "budget-reminders"
      );
    } catch (error) {
      console.error("Error rescheduling weekly budget check:", error);
      return "";
    }
  }

  // Schedule category-specific over-budget notifications
  async scheduleCategoryOverBudgetNotifications(userId: string): Promise<void> {
    try {
      // Check if budget reminders are enabled before scheduling
      const isBudgetRemindersEnabled = await checkNotificationPermission(
        "budget-reminders"
      );

      if (!isBudgetRemindersEnabled) {
        return; // Budget reminders are disabled
      }

      // Cancel existing category over-budget notifications first
      await notificationService.cancelNotificationsByType(
        "category-over-budget"
      );

      const { overBudgetCategories, totalOverBudget } =
        await this.getCategoryOverBudgetStatus(userId);

      if (overBudgetCategories.length === 0) {
        return; // No over-budget categories
      }

      // Schedule notification for tomorrow morning
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(9, 0, 0, 0); // 9 AM

      let title = say("alert_title", "Budget alert ⚠️");
      let body = "";

      if (overBudgetCategories.length === 1) {
        const category = overBudgetCategories[0];
        body = say("category_over", "{{name}} is over budget by {{amount}}.", {
          name: category.categoryName,
          amount: formatMoney(category.overAmount),
        });
      } else {
        body = say(
          "categories_over",
          "You're over budget in {{count}} categories by {{amount}} total.",
          { count: overBudgetCategories.length, amount: formatMoney(totalOverBudget) }
        );
      }

      if (await amountsHidden()) {
        body =
          overBudgetCategories.length === 1
            ? say("category_over_private", "{{name}} is over budget.", {
                name: overBudgetCategories[0].categoryName,
              })
            : say("categories_over_private", "{{count}} categories are over budget.", {
                count: overBudgetCategories.length,
              });
      }

      // Use a consistent ID to prevent duplicates
      await notificationService.scheduleNotification(
        {
          id: `category-over-budget-${userId}-${Date.now()}`,
          title,
          body,
          data: {
            type: "category-over-budget",
            overBudgetCategories,
            totalOverBudget,
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
            seconds: Math.max(
              300, // Minimum 5 minute delay
              Math.floor((tomorrow.getTime() - Date.now()) / 1000)
            ),
          },
        },
        "budget-reminders"
      );
    } catch (error) {
      console.error(
        "Error scheduling category over-budget notifications:",
        error
      );
    }
  }

  // Schedule smart budget reminders that calculate values at scheduling time
  async scheduleDynamicBudgetReminders(userId: string): Promise<void> {
    try {
      // Check if budget reminders are enabled before scheduling
      const isBudgetRemindersEnabled = await checkNotificationPermission(
        "budget-reminders"
      );

      if (!isBudgetRemindersEnabled) {
        return; // Budget reminders are disabled
      }

      // Cancel existing budget reminders first
      await this.cancelAllBudgetReminders();

      // Get current budget status to determine what type of reminder to send
      const budgetStatus = await this.getCurrentBudgetStatus(userId);
      const { remainingBudget, daysLeft, totalIncome, totalExpenses } =
        budgetStatus;

      if (daysLeft <= 0) return; // End of month
      // Nothing entered this month (a new or reset budget): nothing to say,
      // rather than "$0.00 left" (as the morning check-ins do).
      if (totalIncome <= 0 && totalExpenses <= 0) return;

      // A month that has gone over is said the next morning; near the end
      // of the month there is a check the next day; otherwise in a week.
      const isOverBudget = remainingBudget < 0;
      const isNearEndOfMonth = daysLeft <= 7;

      // Each kind has a fixed time on the calendar (the next 8:00, the next
      // 9:00, the next Monday at 10:00), never "a day or a week from now":
      // the app writes reminders again every time it is opened, and a time
      // counted from then would keep moving away from anyone who opens it
      // often, so they would never get it.
      let reminderType: "urgent" | "weekly" | "monthly" = "monthly";
      let triggerTime: Date;
      if (isOverBudget) {
        reminderType = "urgent";
        triggerTime = nextAt(8);
      } else if (isNearEndOfMonth) {
        reminderType = "weekly";
        triggerTime = nextAt(9);
      } else {
        reminderType = "monthly";
        triggerTime = nextAt(10, 1);
      }
      // A reminder that would land in the next month has nothing true to
      // say about this one.
      if (triggerTime.getMonth() !== new Date().getMonth()) return;

      // The words are written now, for the day the reminder fires: the
      // figures as they will stand that morning if nothing more is entered
      // (what is not spent until then has rolled over). Anything entered in
      // the meantime schedules it again with new figures.
      const statusThen = await this.getCurrentBudgetStatus(userId, triggerTime);
      const { title, body } = createBudgetNotificationContent(
        reminderType,
        statusThen,
        await amountsHidden()
      );

      await notificationService.scheduleNotification(
        {
          id: `budget-reminder-${reminderType}-${userId}-${Date.now()}`,
          title,
          body,
          data: {
            type: "budget-reminder",
            userId,
            reminderType,
            scheduledAt: Date.now(),
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: triggerTime,
          },
        },
        "budget-reminders"
      );

      console.log(
        `Smart budget reminder scheduled: ${reminderType} for ${triggerTime.toLocaleDateString()}`
      );
    } catch (error) {
      console.error("Error scheduling smart budget reminders:", error);
    }
  }

  // Cancel all budget reminders
  async cancelAllBudgetReminders(): Promise<void> {
    try {
      const scheduledNotifications =
        await notificationService.getScheduledNotifications();

      for (const notification of scheduledNotifications) {
        const data = notification.content.data;
        if (
          data?.type === "budget-reminder" ||
          data?.type === "dynamic-budget-reminder" ||
          data?.type === "weekly-budget-check" ||
          // Over budget in a category is a budget reminder too: switching
          // budget reminders off stops it as well.
          data?.type === "category-over-budget"
        ) {
          await notificationService.cancelNotification(notification.identifier);
        }
      }

      console.log("All budget reminders cancelled");
    } catch (error) {
      console.error("Error cancelling budget reminders:", error);
    }
  }

  // Reschedule budget reminders when financial data changes
  async rescheduleBudgetReminders(userId: string): Promise<void> {
    try {
      // Check if budget reminders are enabled
      const isBudgetRemindersEnabled = await checkNotificationPermission(
        "budget-reminders"
      );

      if (!isBudgetRemindersEnabled) {
        return;
      }

      // Cancel existing reminders and schedule new ones with updated data
      await this.inTurn(() => this.scheduleDynamicBudgetReminders(userId));
      console.log("Budget reminders rescheduled with updated data");
    } catch (error) {
      console.error("Error rescheduling budget reminders:", error);
    }
  }

  // Update budget reminders when new transactions are added
  async updateBudgetRemindersOnTransactionChange(
    userId: string
  ): Promise<void> {
    try {
      // Check if budget reminders are enabled
      const isBudgetRemindersEnabled = await checkNotificationPermission(
        "budget-reminders"
      );

      if (!isBudgetRemindersEnabled) {
        return;
      }

      // The reminder's words are written when it is scheduled, so any
      // change to the budget writes it again with the new figures.
      await this.inTurn(() => this.scheduleDynamicBudgetReminders(userId));
    } catch (error) {
      console.error(
        "Error updating budget reminders on transaction change:",
        error
      );
    }
  }

  // Get category-specific over-budget status (matches smart insights logic)
  async getCategoryOverBudgetStatus(userId: string): Promise<{
    overBudgetCategories: Array<{
      categoryName: string;
      spent: number;
      limit: number;
      overAmount: number;
    }>;
    totalOverBudget: number;
  }> {
    try {
      const [transactions, budgetCategories, recurringTransactions] =
        await Promise.all([
          getUserTransactions(userId),
          getUserBudgetCategories(userId),
          getUserRecurringTransactions(userId),
        ]);

      const currentMonth = new Date().getMonth();
      const currentYear = new Date().getFullYear();

      // This month's expense entries, paid bills included (a paid bill is an
      // entry; the unpaid ones are added from the repeating items below).
      const currentMonthTransactions = transactions.filter((transaction) => {
        const transactionDate = new Date(transaction.date);
        return (
          transactionDate.getMonth() === currentMonth &&
          transactionDate.getFullYear() === currentYear &&
          transaction.type === "expense" &&
          // A balance correction is not spending in any category.
          !transaction.isAdjustment
        );
      });

      // Calculate spending by category
      const categorySpending: Record<string, number> = {};
      currentMonthTransactions.forEach((transaction) => {
        const category = transaction.category;
        categorySpending[category] =
          (categorySpending[category] || 0) + transaction.amount;
      });

      // Refunds take spending back in their category, as everywhere else.
      transactions
        .filter((transaction) => {
          const date = new Date(transaction.date);
          return (
            date.getMonth() === currentMonth &&
            date.getFullYear() === currentYear &&
            isRefund(transaction)
          );
        })
        .forEach((transaction) => {
          const category = transaction.category;
          categorySpending[category] =
            (categorySpending[category] || 0) - (Number(transaction.amount) || 0);
        });

      // Repeating bills not yet paid this month, as the Budget screen counts
      // them (paid ones are already among the month's entries above).
      const now = new Date();
      occurrencesForMonth(
        recurringTransactions,
        currentMonthTransactions,
        now.getFullYear(),
        now.getMonth()
      )
        .filter((bill: any) => bill.type === "expense")
        .forEach((bill: any) => {
          categorySpending[bill.category] =
            (categorySpending[bill.category] || 0) +
            (Number(bill.amount) || 0);
        });

      // Check each budget category for over-budget spending
      const overBudgetCategories: Array<{
        categoryName: string;
        spent: number;
        limit: number;
        overAmount: number;
      }> = [];
      let totalOverBudget = 0;

      budgetCategories.forEach((category) => {
        const spent = categorySpending[category.name] || 0;

        if (spent > category.monthlyLimit && category.monthlyLimit > 0) {
          const overAmount = spent - category.monthlyLimit;
          totalOverBudget += overAmount;
          overBudgetCategories.push({
            categoryName: category.name,
            spent,
            limit: category.monthlyLimit,
            overAmount,
          });
        }
      });

      return {
        overBudgetCategories,
        totalOverBudget,
      };
    } catch (error) {
      console.error("Error getting category over-budget status:", error);
      return {
        overBudgetCategories: [],
        totalOverBudget: 0,
      };
    }
  }

  // Get current budget status
  async getCurrentBudgetStatus(
    userId: string,
    /** The moment the figures are for: now, or when a reminder will fire. */
    at: Date = new Date()
  ): Promise<BudgetStatus> {
    try {
      // Leftover always goes into savings; until the plan is read, from
      // last month, as the app counts it (see carryStartOf).
      let carryStart: number = carryStartOf(EMPTY_PLAN, at);
      const [transactions, recurringTransactions, savingsPlan] =
        await Promise.all([
          getUserTransactions(userId),
          getUserRecurringTransactions(userId),
          // The budget's saving (a partner's shared one included), by month.
          readBudgetPlan(userId)
            .then((plan) => {
              // Reminders can run before any screen has: from when income
              // waits to be confirmed is part of the same plan.
              if (plan.incomeFrom !== null && plan.incomeFrom > 0) {
                setIncomeConfirmedFrom(plan.incomeFrom);
              }
              carryStart = carryStartOf(plan, at);
              return plan.saving;
            })
            .catch(() => ({})),
        ]);
      // The same figures as the Budget card: the monthly saving kept back,
      // corrections apart from income and spending, and today's amount with
      // what has rolled over.
      return budgetStatusOf(
        transactions,
        recurringTransactions,
        savingsPlan,
        at,
        // Money from earlier months, as the card counts it.
        carryInto(
          transactions,
          recurringTransactions,
          carryStart,
          at.getFullYear() * 12 + at.getMonth(),
          at
        )
      );
    } catch (error) {
      console.error("Error getting budget status:", error);
      return {
        totalIncome: 0,
        totalExpenses: 0,
        remainingBudget: 0,
        budgetLimit: 0,
        daysLeft: 0,
        rolledOver: 0,
        todayAmount: 0,
        shortfall: null,
        untilPayday: null,
      };
    }
  }
}

export const budgetReminderService = BudgetReminderService.getInstance();
