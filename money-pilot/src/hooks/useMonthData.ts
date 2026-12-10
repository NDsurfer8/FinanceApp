import { useMemo } from "react";
import { useData } from "../contexts/DataContext";

export { summarizeMonth, toCents } from "../services/monthSummary";
import { summarizeMonth } from "../services/monthSummary";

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
