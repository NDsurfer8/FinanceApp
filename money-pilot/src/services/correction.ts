// Corrections: "this is my balance right now". There is no bank connection,
// so this is how a budget is put right without entering every small thing.
// No React here, so the sums can be tested on their own.
//
// The person is asked one thing they can read off their bank app: their
// balance. The app does the rest: it takes off the bills that still have to
// come out, and shows what that leaves to spend, either until the next
// payday (while more pay is still to come; pay that has not arrived is
// never counted as money in hand) or for the month.
//
// A correction is one entry for the difference between that balance and
// what the month's entries add up to. It is a real difference in money, so
// the same entry puts right both "until payday" and "this month". There is
// one per month; a new one replaces the last and is measured from the
// entries alone, never on top of the old one.
import {
  balanceByEntries,
  billsStillDue,
  cashInHand,
  isCorrection,
  shortfallOf,
  summarizeMonth,
  toCents,
} from "./monthSummary";
import { isOccurrence } from "./recurring";
import { goalIn } from "./savingsPlan";
import type { GoalSource } from "./savingsPlan";

const inMonthOf = (now: Date) => (tx: any) => {
  const date = new Date(tx.date);
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth()
  );
};

/** This month's corrections: the ones a new correction replaces. */
export const correctionsThisMonth = (transactions: any[], now: Date) => {
  const thisMonth = inMonthOf(now);
  return transactions.filter((tx: any) => isCorrection(tx) && thisMonth(tx));
};

/** What the Budget card shows for a set of entries. */
const figures = (
  transactions: any[],
  recurringTransactions: any[],
  goal: GoalSource,
  now: Date
) => {
  const month = summarizeMonth(
    transactions,
    recurringTransactions,
    now.getFullYear(),
    now.getMonth()
  );
  // The monthly saving is not spending money, as on the Budget screen.
  const amount = goalIn(goal, now);
  const saving = amount > 0 && month.totalIncome > 0 ? amount : 0;
  const cash = cashInHand(month.income, month.expenses, now);
  const tomorrow = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1
  ).getTime();
  const toCome = toCents(
    month.income
      .filter((tx) => isOccurrence(tx) && tx.date >= tomorrow)
      .reduce((total, tx) => total + (Number(tx.amount) || 0), 0)
  );
  return {
    month,
    saving,
    cash,
    toCome,
    left: toCents(month.totalIncome - month.totalExpenses - saving),
    balance: balanceByEntries(month.income, month.expenses, now),
  };
};

/**
 * What saving a correction to `balance` would do: the entry (null when the
 * entries already add up to it), and what it leaves to spend, with the
 * lines that lead there. `balance` may be left out to see where things
 * stand without any correction.
 */
export const planCorrection = (options: {
  transactions: any[];
  recurringTransactions: any[];
  goal: GoalSource;
  now: Date;
  balance?: number;
  /**
   * What earlier months left over (savings; negative when they overspent).
   * That money is in the bank balance too, so it is taken off before the
   * balance is compared with this month's entries. Without this, savings
   * would be counted twice: once as savings, once as this month's money.
   */
  carried?: number;
  uid?: string;
  date?: number;
  labels?: { less: string; more: string };
}) => {
  const { transactions, recurringTransactions, goal, now } = options;
  const replaced = correctionsThisMonth(transactions, now);
  const rest = transactions.filter((tx: any) => !replaced.includes(tx));
  const clean = figures(rest, recurringTransactions, goal, now);
  const carried = toCents(options.carried ?? 0);

  let entry: any = null;
  if (options.balance !== undefined) {
    const difference = toCents(clean.balance + carried - options.balance);
    if (difference !== 0) {
      const at = now.getTime();
      entry = {
        description:
          difference > 0
            ? options.labels?.less ?? "Spending not tracked"
            : options.labels?.more ?? "Balance adjustment",
        amount: Math.abs(difference),
        category: difference > 0 ? "Other Expenses" : "Other Income",
        type: (difference > 0 ? "expense" : "income") as "income" | "expense",
        date: options.date ?? at,
        userId: options.uid ?? "",
        isManual: true,
        isAdjustment: true,
        // What was answered, so the entry can explain itself later.
        adjustmentBasis: "balance" as const,
        adjustmentTo: toCents(options.balance),
        adjustmentFrom: toCents(clean.balance + carried),
        createdAt: at,
        updatedAt: at,
      };
    }
  }

  // The outcome is read off the same functions the Budget card uses, with
  // the correction in place, so the preview cannot disagree with the card.
  const after =
    options.balance === undefined
      ? clean
      : figures(
          entry ? [...rest, { ...entry, id: "preview" }] : rest,
          recurringTransactions,
          goal,
          now
        );
  // A month with nothing left is shown as that on the card, whatever is
  // in hand until payday, and in the card's words: into the saving, or
  // over by the overspend alone (the saving is then left out of the sum).
  const shortfall = shortfallOf(after.left, after.saving);
  const cash = shortfall ? null : after.cash;
  const until = cash ? (cash.next.date as number) : null;
  const bills = billsStillDue(
    after.month.expenses,
    now,
    cash ? cash.payday : Infinity
  );
  const cleanShort = shortfallOf(clean.left, clean.saving);
  return {
    replaced,
    entry,
    /** Earlier months' leftover taken off the balance (see `carried`). */
    carried,
    /** The payday the figure runs to, or null when it is for the month. */
    until,
    /** Bills still to come out: before that payday, or in the month. */
    bills,
    /** Pay still to come, counted only in the month's figure. */
    toCome: until ? 0 : after.toCome,
    /** The monthly saving kept back, only in the month's figure. */
    saving: until || (shortfall && !shortfall.intoSavings) ? 0 : after.saving,
    /** True when the month is short only by part of the monthly saving. */
    intoSavings: !!shortfall?.intoSavings,
    /** What is left to spend: until payday (may be below zero), or the
     * month (below zero when it is over or into the saving). */
    result: shortfall
      ? -shortfall.amount
      : cash
      ? cash.untilPayday
      : after.left,
    /** The same figure with no correction at all. */
    calculated: cleanShort
      ? -cleanShort.amount
      : clean.cash
      ? clean.cash.untilPayday
      : clean.left,
  };
};

/** A correction's effect on what is left: more (+) or less (−). */
export const correctionAmount = (tx: any) =>
  (tx.type === "income" ? 1 : -1) * (Number(tx.amount) || 0);
