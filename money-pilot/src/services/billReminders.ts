import { notificationService } from "./notifications";
import { getUserTransactions, getUserRecurringTransactions } from "./userData";
import * as Notifications from "expo-notifications";
import { occurrencesForMonth } from "./recurring";
import AsyncStorage from "@react-native-async-storage/async-storage";

export interface BillReminder {
  id: string;
  billName: string;
  dueDate: Date;
  amount: number;
  reminderDays: number;
  isRecurring: boolean;
}

export class BillReminderService {
  private static instance: BillReminderService;

  private constructor() {}

  static getInstance(): BillReminderService {
    if (!BillReminderService.instance) {
      BillReminderService.instance = new BillReminderService();
    }
    return BillReminderService.instance;
  }

  // Schedule all bill reminders for a user
  async scheduleAllBillReminders(userId: string): Promise<void> {
    try {
      // Check if bill reminders are enabled before scheduling
      const billRemindersEnabled = await AsyncStorage.getItem(
        `notification_bill-reminders`
      );
      const isBillRemindersEnabled = billRemindersEnabled === "true";

      if (!isBillRemindersEnabled) {
        return; // Bill reminders are disabled
      }
      // Get all transactions and recurring transactions
      const [transactions, recurringTransactions] = await Promise.all([
        getUserTransactions(userId),
        getUserRecurringTransactions(userId),
      ]);

      // Cancel existing bill reminders first
      await this.cancelAllBillReminders();

      // Schedule reminders for regular transactions with due dates
      for (const transaction of transactions) {
        if (transaction.type === "expense" && transaction.date) {
          const dueDate = new Date(transaction.date);
          const now = new Date();

          // Only schedule if due date is in the future
          if (dueDate > now) {
            await this.scheduleBillReminder(
              transaction.description,
              dueDate,
              transaction.amount,
              false
            );
          }
        }
      }

      // Repeating bills: what this month and next month actually have due,
      // worked out the same way as the Budget screen. A bill that has ended,
      // is skipped for the month or is already paid gets no reminder, and a
      // month with its own amount uses that amount.
      const today = new Date();
      for (const offset of [0, 1]) {
        const month = new Date(today.getFullYear(), today.getMonth() + offset, 1);
        const entries = transactions.filter((item: any) => {
          const date = new Date(item.date);
          return (
            date.getFullYear() === month.getFullYear() &&
            date.getMonth() === month.getMonth()
          );
        });
        const due = occurrencesForMonth(
          recurringTransactions,
          entries,
          month.getFullYear(),
          month.getMonth()
        ).filter((bill: any) => bill.type === "expense" && !bill.autoPay);
        for (const bill of due) {
          const dueDate = new Date(bill.date);
          if (dueDate <= today) continue;
          await this.scheduleBillReminder(
            bill.description,
            dueDate,
            Number(bill.amount) || 0,
            true
          );
        }
      }
    } catch (error) {
      console.error("Error scheduling bill reminders:", error);
    }
  }

