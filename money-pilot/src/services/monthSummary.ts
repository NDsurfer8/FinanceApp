// The one place a month's money is added up. Screens and notifications both
// use this, so they can never disagree. No React here: it must be usable
// from background services.
import { occurrencesForMonth } from "./recurring";

/** Rounds a money amount to whole cents. */
export const toCents = (value: number) => Math.round(value * 100) / 100;

// Newest day first; entries of the same day in the order they were made.
const byNewest = (a: any, b: any) =>
  (b.date || 0) - (a.date || 0) || (b.createdAt || 0) - (a.createdAt || 0);

/**
 * One month's income and expenses: what was entered, plus the repeating
 * bills and income that apply to that month.
 */
export const summarizeMonth = (
  transactions: any[],
  recurringTransactions: any[],
  year: number,
  monthIndex: number
) => {
  const entered = transactions.filter((tx) => {
    const date = new Date(tx.date);
    return date.getMonth() === monthIndex && date.getFullYear() === year;
  });
  const repeating = occurrencesForMonth(
    recurringTransactions,
    entered,
    year,
    monthIndex
  );

  const all = [...entered, ...repeating];
  const income = all.filter((tx) => tx.type === "income").sort(byNewest);
  const expenses = all.filter((tx) => tx.type === "expense").sort(byNewest);
  const sum = (items: any[]) =>
    items.reduce((total, tx) => total + (Number(tx.amount) || 0), 0);

  // Totals are rounded to cents so that adding decimals never leaves a
  // sliver such as -0.00000000001 that would read as "over".
  return {
    income,
    expenses,
    totalIncome: toCents(sum(income)),
    totalExpenses: toCents(sum(expenses)),
  };
};
