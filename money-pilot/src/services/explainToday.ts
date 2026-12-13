// "How is this worked out?": today's number, taken apart into a few lines
// that add up exactly, from the same figures the Today screen shows. No
// React here, so the sums can be tested on their own.
import { correctionOf, isCorrection, toCents } from "./monthSummary";
import { isOccurrence } from "./recurring";

/** One line of the breakdown: a label (an i18n key) and a signed amount. */
export type HowLine = { key: string; amount: number };

const sum = (items: any[]) => items.reduce((total, tx) => total + (Number(tx.amount) || 0), 0);

/**
 * What there is to spend, and how today's amount comes out of it.
 *
 * `have` is the money the day's amount is shared out of, as it stands now:
 * until payday when that is what holds today's amount (money in hand, after
 * the bills due before payday), or for the month otherwise. Its lines add up
 * to `have.total`. `today` is the day itself: its share, what earlier days
 * left (or took), and what was spent today, adding up to what is left today.
 */
export const explainToday = (
  /** The reading from monthSummary.spendableToday. */
  today: any,
  month: {
    income: any[];
    expenses: any[];
    /** The monthly saving kept back. */
    setAside: number;
    /** Earlier months overspent (0, or below zero). */
    behind: number;
  }
) => {
  if (!today) return null;
  const basis = today.basis;
  const spentToday = toCents(today.spentToday || 0);
  const isBill = (tx: any) => !!tx.recurringTransactionId || isOccurrence(tx);
  const lines: HowLine[] = [];
  const add = (key: string, amount: number, always = false) => {
    const value = toCents(amount);
    if (always || value !== 0) lines.push({ key, amount: value });
  };

  let kind: "hand" | "month";
  if (basis?.kind === "hand") {
    kind = "hand";
    add("how.received", basis.received, true);
    add("how.carried", basis.carried);
    add("how.balance", basis.correction);
    add("how.spent", -(basis.paidBefore + spentToday), true);
    add("how.bills_before", -basis.dueFirst);
    add("how.saving", -basis.saving);
  } else {
    kind = "month";
    const income = month.income.filter((tx) => !isCorrection(tx));
    const expenses = month.expenses.filter((tx) => !isCorrection(tx));
    add("how.money_in", sum(income), true);
    add("how.balance", correctionOf(month.income, month.expenses));
    add("how.bills", -sum(expenses.filter(isBill)));
    add("how.spent", -sum(expenses.filter((tx) => !isBill(tx))), true);
    add("how.saving", -month.setAside);
    add("how.behind", month.behind);
  }
  const total = toCents(lines.reduce((value, line) => value + line.amount, 0));

  const perDay = toCents(today.perDay || 0);
  const share = toCents(today.share ?? perDay);
  return {
    have: { kind, lines, total, days: Number(basis?.days) || 0 },
    today: {
      share,
      fromEarlier: toCents(perDay - share),
      spent: spentToday,
      left: toCents(perDay - spentToday),
    },
  };
};
