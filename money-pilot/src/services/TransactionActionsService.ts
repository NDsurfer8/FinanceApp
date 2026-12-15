export interface RecurringTransactionTemplate {
  name: string;
  amount: number;
  type: "income" | "expense";
  category: string;
  frequency: "weekly" | "biweekly" | "monthly";
  originalFrequency?: "weekly" | "biweekly" | "monthly";
  // 7 or 14 for an item that really comes every week or two (each one on
  // its own day, for its own amount). Absent for monthly items.
  everyDays?: 7 | 14;
  // For an item that comes twice a month: its two days (see recurring).
  semiDays?: [number, number];
  paymentType?: "debit" | "credit";
  autoPay?: boolean; // Paid by the bank itself: counts as paid on its day
  startDate: number;
  endDate?: number;
  isActive: boolean;
  userId: string;
  createdAt: number;
  updatedAt: number;
  totalOccurrences?: number;
}

export class TransactionActionsService {
  /**
   * Creates a recurring transaction template from form data
   */
  static createRecurringTemplate(
    formData: {
      description: string;
      amount: string;
      category: string;
      type: "income" | "expense";
      frequency: "weekly" | "biweekly" | "semimonthly" | "monthly";
      date: number;
      /** For twice a month: its two days (the 15th and the last day if not given). */
      semiDays?: [number, number];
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
      // Twice a month is kept as monthly with its two days (see recurring).
      frequency: formData.frequency === "semimonthly" ? "monthly" : formData.frequency,
      ...(everyDays ? { everyDays } : {}),
      ...(formData.frequency === "semimonthly"
        ? { semiDays: formData.semiDays ?? [15, 31] }
        : {}),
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
}
