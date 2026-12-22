import {
  ref,
  get,
  set as sendSet,
  push as sendPush,
  update as sendUpdate,
  remove as sendRemove,
  serverTimestamp,
} from "firebase/database";
import { ENTRY_RULES_VERSION } from "./partnerVersion";
import { SAMPLE_BUDGET, guardedWrite, sample } from "../dev/sampleBudget";
import {
  isPendingId,
  outboxIdOf,
  removePending,
  replacePending,
  sendingOf,
  sentIdOf,
} from "./outbox";
import { budgetUid } from "./sharedBudget";
import { onTheirDays, stampLocalDate } from "../utils/dateUtils";
import { filedMonthOf } from "./liveMerge";
import { db } from "./firebase";
import AsyncStorage from "@react-native-async-storage/async-storage";

// In development the sample budget can stand in for the real one (see
// src/dev/sampleBudget.ts). These are the plain Firebase functions in every
// other case.
const set = guardedWrite("set", sendSet);
const push = guardedWrite("push", sendPush);
const update = guardedWrite("update", sendUpdate);
const remove = guardedWrite("remove", sendRemove);

export interface UserProfile {
  uid: string;
  email: string | null;
  displayName: string;
  createdAt: number;
  updatedAt: number;
}

// Save user profile to database (create or update)
export const saveUserProfile = async (profile: UserProfile): Promise<void> => {
  try {
    const userRef = ref(db, `users/${profile.uid}/profile`);

    // Check if user already exists
    const snapshot = await get(userRef);

    if (snapshot.exists()) {
      // User exists, update the profile with new data but preserve original createdAt
      const existingData = snapshot.val();
      await set(userRef, {
        ...profile,
        createdAt: existingData.createdAt || profile.createdAt, // Preserve original creation time
        updatedAt: Date.now(),
      });
    } else {
      // User doesn't exist, create new profile
      await set(userRef, {
        ...profile,
        updatedAt: Date.now(),
      });
    }
  } catch (error) {
    console.error("Error saving user profile:", error);
    throw error;
  }
};

export interface Transaction {
  id?: string;
  amount: number;
  /** "card": a payment to a credit card, or what is owed set from the
   * card's app. Never income or spending (see services/creditCard). */
  type: "income" | "expense" | "card";
  cardAction?: "paid" | "set";
  category: string;
  description: string;
  date: number;
  /** The local calendar day it was made for, "YYYY-MM-DD" (README §2.2,
   * MR-59). Missing on entries saved before it was stored: their day is
   * the moment read on the phone (utils/dateUtils, dayOfEntry). */
  localDate?: string;
  userId: string;
  recurringTransactionId?: string; // Reference to the recurring transaction that created this
  isRecurring?: boolean; // Flag to indicate if this is a recurring transaction
  endDate?: number; // End date for recurring transactions
  createdAt?: number;
  updatedAt?: number;
  // Flag to distinguish actual vs projected transactions
  isProjected?: boolean;
  // Transaction matching properties
  isManual?: boolean; // Whether this transaction was manually entered
  paidByCheck?: boolean; // Created by ticking a bill as paid
  paymentType?: "debit" | "credit"; // How an expense was paid (a label only)
  note?: string | null; // Free text the person added to this entry
  occurrenceKey?: string; // The day ("YYYY-MM-DD") it settles, for items every week or two
  isAdjustment?: boolean; // One-off correction made when catching up
  status?: "paid"; // Status for manual transactions (only "paid" when matched with bank transaction)
  matchedAt?: number; // When this transaction was matched
}

export interface RecurringTransaction {
  id?: string;
  name: string;
  amount: number;
  type: "income" | "expense";
  category: string;
  frequency: "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly";
  originalFrequency?:
    | "weekly"
    | "biweekly"
    | "monthly"
    | "quarterly"
    | "yearly"; // Store original frequency for display
  startDate: number;
  endDate?: number; // Optional end date
  isActive: boolean;
  skippedMonths?: string[]; // Array of "YYYY-MM" strings for skipped months
  monthOverrides?: {
    [monthKey: string]: { amount: number; category?: string; name?: string };
  }; // Month-specific overrides
  userId: string;
  createdAt: number;
  updatedAt: number;
  // New fields for smart recurring system
  lastGeneratedDate?: number; // Last time a transaction was generated
  nextDueDate?: number; // Next expected occurrence
  totalOccurrences?: number; // Count of times generated
}

