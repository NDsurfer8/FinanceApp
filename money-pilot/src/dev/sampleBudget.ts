// Development only: a made-up budget in place of the signed-in account's.
//
// Start the app with  EXPO_PUBLIC_SAMPLE_BUDGET=1 npx expo start  (or
// `npm run start:sample`). While it is on, the budget is read from memory
// and every change (adding, ticking, correcting, deleting) is made in
// memory too: nothing is read from or written to the real account, and
// restarting the app starts the sample afresh. It cannot be on in a
// release build.
import { buildSampleBudget, SAMPLE_GOAL } from "./sampleData";

// Set to true for a moment to switch it on without restarting the bundler.
const FORCE = false;

export const SAMPLE_BUDGET: boolean =
  typeof __DEV__ !== "undefined" &&
  __DEV__ &&
  (FORCE || process.env.EXPO_PUBLIC_SAMPLE_BUDGET === "1");

export { SAMPLE_GOAL };

let store: { transactions: any[]; recurringTransactions: any[] } | null = null;
let nextId = 1;
const open = (uid: string) =>
  (store ??= buildSampleBudget(new Date(), uid || "sample"));
const monthOf = (tx: any) => new Date(tx.date).toISOString().slice(0, 7);

/** The same operations as the real data service, on the sample in memory. */
export const sample = {
  transactions: (uid: string, month?: string) =>
    open(uid)
      .transactions.filter((tx) => !month || monthOf(tx) === month)
      .map((tx) => ({ ...tx }))
      .sort((a, b) => b.date - a.date),
  saveTransaction: (transaction: any) => {
    const id = `sample-new-${nextId++}`;
    open(transaction.userId).transactions.push({ ...transaction, id });
    return id;
  },
  updateTransaction: (transaction: any) => {
    const data = open(transaction.userId);
    // Replaced whole, as the real service does: a field left out is gone.
    data.transactions = data.transactions.map((tx) =>
      tx.id === transaction.id ? { ...transaction } : tx
    );
  },
  removeTransaction: (uid: string, id: string) => {
    const data = open(uid);
    data.transactions = data.transactions.filter((tx) => tx.id !== id);
  },
  recurring: (uid: string) =>
    open(uid).recurringTransactions.map((item) => ({ ...item })),
  saveRecurring: (item: any) => {
    const id = `sample-new-${nextId++}`;
    open(item.userId).recurringTransactions.push({
      ...item,
      id,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    return id;
  },
  updateRecurring: (item: any) => {
    const data = open(item.userId);
    data.recurringTransactions = data.recurringTransactions.map((old) =>
      old.id === item.id ? { ...old, ...item, updatedAt: Date.now() } : old
    );
  },
  deleteRecurring: (uid: string, id: string) => {
    const data = open(uid);
    data.recurringTransactions = data.recurringTransactions.filter(
      (item) => item.id !== id
    );
    // Entries made from it are kept, as in the real service.
    data.transactions = data.transactions.map((tx) =>
      tx.recurringTransactionId === id
        ? { ...tx, recurringTransactionId: null }
        : tx
    );
  },
  skipMonth: (uid: string, id: string, monthKey: string) => {
    const data = open(uid);
    data.recurringTransactions = data.recurringTransactions.map((item) =>
      item.id === id
        ? {
            ...item,
            skippedMonths: [
              ...new Set([...(item.skippedMonths || []), monthKey]),
            ],
          }
        : item
    );
  },
  reset: () => {
    store = { transactions: [], recurringTransactions: [] };
  },
};

/**
 * A safety net under the above: while the sample is on, any write to the
 * real budget that was not redirected is refused instead of being sent.
 * Outside the sample (and in every release build) the function is returned
 * untouched.
 */
export const guardedWrite = <T extends (...args: any[]) => any>(
  name: string,
  write: T
): T => {
  if (!SAMPLE_BUDGET) return write;
  return ((...args: any[]) => {
    const path = String(args[0]?.toString?.() ?? "");
    const writes = name !== "push" || args.length > 1;
    // The budget itself, anything above it (a whole user, the root), or a
    // write from above that names it in its keys.
    const budget = /(^|\/)(transactions|recurringTransactions)(\/|$)/;
    const above = /^[a-z]+:\/\/[^/]+\/?(users(\/[^/]+)?\/?)?$/.test(path);
    const named =
      args[1] && typeof args[1] === "object"
        ? Object.keys(args[1]).some((key) => budget.test(key))
        : false;
    if (writes && (budget.test(path) || above || named)) {
      throw new Error(`Sample budget is on: ${name} to the real budget refused`);
    }
    return write(...args);
  }) as T;
};
