import { amountsHidden } from "./checkInSchedule";
import { notificationService } from "./notifications";
import { getUserTransactions, getUserRecurringTransactions } from "./userData";
import * as Notifications from "expo-notifications";
import { billsToRemind, BILL_DAYS_AHEAD } from "./billReminderPlan";
import type { BillToRemind } from "./billReminderPlan";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { formatMoney } from "../utils/money";
import { say, sayKey } from "./notifyText";

// For how many bills at most reminders are put on the phone (see
// scheduleAllNow; how far ahead is BILL_DAYS_AHEAD).
const MAX_BILLS = 20;
// When each overdue bill's one reminder is (or was) due, by bill.
const OVERDUE_KEY = "bill-overdue-reminders";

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

      // Every bill due soon (see billReminderPlan: overdue bills once, and
      // the credit card), then only the nearest are put on the phone:
      // iPhone keeps 64 notifications at most (and drops the rest without a
      // word), and these are written again whenever the app is opened, so
      // the near future is all that needs to be there.
      const now = new Date();
      const upcoming = billsToRemind(transactions, recurringTransactions, now, {
        cardName: sayKey("home.card_title", "Credit card"),
        daysAhead: BILL_DAYS_AHEAD,
      });
      // 20 bills at most (two reminders each): with the mornings and budget
      // reminders, well inside 64.
      const nearest = upcoming.slice(0, MAX_BILLS);
      const said = await this.overdueSaid(nearest);
      for (const bill of nearest) {
        if (bill.overdue) {
          const at = said.get(bill.key);
          if (at !== undefined) await this.scheduleOverdueReminder(bill.name, bill.amount, new Date(at), bill.key);
          continue;
        }
        await this.scheduleBillReminder(bill.name, new Date(bill.due), bill.amount, bill.repeating);
      }
    } catch (error) {
      console.error("Error scheduling bill reminders:", error);
    }
  }

  /**
   * When each overdue bill's single reminder goes off: at 9:00 the first
   * time the bill is seen late, kept across rewrites, and never again once
   * that moment has passed (it has been said). Bills no longer late are
   * forgotten. Gives only those still to go off.
   */
  private async overdueSaid(bills: BillToRemind[]): Promise<Map<string, number>> {
    let stored: Record<string, number> = {};
    try {
      stored = JSON.parse((await AsyncStorage.getItem(OVERDUE_KEY)) || "{}") || {};
    } catch {
      stored = {};
    }
    const now = new Date();
    const nine = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9).getTime();
    const next = nine > now.getTime() ? nine : nine + 86400000;
    const kept: Record<string, number> = {};
    const toGo = new Map<string, number>();
    for (const bill of bills.filter((item) => item.overdue)) {
      const at = Number(stored[bill.key]) > 0 ? Number(stored[bill.key]) : next;
      kept[bill.key] = at;
      if (at > now.getTime()) toGo.set(bill.key, at);
    }
    await AsyncStorage.setItem(OVERDUE_KEY, JSON.stringify(kept)).catch(() => {});
    return toGo;
  }

  /** The one reminder for a bill already late. */
  private async scheduleOverdueReminder(billName: string, amount: number, when: Date, key: string) {
    try {
      const amountText = (await amountsHidden())
        ? ""
        : ` ${say("bill_amount", "Amount: {{amount}}", { amount: formatMoney(amount) })}`;
      await notificationService.scheduleNotification(
        {
          id: `bill-overdue-${key}-${Date.now()}`,
          title: say("bill_overdue_title", "Bill overdue 📅"),
          body: `${say("bill_overdue", "{{name}} is overdue.", { name: billName })}${amountText}`,
          data: { type: "bill-reminder", billName, amount, overdue: true },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
        },
        "bill-reminders"
      );
    } catch (error) {
      console.error("Error scheduling an overdue bill reminder:", error);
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
}

export const billReminderService = BillReminderService.getInstance();