// Save transaction (new date-based structure)
export const saveTransaction = async (
  entry: Transaction
): Promise<string> => {
  // Saved with the day it was made for, so it stays on it in any time zone;
  // stamped with the rules version of this app (README §8.5 round 3, P-8).
  const transaction = stampLocalDate({ ...entry, rv: ENTRY_RULES_VERSION });
  if (SAMPLE_BUDGET) return sample.saveTransaction(transaction);
  try {
    const { encryptTransaction } = await import("./encryption");
    const encryptedTransaction = await encryptTransaction(transaction);

    // Filed under the local month of its day, the month the partner's live
    // watcher reads (MR-52), not the UTC month.
    const month = filedMonthOf(Number(transaction.date));

    const transactionsRef = ref(
      db,
      `users/${budgetUid(transaction.userId)}/transactions/${month}`
    );
    // An entry that already has its key (queued in the outbox, MR-49; a tick
    // of one occurrence, so two phones write one record, D11) is written
    // there, so sending it again never makes a second copy.
    const ownKey =
      typeof (transaction as any).key === "string" && /^[A-Za-z0-9_-]{1,64}$/.test((transaction as any).key)
        ? ((transaction as any).key as string)
        : null;
    const newTransactionRef = ownKey ? ref(db, `users/${budgetUid(transaction.userId)}/transactions/${month}/${ownKey}`) : push(transactionsRef);
    const transactionId = newTransactionRef.key;

    if (!transactionId) {
      throw new Error("Failed to generate transaction ID");
    }

    const { key: _key, ...fields } = encryptedTransaction as any;
    await set(newTransactionRef, {
      ...fields,
      id: transactionId,
      // When it reached the budget, by the server's clock: an entry made
      // on another phone (a partner's, or one sent from the outbox later)
      // can arrive after a balance was given, though made before it. D7
      // asks about those (README §8 D7; balanceMoment.isAfterBalance).
      savedAt: serverTimestamp(),
      // Manually entered transactions are recorded as already paid
      ...(transaction.isManual && { status: "paid", matchedAt: Date.now() }),
    });


    // Schedule bill reminders for the new transaction (only if enabled)
    try {
      const billRemindersEnabled = await AsyncStorage.getItem(
        `notification_bill-reminders`
      );
      const isBillRemindersEnabled = billRemindersEnabled === "true";

      if (isBillRemindersEnabled) {
        const { billReminderService } = await import("./billReminders");
        await billReminderService.scheduleAllBillReminders(transaction.userId);
      }
    } catch (error) {
      console.error("Error updating bill reminders:", error);
    }

    // Update budget reminders when new transactions are added (only if enabled)
    try {
      const budgetRemindersEnabled = await AsyncStorage.getItem(
        `notification_budget-reminders`
      );
      const isBudgetRemindersEnabled = budgetRemindersEnabled === "true";

      if (isBudgetRemindersEnabled) {
        const { budgetReminderService } = await import("./budgetReminders");
        await budgetReminderService.updateBudgetRemindersOnTransactionChange(
          transaction.userId
        );
      }
    } catch (error) {
      console.error("Error updating budget reminders:", error);
    }

    return transactionId;
  } catch (error) {
    console.error("Error saving transaction:", error);
    throw error;
  }
};

// Get user transactions (new date-based structure)
export const getUserTransactions = async (
  userId: string,
  month?: string // Optional month filter (YYYY-MM format)
): Promise<Transaction[]> => {
  if (SAMPLE_BUDGET) return sample.transactions(userId, month);
  try {
    const { decryptTransactions } = await import("./encryption");

    if (month) {
      // Get transactions for specific month
      const transactionsRef = ref(db, `users/${budgetUid(userId)}/transactions/${month}`);
      const snapshot = await get(transactionsRef);

      if (snapshot.exists()) {
        const transactions: Transaction[] = [];
        snapshot.forEach((childSnapshot) => {
          transactions.push(childSnapshot.val());
        });

        // Decrypt all transactions, each on the day it belongs to
        const decryptedTransactions = onTheirDays(await decryptTransactions(transactions));
        return decryptedTransactions.sort((a, b) => b.date - a.date);
      }
      return [];
    } else {
      // Get all transactions from all months
      const transactionsRef = ref(db, `users/${budgetUid(userId)}/transactions`);
      const snapshot = await get(transactionsRef);

      if (snapshot.exists()) {
        const allTransactions: Transaction[] = [];

        // Iterate through each month
        snapshot.forEach((monthSnapshot) => {
          monthSnapshot.forEach((transactionSnapshot) => {
            allTransactions.push(transactionSnapshot.val());
          });
        });

        // Decrypt all transactions
        const decryptedTransactions = onTheirDays(
          await decryptTransactions(allTransactions)
        );
        return decryptedTransactions.sort((a, b) => b.date - a.date);
      }
      return [];
    }
  } catch (error) {
    console.error("Error getting user transactions:", error);
    throw error;
  }
};

