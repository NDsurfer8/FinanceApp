import { useMemo } from "react";
import { useData } from "../contexts/DataContext";
import { occurrencesForMonth } from "../services/recurring";

const byNewest = (a: any, b: any) => (b.date || 0) - (a.date || 0);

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

  return {
    income,
    expenses,
    totalIncome: sum(income),
    totalExpenses: sum(expenses),
  };
};

/** Everything the Budget and Expenses tabs need for one month. */
export const useMonthData = (month: Date) => {
  const { transactions, recurringTransactions } = useData();
  const year = month.getFullYear();
  const monthIndex = month.getMonth();

  return useMemo(
    () => summarizeMonth(transactions, recurringTransactions, year, monthIndex),
    [transactions, recurringTransactions, year, monthIndex]
  );
};
