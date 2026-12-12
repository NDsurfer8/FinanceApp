import { Transaction, RecurringTransaction } from "./userData";
import {
  TransactionActionsService,
  RecurringTransactionTemplate,
} from "./TransactionActionsService";

export interface TransactionOperationResult {
  success: boolean;
  message: string;
  data?: any;
  error?: string;
}

export class TransactionBusinessService {
  /**
   * Stops future recurring transactions by setting an end date
   */
  static async stopFutureRecurring(
    transaction: Transaction,
    userId: string
  ): Promise<TransactionOperationResult> {
    try {
      const { updateRecurringTransactionEndDate } = await import(
        "./transactionService"
      );

      const recurringTransactionId =
        transaction.recurringTransactionId || transaction.id;

      if (!recurringTransactionId) {
        throw new Error("Recurring transaction ID is required");
      }

      // Set end date to the end of the current month being edited
      const editDate = new Date(transaction.date);
      const endOfMonth = new Date(
        editDate.getFullYear(),
        editDate.getMonth() + 1,
        0
      );
      endOfMonth.setHours(23, 59, 59, 999);

      await updateRecurringTransactionEndDate(
        userId,
        recurringTransactionId,
        endOfMonth.getTime()
      );

      return {
        success: true,
        message: TransactionActionsService.getSuccessMessage("stopFuture"),
        data: { endDate: endOfMonth.getTime() },
      };
    } catch (error) {
      console.error("Error stopping future recurring:", error);
      return {
        success: false,
        message: "Failed to stop future recurring transactions",
        error: error instanceof Error ? error.message : "Unknown error",
      };
    }
  }

  /**
   * Deletes a recurring transaction or month override
   */
  static async deleteRecurringTransaction(
    transaction: Transaction,
    userId: string,
    isFutureMonth: boolean,
    monthKey: string
  ): Promise<TransactionOperationResult> {
    try {
      const recurringTransactionId =
        transaction.recurringTransactionId || transaction.id;

      if (!recurringTransactionId) {
        throw new Error("Recurring transaction ID is required");
      }

      if (isFutureMonth) {
        // Delete only the month override
        const { deleteMonthOverride } = await import("./transactionService");
        await deleteMonthOverride(userId, recurringTransactionId, monthKey);

        return {
          success: true,
          message: TransactionActionsService.getSuccessMessage(
            "delete",
            true,
            monthKey
          ),
          data: { deletedMonthKey: monthKey },
        };
      } else {
        // Delete the entire recurring transaction
        const { deleteRecurringTransaction } = await import(
          "./transactionService"
        );
        await deleteRecurringTransaction(recurringTransactionId, userId);

        return {
          success: true,
          message: TransactionActionsService.getSuccessMessage("delete"),
          data: { deletedRecurringId: recurringTransactionId },
        };
      }
    } catch (error) {
      console.error("Error deleting recurring transaction:", error);
      return {
        success: false,
        message: "Failed to delete recurring transaction",
        error: error instanceof Error ? error.message : "Unknown error",
      };
    }
  }

  /**
   * Creates a new recurring transaction from scratch
   */
  static async createNewRecurringTransaction(
    template: RecurringTransactionTemplate
  ): Promise<TransactionOperationResult> {
    try {
      const { createRecurringTransaction } = await import(
        "./transactionService"
      );

      const recurringTransactionId = await createRecurringTransaction(
        template,
        undefined // Don't create initial transaction for new recurring transactions
      );

      return {
        success: true,
        message: TransactionActionsService.getSuccessMessage("create"),
        data: { recurringTransactionId },
      };
    } catch (error) {
      console.error("Error creating recurring transaction:", error);
      return {
        success: false,
        message: "Failed to create recurring transaction",
        error: error instanceof Error ? error.message : "Unknown error",
      };
    }
  }

  /**
   * Converts a recurring transaction back to a regular transaction
   */
  static async convertToRegular(
    transaction: Transaction,
    formData: {
      description: string;
      amount: string;
      category: string;
      type: "income" | "expense";
      date: number;
    },
    userId: string
  ): Promise<TransactionOperationResult> {
    try {
      const { deleteRecurringTransaction } = await import(
        "./transactionService"
      );
      const { saveTransaction } = await import("./userData");

      // Create new regular transaction
      const newTransaction = {
        id: Date.now().toString(),
        description: formData.description,
        amount: parseFloat(formData.amount.replace(/,/g, "")),
        category: formData.category,
        type: formData.type,
        date: formData.date,
        userId: userId,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      // Delete the recurring transaction
      const recurringTransactionId =
        transaction.recurringTransactionId || transaction.id;

      if (!recurringTransactionId) {
        throw new Error("Recurring transaction ID is required");
      }

      await deleteRecurringTransaction(recurringTransactionId, userId);

      // Save the new regular transaction
      const savedTransactionId = await saveTransaction(newTransaction);

      return {
        success: true,
        message: "Recurring transaction converted to regular transaction!",
        data: {
          newTransactionId: savedTransactionId,
          deletedRecurringId: recurringTransactionId,
        },
      };
    } catch (error) {
      console.error("Error converting to regular:", error);
      return {
        success: false,
        message: "Failed to convert recurring transaction to regular",
        error: error instanceof Error ? error.message : "Unknown error",
      };
    }
  }
}