// Remove transaction
export const removeTransaction = async (
  userId: string,
  transactionId: string
): Promise<void> => {
  if (SAMPLE_BUDGET) return sample.removeTransaction(userId, transactionId);
  // Still waiting to be sent: dropping it from the outbox is the delete.
  // Already sent from here (the screen still had the waiting id): delete
  // the saved one. Being sent right now: the send removes it when done.
  if (isPendingId(transactionId)) {
    const outboxId = outboxIdOf(transactionId);
    const dropped = await removePending(userId, outboxId);
    const savedAs = sentIdOf(outboxId);
    if (!dropped && savedAs) return removeTransaction(userId, savedAs);
    return;
  }
  try {
    // First, find which month the transaction is in
    const transactionsRef = ref(db, `users/${budgetUid(userId)}/transactions`);
    const snapshot = await get(transactionsRef);

    if (!snapshot.exists()) {
      throw new Error("No transactions found");
    }

    let transactionFound = false;
    let monthPath = "";

    // Search through all months to find the transaction
    snapshot.forEach((monthSnapshot) => {
      if (monthSnapshot.key && monthSnapshot.hasChild(transactionId)) {
        monthPath = `users/${budgetUid(userId)}/transactions/${monthSnapshot.key}/${transactionId}`;
        transactionFound = true;
      }
    });

    if (!transactionFound) {
      throw new Error(`Transaction ${transactionId} not found`);
    }

    const transactionRef = ref(db, monthPath);
    await remove(transactionRef);


    // Schedule bill reminders after removing transaction (only if enabled)
    try {
      const billRemindersEnabled = await AsyncStorage.getItem(
        `notification_bill-reminders`
      );
      const isBillRemindersEnabled = billRemindersEnabled === "true";

      if (isBillRemindersEnabled) {
        const { billReminderService } = await import("./billReminders");
        await billReminderService.scheduleAllBillReminders(userId);
      }
    } catch (error) {
      console.error("Error updating bill reminders:", error);
    }
  } catch (error) {
    console.error("Error removing transaction:", error);
    throw error;
  }
};

// Update transaction
export const updateTransaction = async (
  entry: Transaction
): Promise<void> => {
  // Keeps the day it was made for (an edit that moves it says its new
  // day); one saved before days were stored gets the day it shows here.
  // Stamped with the rules version of this app (README §8.5 round 3, P-8).
  const transaction = stampLocalDate({ ...entry, rv: ENTRY_RULES_VERSION });
  if (SAMPLE_BUDGET) return sample.updateTransaction(transaction);
  // Still waiting to be sent: the waiting copy is changed, and is sent so.
  // If the send had already started with the old copy, or had finished,
  // the saved entry is changed once its id is known.
  if (isPendingId(transaction.id)) {
    const { id, ...fields } = transaction;
    const outboxId = outboxIdOf(String(id));
    const running = sendingOf(outboxId);
    const replaced = await replacePending(transaction.userId, outboxId, fields);
    if (replaced && !running) return;
    const savedAs = running ? await running.catch(() => null) : sentIdOf(outboxId);
    if (savedAs) return updateTransaction({ ...transaction, id: savedAs });
    return;
  }
  try {
    const { encryptTransaction } = await import("./encryption");
    const encryptedTransaction = await encryptTransaction(transaction);

    // First, find which month the transaction is in
    const transactionsRef = ref(db, `users/${budgetUid(transaction.userId)}/transactions`);
    const snapshot = await get(transactionsRef);

    if (!snapshot.exists()) {
      throw new Error("No transactions found");
    }

    let transactionFound = false;
    let monthPath = "";
    // When it first reached the budget (server time): kept on every edit.
    let savedAt: unknown = undefined;

    // Search through all months to find the transaction
    snapshot.forEach((monthSnapshot) => {
      if (
        monthSnapshot.key &&
        transaction.id &&
        monthSnapshot.hasChild(transaction.id)
      ) {
        monthPath = `users/${budgetUid(transaction.userId)}/transactions/${monthSnapshot.key}/${transaction.id}`;
        transactionFound = true;
        savedAt = monthSnapshot.child(transaction.id).child("savedAt").val();
      }
    });

    if (!transactionFound) {
      throw new Error(`Transaction ${transaction.id} not found`);
    }

    const transactionRef = ref(db, monthPath);
    await set(transactionRef, {
      ...encryptedTransaction,
      ...(typeof savedAt === "number" ? { savedAt } : {}),
      updatedAt: Date.now(),
    });


    // Schedule bill reminders for the updated transaction (only if enabled)
    try {
      const billRemindersEnabled = await AsyncStorage.getItem(
        `notification_bill-reminders`
      );
      const isBillRemindersEnabled = billRemindersEnabled === "true";

      if (isBillRemindersEnabled) {
        const { billReminderService } = await import("./billReminders");
        await billReminderService.scheduleAllBillReminders(transaction.userId);
      }
    } catch (error) {
      console.error("Error updating bill reminders:", error);
    }

    // Update budget reminders when transactions are updated (only if enabled)
    try {
      const budgetRemindersEnabled = await AsyncStorage.getItem(
        `notification_budget-reminders`
      );
      const isBudgetRemindersEnabled = budgetRemindersEnabled === "true";

      if (isBudgetRemindersEnabled) {
        const { budgetReminderService } = await import("./budgetReminders");
        await budgetReminderService.updateBudgetRemindersOnTransactionChange(
          transaction.userId
        );
      }
    } catch (error) {
      console.error("Error updating budget reminders:", error);
    }
  } catch (error) {
    console.error("Error updating transaction:", error);
    throw error;
  }
};