  // Schedule a single bill reminder
  async scheduleBillReminder(
    billName: string,
    dueDate: Date,
    amount: number,
    isRecurring: boolean = false,
    reminderDays: number = 3
  ): Promise<void> {
    try {
      const reminderDate = new Date(dueDate);
      reminderDate.setDate(reminderDate.getDate() - reminderDays);

      // Check if bill is due today or overdue
      const isDueToday = dueDate.toDateString() === new Date().toDateString();
      const isOverdue = dueDate < new Date();
      const isDueSoon =
        dueDate.getTime() - new Date().getTime() <= 7 * 24 * 60 * 60 * 1000; // Within 7 days

      if (
        reminderDate <= new Date() &&
        !isDueToday &&
        !isOverdue &&
        !isDueSoon
      ) {
        return;
      }

      // Calculate seconds until reminder with minimum delay
      const secondsUntilReminder = Math.max(
        300, // Minimum 5 minute delay to prevent immediate firing
        Math.floor((reminderDate.getTime() - Date.now()) / 1000)
      );

      if (isDueToday || isOverdue) {
        // Send notification for bills due today or overdue with minimum delay
        await notificationService.scheduleNotification(
          {
            id: `bill-reminder-${billName}-${dueDate.getTime()}`,
            title: isOverdue ? "🚨 Overdue Bill!" : "🚨 Bill Due Today!",
            body: `${billName} ${
              isOverdue ? "was due" : "is due today"
            }! Amount: $${amount.toFixed(2)}`,
            data: {
              type: "bill-reminder",
              billName,
              amount,
              dueDate: dueDate.toISOString(),
              reminderDays,
              isRecurring,
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
              seconds: secondsUntilReminder,
            },
          },
          "bill-reminders"
        );
      } else {
        // For future bills, schedule with delay
        await notificationService.scheduleNotification(
          {
            id: `bill-reminder-${billName}-${dueDate.getTime()}`,
            title: "📅 Bill Due Soon",
            body: `${billName} is due in ${reminderDays} day${
              reminderDays > 1 ? "s" : ""
            }. Amount: $${amount.toFixed(2)}`,
            data: {
              type: "bill-reminder",
              billName,
              amount,
              dueDate: dueDate.toISOString(),
              reminderDays,
              isRecurring,
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
              seconds: secondsUntilReminder,
            },
          },
          "bill-reminders"
        );
      }

      // Also schedule a day-of reminder with minimum delay
      if (isDueToday || isOverdue) {
        const secondsUntilDue = Math.max(
          300, // Minimum 5 minute delay
          Math.floor((dueDate.getTime() - Date.now()) / 1000)
        );

        await notificationService.scheduleNotification(
          {
            id: `bill-due-today-${billName}-${dueDate.getTime()}`,
            title: "🚨 Bill Due Today",
            body: `${billName} is due today! Amount: $${amount.toFixed(2)}`,
            data: {
              type: "bill-due-today",
              billName,
              amount,
              dueDate: dueDate.toISOString(),
              isRecurring,
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
              seconds: secondsUntilDue,
            },
          },
          "bill-reminders"
        );
      }
    } catch (error) {
      console.error(`Error scheduling reminder for ${billName}:`, error);
    }
  }

  // Cancel all bill reminders
  async cancelAllBillReminders(): Promise<void> {
    try {
      const scheduledNotifications =
        await notificationService.getScheduledNotifications();

      for (const notification of scheduledNotifications) {
        const data = notification.content.data;
        if (data?.type === "bill-reminder" || data?.type === "bill-due-today") {
          await notificationService.cancelNotification(notification.identifier);
        }
      }
    } catch (error) {
      console.error("Error cancelling bill reminders:", error);
    }
  }

  // Get upcoming bills for a user
  async getUpcomingBills(
    userId: string,
    daysAhead: number = 30
  ): Promise<BillReminder[]> {
    try {
      const [transactions, recurringTransactions] = await Promise.all([
        getUserTransactions(userId),
        getUserRecurringTransactions(userId),
      ]);

      const upcomingBills: BillReminder[] = [];
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() + daysAhead);

      // Add regular transactions
      for (const transaction of transactions) {
        if (transaction.type === "expense" && transaction.date) {
          const dueDate = new Date(transaction.date);
          if (dueDate >= new Date() && dueDate <= cutoffDate) {
            upcomingBills.push({
              id: transaction.id || `transaction-${transaction.date}`,
              billName: transaction.description,
              dueDate,
              amount: transaction.amount,
              reminderDays: 3,
              isRecurring: false,
            });
          }
        }
      }

      // Add repeating bills actually due (not ended, skipped or paid).
      const today = new Date();
      for (const offset of [0, 1]) {
        const month = new Date(today.getFullYear(), today.getMonth() + offset, 1);
        const entries = transactions.filter((item: any) => {
          const date = new Date(item.date);
          return (
            date.getFullYear() === month.getFullYear() &&
            date.getMonth() === month.getMonth()
          );
        });
        occurrencesForMonth(
          recurringTransactions,
          entries,
          month.getFullYear(),
          month.getMonth()
        )
          .filter((bill: any) => bill.type === "expense" && !bill.autoPay)
          .forEach((bill: any) => {
            const dueDate = new Date(bill.date);
            if (dueDate < today || dueDate > cutoffDate) return;
            upcomingBills.push({
              id: bill.id,
              billName: bill.description,
              dueDate,
              amount: Number(bill.amount) || 0,
              reminderDays: 3,
              isRecurring: true,
            });
          });
      }

      // Sort by due date
      return upcomingBills.sort(
        (a, b) => a.dueDate.getTime() - b.dueDate.getTime()
      );
    } catch (error) {
      console.error("Error getting upcoming bills:", error);
      return [];
    }
  }
}

export const billReminderService = BillReminderService.getInstance();
