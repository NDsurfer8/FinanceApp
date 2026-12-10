// Corrections: "this is what I really have". There is no bank connection,
// so this is how a budget is put right without entering every small thing.
// No React here, so the sums can be tested on their own.
//
// A correction is one entry for the difference between what the entries add
// up to and what the person says they have. It is always a real difference
// in money, whichever question was asked, so there is one kind of entry.
// What differs is the question:
//
//   "month": what is left to spend this month (the plan, which may include
//            pay that has not arrived yet)
//   "hand":  what is in hand until the next payday (never includes pay that
//            has not arrived)
//
// The question follows what the Budget card is showing, so the number typed
// is the number that was on screen.
import {
  cashInHand,
  isCorrection,
  summarizeMonth,
  toCents,
} from "./monthSummary";

export type CorrectionBasis = "month" | "hand";

const inMonthOf = (now: Date) => (tx: any) => {
  const date = new Date(tx.date);
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth()
  );
};

/**
 * Where a new correction starts from. This month's existing corrections are
 * left out of `base` (a new one replaces them, it is not added on top), and
 * are listed in `replaced`.
 */
export const correctionBase = (
  transactions: any[],
  recurringTransactions: any[],
  goal: number,
  now: Date
) => {
  const thisMonth = inMonthOf(now);
  const replaced = transactions.filter(
    (tx: any) => isCorrection(tx) && thisMonth(tx)
  );
  const rest = transactions.filter((tx: any) => !replaced.includes(tx));
  const year = now.getFullYear();
  const monthIndex = now.getMonth();
  const clean = summarizeMonth(rest, recurringTransactions, year, monthIndex);
  const all = summarizeMonth(
    transactions,
    recurringTransactions,
    year,
    monthIndex
  );
  // The monthly saving is not spending money, as on the Budget screen.
  const leftOf = (month: { totalIncome: number; totalExpenses: number }) =>
    toCents(
      month.totalIncome - month.totalExpenses - (month.totalIncome > 0 ? goal : 0)
    );

  const cleanCash = cashInHand(clean.income, clean.expenses, now);
  const allCash = cashInHand(all.income, all.expenses, now);
  return {
    replaced,
    /** Income entered for the month, corrections aside. */
    earned: clean.totalIncome,
    month: { base: leftOf(clean), shown: leftOf(all) },
    /** Null unless more pay is still to come this month. */
    hand:
      cleanCash && allCash
        ? {
            base: cleanCash.untilPayday,
            // The card never shows less than nothing in hand.
            shown: Math.max(allCash.untilPayday, 0),
            until: cleanCash.next.date as number,
          }
        : null,
  };
};

/**
 * The entry that makes the chosen figure equal `target`, or null when it
 * already does. `labels` are the names old versions of the app show.
 */
export const buildCorrection = (options: {
  basis: CorrectionBasis;
  base: ReturnType<typeof correctionBase>;
  target: number;
  goal: number;
  uid: string;
  at: number;
  date: number;
  labels: { less: string; more: string };
}) => {
  const { basis, base, target, goal, uid, at, date, labels } = options;
  const hand = basis === "hand" ? base.hand : null;
  let difference = toCents((hand ? hand.base : base.month.base) - target);
  // With no income entered, a correction upwards is what switches the
  // monthly saving on; allow for it so the month still lands on the amount
  // typed and the saving is taken off once, not twice.
  if (!hand && difference < 0 && base.earned <= 0 && goal > 0) {
    difference = toCents(difference - goal);
  }
  if (difference === 0) return null;
  return {
    description: difference > 0 ? labels.less : labels.more,
    amount: Math.abs(difference),
    category: difference > 0 ? "Other Expenses" : "Other Income",
    type: (difference > 0 ? "expense" : "income") as "income" | "expense",
    date,
    userId: uid,
    isManual: true,
    isAdjustment: true,
    // What was asked and answered, so the entry can explain itself later.
    adjustmentBasis: (hand ? "hand" : "month") as CorrectionBasis,
    adjustmentFrom: hand ? Math.max(hand.base, 0) : base.month.base,
    adjustmentTo: toCents(target),
    ...(hand ? { adjustmentUntil: hand.until } : {}),
    createdAt: at,
    updatedAt: at,
  };
};

/** A correction's effect on what is left: more (+) or less (−). */
export const correctionAmount = (tx: any) =>
  (tx.type === "income" ? 1 : -1) * (Number(tx.amount) || 0);
