// Which bills get a reminder: worked out here, with no device APIs, so it
// can be tested (billReminders.ts puts them on the phone).
//
//   - Spending entered for a later day (one-off bills).
//   - Repeating bills not paid yet (not ticked, not on autopay), this month
//     and next, as the Plan screen lists them.
//   - A bill already late (overdue, also one of an ended month still owed,
//     D8): one reminder. Later occurrences of the same bill wait until it
//     is paid, so a late bill is never said twice.
//   - The credit card: what is owed on it, on its due day (MR-71).
import { isSavingsMove, summarizeMonth } from "./monthSummary";
import { cardDueDate, cardDueDay, cardOwed } from "./creditCard";
import { isAutoPaid, isOccurrence } from "./recurring";
import { roundMoney } from "../utils/money";

export type BillToRemind = {
  name: string;
  /** When it is due (noon on its day). */
  due: number;
  amount: number;
  /** Already late: reminded once. */
  overdue?: boolean;
  /** A repeating bill, or the card. */
  repeating: boolean;
  /** Tells one bill's occurrence from another's (stable across runs). */
  key: string;
  card?: boolean;
};

const startOfDay = (time: number) => {
  const day = new Date(time);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
};

/** How far ahead reminders are written (see billReminders.ts). */
export const BILL_DAYS_AHEAD = 35;

export const billsToRemind = (
  transactions: any[],
  recurringTransactions: any[],
  now: Date,
  options: { cardName?: string; daysAhead?: number } = {}
): BillToRemind[] => {
  const today = startOfDay(now.getTime());
  const tomorrow = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime());
  const horizon = now.getTime() + (options.daysAhead ?? BILL_DAYS_AHEAD) * 86400000;
  const bills: BillToRemind[] = [];

  // One-off spending entered for a later day. Not a payment of a repeating
  // bill, a correction, a move into savings or a card purchase (the card
  // has its own reminder).
  for (const tx of transactions) {
    if (
      tx?.type !== "expense" ||
      !tx.date ||
      tx.recurringTransactionId ||
      tx.isAdjustment ||
      isSavingsMove(tx) ||
      tx.paymentType === "credit" ||
      Number(tx.date) < tomorrow
    ) {
      continue;
    }
    bills.push({
      name: String(tx.description || ""),
      due: Number(tx.date),
      amount: Number(tx.amount) || 0,
      repeating: false,
      key: `entry-${tx.id ?? tx.createdAt}`,
    });
  }

  // Repeating bills not paid by anyone yet, this month (with any of ended
  // months still owed) and next month.
  const lateTemplates = new Set<string>();
  for (const offset of [0, 1]) {
    const month = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const { expenses } = summarizeMonth(transactions, recurringTransactions, month.getFullYear(), month.getMonth(), {
      now,
      carriedDue: offset === 0,
    });
    const unpaid = expenses
      .filter((tx) => isOccurrence(tx) && !tx.autoPay && !isAutoPaid(tx, now.getTime()))
      .sort((a, b) => Number(a.date) - Number(b.date));
    for (const bill of unpaid) {
      const template = String(bill.recurringTransactionId ?? bill.id);
      const overdue = Number(bill.date) < today;
      // A late bill is said once; the next one of the same bill waits for it.
      if (lateTemplates.has(template)) continue;
      if (overdue) lateTemplates.add(template);
      bills.push({
        name: String(bill.description || ""),
        due: Number(bill.date),
        amount: Number(bill.amount) || 0,
        repeating: true,
        key: `bill-${template}-${new Date(Number(bill.date)).toDateString()}`,
        ...(overdue ? { overdue: true } : {}),
      });
    }
  }

  // The card: what is owed on it now, on its due day.
  const card = cardOwed(transactions, recurringTransactions, now);
  const owed = roundMoney(card.owed);
  if (card.inUse && owed > 0) {
    const due = cardDueDate(now, cardDueDay(transactions));
    bills.push({
      name: options.cardName ?? "Credit card",
      due,
      amount: owed,
      repeating: true,
      key: `card-${new Date(due).toDateString()}`,
      card: true,
    });
  }

  return bills
    .filter((bill) => bill.overdue || (bill.due >= today && bill.due <= horizon))
    .sort((a, b) => a.due - b.due);
};
