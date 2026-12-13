// "How is this worked out?": today's number, taken apart into a few lines
// that add up exactly, from the same figures the Today screen shows. No
// React here, so the sums can be tested on their own.
import { balanceByEntries, billsStillDue, correctionOf, isCorrection, toCents } from "./monthSummary";
import { isExpectedIncome, isOccurrence } from "./recurring";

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
    /** When it is read: pay not in by then is "still to come". */
    now?: Date;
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

  const now = month.now ?? new Date();
  // Once a bank balance has been given, the money is shown from it: what is
  // in the bank now (pay received and everything paid or spent are inside
  // it), then what is still to come in and go out. Shown as income, bills
  // and the difference the balance made, a balance of 500 read as "+542".
  const balanceGiven = [...month.income, ...month.expenses].some(isCorrection);

  let kind: "hand" | "month";
  if (basis?.kind === "hand" && balanceGiven) {
    kind = "hand";
    add(
      "how.in_bank",
      basis.received + basis.carried + basis.correction - (basis.paidBefore + spentToday),
      true
    );
    add("how.bills_before", -basis.dueFirst);
    add("how.saving", -basis.saving);
  } else if (basis?.kind === "hand") {
    kind = "hand";
    add("how.received", basis.received, true);
    add("how.carried", basis.carried);
    add("how.balance", basis.correction);
    add("how.spent", -(basis.paidBefore + spentToday), true);
    add("how.bills_before", -basis.dueFirst);
    add("how.saving", -basis.saving);
  } else if (balanceGiven) {
    kind = "month";
    // The bank now, pay still to come, and what is still to go out: the
    // same total as the lines below would give (see balanceByEntries).
    add("how.in_bank", balanceByEntries(month.income, month.expenses, now), true);
    add("how.to_come", sum(month.income.filter((tx) => !isCorrection(tx) && isExpectedIncome(tx, now))));
    add("how.bills_left", -billsStillDue(month.expenses, now));
    add("how.saving", -month.setAside);
    add("how.behind", month.behind);
  } else {
    kind = "month";
    const income = month.income.filter((tx) => !isCorrection(tx));
    const expenses = month.expenses.filter((tx) => !isCorrection(tx));
    // The month's plan counts pay still to come: shown on its own line, so
    // it is clear it is part of the sum.
    const toCome = income.filter((tx) => isExpectedIncome(tx, now));
    add("how.received", sum(income.filter((tx) => !toCome.includes(tx))), true);
    add("how.to_come", sum(toCome));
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
