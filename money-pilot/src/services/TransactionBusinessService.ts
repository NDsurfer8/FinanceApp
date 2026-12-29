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
   * Creates a new recurring transaction from scratch
   */
  static async createNewRecurringTransaction(
    template: RecurringTransactionTemplate
  ): Promise<TransactionOperationResult> {
    try {
      const { createRecurringTransaction } = await import(
        "./transactionService"
      );

      const recurringTransactionId = await createRecurringTransaction(template);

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
}
