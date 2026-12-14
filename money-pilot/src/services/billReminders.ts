import { amountsHidden } from "./checkInSchedule";
import { notificationService } from "./notifications";
import { getUserTransactions, getUserRecurringTransactions } from "./userData";
import * as Notifications from "expo-notifications";
import { occurrencesForMonth } from "./recurring";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { formatMoney } from "../utils/money";
import { say } from "./notifyText";

export interface BillReminder {
  id: string;
  billName: string;
  dueDate: Date;
  amount: number;
  reminderDays: number;
  isRecurring: boolean;
}

// How far ahead bill reminders are put on the phone, and for how many
// bills at most (see scheduleAllNow).
const BILL_DAYS_AHEAD = 35;
const MAX_BILLS = 20;

export class BillReminderService {
  private static instance: BillReminderService;

  private constructor() {}

  static getInstance(): BillReminderService {
    if (!BillReminderService.instance) {
      BillReminderService.instance = new BillReminderService();
    }
    return BillReminderService.instance;
  }

  // One run at a time, whoever asks: each run cancels the reminders and
  // writes them again, so two at once would leave two of each.
  private queue: Promise<void> = Promise.resolve();

  // Schedule all bill reminders for a user
  scheduleAllBillReminders(userId: string): Promise<void> {
    const run = this.queue.then(() => this.scheduleAllNow(userId));
    this.queue = run.catch(() => {});
    return run;
  }

  private async scheduleAllNow(userId: string): Promise<void> {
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

      // Every bill due soon, gathered first, then only the nearest are put
      // on the phone: iPhone keeps 64 notifications at most (and drops the
      // rest without a word), and these are written again whenever the app
      // is opened, so the near future is all that needs to be there.
      const upcoming: { name: string; due: Date; amount: number; repeating: boolean }[] = [];

      // Schedule reminders for regular transactions with due dates
      for (const transaction of transactions) {
        // Only one-off expenses entered for a later day. Something logged
        // or ticked today is dated noon today, and is not a bill to come;
        // neither is a payment of a repeating bill, nor a correction.
        if (
          transaction.type === "expense" &&
          transaction.date &&
          !transaction.recurringTransactionId &&
          !transaction.isAdjustment
        ) {
          const dueDate = new Date(transaction.date);
          const now = new Date();
          const tomorrow = new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate() + 1
          );

          if (dueDate >= tomorrow) {
            upcoming.push({
              name: transaction.description,
              due: dueDate,
              amount: transaction.amount,
              repeating: false,
            });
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
          upcoming.push({
            name: bill.description,
            due: dueDate,
            amount: Number(bill.amount) || 0,
            repeating: true,
          });
        }
      }

      // The next 35 days, soonest first, 20 bills at most (two reminders
      // each): with the mornings and budget reminders, well inside 64.
      const horizon = Date.now() + BILL_DAYS_AHEAD * 86400000;
      const nearest = upcoming
        .filter((bill) => bill.due.getTime() <= horizon)
        .sort((a, b) => a.due.getTime() - b.due.getTime())
        .slice(0, MAX_BILLS);
      for (const bill of nearest) {
        await this.scheduleBillReminder(bill.name, bill.due, bill.amount, bill.repeating);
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
      // Two reminders at most, each at 9 in the morning and only if that
      // moment is still to come: a few days before, and on the day. A bill
      // whose reminders have passed gets none: the Budget screen shows it
      // as due or overdue, and a reminder minutes after every save would
      // only be noise.
      const at = (daysBefore: number) =>
        new Date(
          dueDate.getFullYear(),
          dueDate.getMonth(),
          dueDate.getDate() - daysBefore,
          9
        );
      // The time in the id keeps a fresh schedule from being mistaken for
      // a repeat of the one it replaces.
      const stamp = Date.now();
      // Left out when amounts are hidden from notifications.
      const amountText = (await amountsHidden())
        ? ""
        : ` ${say("bill_amount", "Amount: {{amount}}", { amount: formatMoney(amount) })}`;
      const plan = [
        {
          id: `bill-reminder-${billName}-${dueDate.getTime()}-${stamp}`,
          type: "bill-reminder",
          when: at(reminderDays),
          title: say("bill_soon_title", "Bill due soon 📅"),
          body: `${
            reminderDays === 1
              ? say("bill_tomorrow", "{{name}} is due tomorrow.", { name: billName })
              : say("bill_soon", "{{name}} is due in {{count}} days.", {
                  name: billName,
                  count: reminderDays,
                })
          }${amountText}`,
        },
        {
          id: `bill-due-today-${billName}-${dueDate.getTime()}-${stamp}`,
          type: "bill-due-today",
          when: at(0),
          title: say("bill_today_title", "Bill due today 📅"),
          body: `${say("bill_today", "{{name}} is due today.", { name: billName })}${amountText}`,
        },
      ];
      for (const reminder of plan) {
        if (reminder.when.getTime() <= Date.now()) continue;
        await notificationService.scheduleNotification(
          {
            id: reminder.id,
            title: reminder.title,
            body: reminder.body,
            data: {
              type: reminder.type,
              billName,
              amount,
              dueDate: dueDate.toISOString(),
              reminderDays,
              isRecurring,
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: reminder.when,
            },
          },
          "bill-reminders"
        );
      }
    } catch (error) {
      console.error("Error scheduling a bill reminder:", error);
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
