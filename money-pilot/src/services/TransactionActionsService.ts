import { Transaction, RecurringTransaction } from "./userData";

export interface TransactionActions {
  canDelete: boolean;
  canStopFuture: boolean;
  canModify: boolean;
  availableActions: string[];
  deleteButtonText: string;
  stopFutureButtonText: string;
}

export interface MonthOverrideData {
  amount: number;
  category: string;
  name: string;
}

export interface RecurringTransactionTemplate {
  name: string;
  amount: number;
  type: "income" | "expense";
  category: string;
  frequency: "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly";
  originalFrequency?: "weekly" | "biweekly" | "monthly";
  // 7 or 14 for an item that really comes every week or two (each one on
  // its own day, for its own amount). Absent for monthly items.
  everyDays?: 7 | 14;
  paymentType?: "debit" | "credit";
  autoPay?: boolean; // Paid by the bank itself: counts as paid on its day
  startDate: number;
  endDate?: number;
  isActive: boolean;
  userId: string;
  createdAt: number;
  updatedAt: number;
  totalOccurrences?: number;
  // Bank transaction metadata (preserved when converting from bank transaction)
  bankTransactionId?: string; // ID of original bank transaction
  sourceAccountId?: string; // Plaid account_id for auto-imported transactions
  sourceInstitution?: string; // Bank name for auto-imported transactions
  sourceItemId?: string; // Plaid item_id for auto-imported transactions
  isAutoImported?: boolean; // Flag to distinguish manual vs auto-imported recurring transactions
}

export class TransactionActionsService {
  /**
   * Checks if a recurring transaction was created from a bank transaction
   */
  static isRecurringFromBankTransaction(
    recurringTransaction: RecurringTransaction
  ): boolean {
    return Boolean(
      recurringTransaction.isAutoImported ||
        recurringTransaction.bankTransactionId ||
        recurringTransaction.sourceAccountId
    );
  }

  /**
   * Gets the bank source information for a recurring transaction
   */
  static getBankSourceInfo(recurringTransaction: RecurringTransaction): {
    institution?: string;
    accountId?: string;
    itemId?: string;
    bankTransactionId?: string;
  } {
    return {
      institution: recurringTransaction.sourceInstitution,
      accountId: recurringTransaction.sourceAccountId,
      itemId: recurringTransaction.sourceItemId,
      bankTransactionId: recurringTransaction.bankTransactionId,
    };
  }

  /**
   * Determines what actions are available for a transaction
   */
  static getAvailableActions(
    transaction: Transaction,
    originalRecurringData?: {
      amount: number;
      category: string;
      name: string;
    } | null,
    isEditMode: boolean = false
  ): TransactionActions {
    const isRecurring = Boolean(
      transaction.isRecurring || transaction.recurringTransactionId
    );
    const hasEndDate = Boolean(transaction.endDate);

    // Check if transaction has been modified from original (only for recurring transactions)
    const isModified = isRecurring
      ? this.isTransactionModified(transaction, originalRecurringData)
      : false;

    // Determine available actions
    const canDelete = isEditMode; // Always show delete button in edit mode
    const canStopFuture = isEditMode && isRecurring && !hasEndDate;
    const canModify = isEditMode;

    const availableActions: string[] = [];
    if (canDelete) availableActions.push("delete");
    if (canStopFuture) availableActions.push("stopFuture");
    if (canModify) availableActions.push("modify");

    // Get button text
    const deleteButtonText = this.getButtonText("delete", isRecurring, false);
    const stopFutureButtonText = this.getButtonText(
      "stopFuture",
      isRecurring,
      false
    );

    return {
      canDelete,
      canStopFuture,
      canModify,
      availableActions,
      deleteButtonText,
      stopFutureButtonText,
    };
  }

  /**
   * Checks if a transaction has been modified from its original recurring template
   */
  static isTransactionModified(
    transaction: Transaction,
    originalRecurringData?: {
      amount: number;
      category: string;
      name: string;
    } | null
  ): boolean {
    // If no original data, transaction is not modified
    if (!originalRecurringData || !transaction.amount) return false;

    const currentAmount =
      typeof transaction.amount === "string"
        ? parseFloat(transaction.amount)
        : transaction.amount;

    return (
      currentAmount !== originalRecurringData.amount ||
      transaction.category !== originalRecurringData.category ||
      transaction.description !== originalRecurringData.name
    );
  }