// ===== ACCOUNT MANAGEMENT =====

/**
 * Erases everything the user has entered: every income, expense and bill
 * payment, and every repeating item. The account, profile and categories
 * are kept. There is no way back from this.
 */
export const resetUserData = async (userId: string): Promise<void> => {
  if (SAMPLE_BUDGET) return sample.reset();
  await Promise.all([
    remove(ref(db, `users/${userId}/transactions`)),
    remove(ref(db, `users/${userId}/recurringTransactions`)),
  ]);
};

export const deleteUserAccount = async (userId: string): Promise<void> => {
  if (SAMPLE_BUDGET) {
    throw new Error("Sample budget is on: the real account is not deleted");
  }
  try {
    // Step off a partner's shared budget first; theirs is left as it is.
    const { joinedBudget, leaveBudget } = await import("./sharedBudget");
    const sharedOwner = joinedBudget()?.owner ?? null;
    await leaveBudget().catch(() => {});
    // The Apple Pay shortcut's key stops working (the server also refuses
    // any key whose account is gone; this is the first line).
    const { revokeApplePayKey } = await import("./applePay");
    await revokeApplePayKey().catch(() => {});

    // 1. Delete user's transactions
    const transactionsRef = ref(db, `users/${userId}/transactions`);
    await remove(transactionsRef);

    // 7. Delete user's profile
    const profileRef = ref(db, `users/${userId}/profile`);
    await remove(profileRef);

    // 10. Delete the entire user node (the monthly saving included)
    const userRef = ref(db, `users/${userId}`);
    await remove(userRef);
    // And everything of this person's on the phone (other accounts used
    // on it are left alone), with the reminders written from it.
    const { forgetBudgetPlan } = await import("./savingsPlanSync");
    await forgetBudgetPlan(userId);
    const { clearAfterDeletion } = await import("./localData");
    await clearAfterDeletion(userId, sharedOwner);
  } catch (error) {
    console.error("Error deleting user account:", error);
    throw new Error("Failed to delete user account and associated data");
  }
};

// ===== RECURRING TRANSACTIONS =====