  /**
   * Determines if a transaction is in a future month
   */
  static isFutureMonth(transactionDate: number): boolean {
    const editDate = new Date(transactionDate);
    const currentDate = new Date();
    return editDate > currentDate;
  }

  /**
   * Generates a month key for overrides (e.g., "YYYY-MM")
   */
  static generateMonthKey(date: number): string {
    const editDate = new Date(date);
    return `${editDate.getFullYear()}-${String(
      editDate.getMonth() + 1
    ).padStart(2, "0")}`;
  }

  /**
   * Calculates monthly equivalent amount based on frequency
   */
  static calculateMonthlyAmount(
    amount: string | number,
    frequency: string
  ): number {
    const numAmount =
      typeof amount === "string" ? parseFloat(amount) || 0 : amount;

    switch (frequency) {
      // A year has 52 weeks, so an average month has 52/12 (about 4.33),
      // not 4. Using 4 would lose four weeks of the item every year.
      case "weekly":
        return Math.round(((numAmount * 52) / 12) * 100) / 100;
      case "biweekly":
        return Math.round(((numAmount * 26) / 12) * 100) / 100;
      case "monthly":
        return numAmount; // No multiplication needed
      default:
        return numAmount;
    }
  }

  /**
   * Creates a recurring transaction template from form data
   */
  static createRecurringTemplate(
    formData: {
      description: string;
      amount: string;
      category: string;
      type: "income" | "expense";
      frequency: "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly";
      date: number;
      endDate?: number;
      paymentType?: "debit" | "credit";
      autoPay?: boolean;
    },
    userId: string
  ): RecurringTransactionTemplate {
    // A weekly or two-weekly item keeps its real amount and its real days:
    // nothing is averaged into a monthly figure.
    const everyDays =
      formData.frequency === "weekly"
        ? 7
        : formData.frequency === "biweekly"
        ? 14
        : undefined;
    const start = new Date(formData.date);

    return {
      name: formData.description,
      amount: parseFloat(String(formData.amount).replace(/,/g, "")) || 0,
      type: formData.type,
      category: formData.category,
      frequency: formData.frequency,
      ...(everyDays ? { everyDays } : {}),
      ...(formData.paymentType ? { paymentType: formData.paymentType } : {}),
      ...(formData.autoPay ? { autoPay: true } : {}),
      // Midday, so the day stays the same if the phone changes time zone.
      startDate: new Date(
        start.getFullYear(),
        start.getMonth(),
        start.getDate(),
        12
      ).getTime(),
      endDate: formData.endDate,
      isActive: true,
      userId,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      totalOccurrences: 0, // Initialize count of generated transactions
    };
  }

  /**
   * Determines the appropriate success message based on action and context
   */
  static getSuccessMessage(
    action: "create" | "update" | "delete" | "stopFuture" | "convert",
    isFutureMonth: boolean = false,
    monthKey?: string
  ): string {
    switch (action) {
      case "create":
        return "Recurring transaction created! It will appear in future months.";
      case "update":
        return isFutureMonth
          ? `Recurring transaction updated for ${monthKey}! This change only affects this specific month.`
          : "Recurring transaction updated! Future occurrences will reflect these changes.";
      case "delete":
        return isFutureMonth
          ? "Custom amount deleted! This month will use the standard recurring amount."
          : "Recurring transaction deleted! All future recurring transactions will stop.";
      case "stopFuture":
        return "Future recurring transactions stopped! Your custom amounts are preserved.";
      case "convert":
        return "Transaction converted to recurring successfully!";
      default:
        return "Action completed successfully!";
    }
  }

  /**
   * Gets the appropriate button text based on action and context
   */
  static getButtonText(
    action: "delete" | "stopFuture",
    isRecurring: boolean = false,
    isFutureMonth: boolean = false
  ): string {
    switch (action) {
      case "delete":
        if (isRecurring) {
          return isFutureMonth ? "Delete Custom Amount" : "Delete Recurring";
        } else {
          return "Delete";
        }
      case "stopFuture":
        return "Stop Future Recurring";
      default:
        return "Action";
    }
  }
}