export const saveRecurringTransaction = async (
  recurringTransaction: RecurringTransaction
): Promise<string> => {
  if (SAMPLE_BUDGET) return sample.saveRecurring(recurringTransaction);
  try {
    const { encryptRecurringTransaction } = await import("./encryption");
    const encryptedTransaction = await encryptRecurringTransaction(
      recurringTransaction
    );

    // Save under the user's collection for proper data isolation
    const recurringTransactionRef = ref(
      db,
      `users/${budgetUid(recurringTransaction.userId)}/recurringTransactions`
    );
    const newRecurringTransactionRef = push(recurringTransactionRef);
    const transactionId = newRecurringTransactionRef.key;

    if (!transactionId) {
      throw new Error("Failed to generate recurring transaction ID");
    }

    // Remove undefined values before saving to Firebase
    const transactionToSave = { ...encryptedTransaction };
    if (transactionToSave.endDate === undefined) {
      delete transactionToSave.endDate;
    }

    await set(newRecurringTransactionRef, {
      ...transactionToSave,
      id: transactionId,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    return transactionId;
  } catch (error) {
    console.error("Error saving recurring transaction:", error);
    throw new Error("Failed to save recurring transaction");
  }
};

export const getUserRecurringTransactions = async (
  userId: string
): Promise<RecurringTransaction[]> => {
  if (SAMPLE_BUDGET) return sample.recurring(userId);
  try {
    const { decryptRecurringTransactions } = await import("./encryption");
    // Get from user's collection for proper data isolation
    const recurringTransactionsRef = ref(
      db,
      `users/${budgetUid(userId)}/recurringTransactions`
    );
    const snapshot = await get(recurringTransactionsRef);

    if (snapshot.exists()) {
      const recurringTransactions = snapshot.val();
      const userTransactions = Object.values(
        recurringTransactions
      ) as RecurringTransaction[];

      // Decrypt all recurring transactions
      const decryptedTransactions = await decryptRecurringTransactions(
        userTransactions
      );
      return decryptedTransactions;
    }

    return [];
  } catch (error) {
    console.error("Error getting recurring transactions:", error);
    throw new Error("Failed to get recurring transactions");
  }
};

export const updateRecurringTransaction = async (
  recurringTransaction: RecurringTransaction
): Promise<void> => {
  if (SAMPLE_BUDGET) return sample.updateRecurring(recurringTransaction);
  try {
    const { encryptRecurringTransaction } = await import("./encryption");
    const encryptedTransaction = await encryptRecurringTransaction(
      recurringTransaction
    );

    if (!recurringTransaction.id) {
      throw new Error("Recurring transaction ID is required for update");
    }

    // Update under the user's collection for proper data isolation
    const recurringTransactionRef = ref(
      db,
      `users/${budgetUid(recurringTransaction.userId)}/recurringTransactions/${recurringTransaction.id}`
    );

    // Remove undefined values before updating Firebase
    const transactionToUpdate = { ...encryptedTransaction };
    if (transactionToUpdate.endDate === undefined) {
      delete transactionToUpdate.endDate;
    }

    await update(recurringTransactionRef, {
      ...transactionToUpdate,
      updatedAt: Date.now(),
    });
  } catch (error) {
    console.error("Error updating recurring transaction:", error);
    throw new Error("Failed to update recurring transaction");
  }
};

// ===== BUDGET CATEGORIES FUNCTIONS =====

export interface BudgetCategory {
  id: string;
  name: string;
  monthlyLimit: number;
  color: string;
}

// Categories belong to the budget: kept in the database (the list
// encrypted with the budget's keys), so a new phone and a partner on a
// shared budget see the same ones, and on this phone as well, for when the
// database cannot be reached. A phone that kept them only on itself (older
// versions) puts its list in the budget the first time it finds none there.
const categoriesKeyOf = (owner: string) => `budgetCategories_${owner}`;
const within = <T,>(promise: Promise<T>, ms: number) =>
  Promise.race([promise, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);

const sendCategories = async (owner: string, categories: BudgetCategory[]) => {
  const { encryptValue } = await import("./encryption");
  await sendSet(ref(db, `users/${owner}/categories`), {
    list: await encryptValue(categories),
    updatedAt: Date.now(),
  });
};

// Save budget categories (the budget's copy, and this phone's)
export const saveBudgetCategories = async (
  categories: BudgetCategory[],
  userId: string
): Promise<void> => {
  try {
    const owner = budgetUid(userId);
    await AsyncStorage.setItem(categoriesKeyOf(owner), JSON.stringify(categories));
    if (SAMPLE_BUDGET) return;
    // Not reachable now: this phone's copy stands, and goes up next time.
    await sendCategories(owner, categories).catch((error) =>
      console.warn("Categories kept on this phone for now:", error?.message)
    );
  } catch (error) {
    console.error("Error saving budget categories:", error);
    throw error;
  }
};

// Get the budget's categories: the database's copy, else this phone's
export const getUserBudgetCategories = async (
  userId: string
): Promise<BudgetCategory[]> => {
  try {
    const owner = budgetUid(userId);
    let budgetHasNone = false;
    if (!SAMPLE_BUDGET) {
      try {
        const snapshot = await within(get(ref(db, `users/${owner}/categories`)), 4000);
        const sealed = snapshot.val()?.list;
        if (typeof sealed === "string") {
          const { decryptValue } = await import("./encryption");
          const list = await decryptValue(sealed);
          if (Array.isArray(list) && list.length > 0) {
            AsyncStorage.setItem(categoriesKeyOf(owner), JSON.stringify(list)).catch(() => {});
            return list;
          }
        }
        budgetHasNone = !snapshot.exists();
      } catch {
        // Offline or slow: this phone's copy below.
      }
    }

    // This phone's copy: the budget's, or the person's own from before
    // categories were kept with the budget.
    const stored =
      (await AsyncStorage.getItem(categoriesKeyOf(owner))) ??
      (await AsyncStorage.getItem(categoriesKeyOf(userId)));
    if (stored) {
      const list = JSON.parse(stored);
      if (budgetHasNone && Array.isArray(list) && list.length > 0) {
        sendCategories(owner, list).catch(() => {});
      }
      return list;
    }

    // Return default categories if none exist
    return [
      { id: "1", name: "Rent", monthlyLimit: 0, color: "#FF6B6B" },
      { id: "2", name: "Car Payment", monthlyLimit: 0, color: "#4ECDC4" },
      { id: "3", name: "Insurance", monthlyLimit: 0, color: "#45B7D1" },
      { id: "4", name: "Utilities", monthlyLimit: 0, color: "#96CEB4" },
      { id: "5", name: "Internet", monthlyLimit: 0, color: "#FFEAA7" },
      { id: "6", name: "Phone", monthlyLimit: 0, color: "#DDA0DD" },
      { id: "7", name: "Subscriptions", monthlyLimit: 0, color: "#FFB6C1" },
      { id: "8", name: "Credit Card", monthlyLimit: 0, color: "#98FB98" },
      { id: "9", name: "Loan Payment", monthlyLimit: 0, color: "#F0E68C" },
      { id: "10", name: "Food", monthlyLimit: 0, color: "#FFA07A" },
      { id: "11", name: "Transportation", monthlyLimit: 0, color: "#87CEEB" },
      { id: "12", name: "Health", monthlyLimit: 0, color: "#D8BFD8" },
      { id: "13", name: "Entertainment", monthlyLimit: 0, color: "#FFD700" },
      { id: "14", name: "Shopping", monthlyLimit: 0, color: "#FF69B4" },
      { id: "15", name: "Business", monthlyLimit: 0, color: "#20B2AA" },
      { id: "16", name: "Other Expenses", monthlyLimit: 0, color: "#C0C0C0" },
    ];
  } catch (error) {
    console.error("Error getting budget categories:", error);
    // Return default categories on error
    return [
      { id: "1", name: "Rent", monthlyLimit: 0, color: "#FF6B6B" },
      { id: "2", name: "Car Payment", monthlyLimit: 0, color: "#4ECDC4" },
      { id: "3", name: "Insurance", monthlyLimit: 0, color: "#45B7D1" },
      { id: "4", name: "Utilities", monthlyLimit: 0, color: "#96CEB4" },
      { id: "5", name: "Internet", monthlyLimit: 0, color: "#FFEAA7" },
      { id: "6", name: "Phone", monthlyLimit: 0, color: "#DDA0DD" },
      { id: "7", name: "Subscriptions", monthlyLimit: 0, color: "#FFB6C1" },
      { id: "8", name: "Credit Card", monthlyLimit: 0, color: "#98FB98" },
      { id: "9", name: "Loan Payment", monthlyLimit: 0, color: "#F0E68C" },
      { id: "10", name: "Food", monthlyLimit: 0, color: "#FFA07A" },
      { id: "11", name: "Transportation", monthlyLimit: 0, color: "#87CEEB" },
      { id: "12", name: "Health", monthlyLimit: 0, color: "#D8BFD8" },
      { id: "13", name: "Entertainment", monthlyLimit: 0, color: "#FFD700" },
      { id: "14", name: "Shopping", monthlyLimit: 0, color: "#FF69B4" },
      { id: "15", name: "Business", monthlyLimit: 0, color: "#20B2AA" },
      { id: "16", name: "Other Expenses", monthlyLimit: 0, color: "#C0C0C0" },
    ];
  }
};
