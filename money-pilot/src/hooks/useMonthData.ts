import { useMemo } from "react";
import { useData } from "../contexts/DataContext";

export { summarizeMonth, toCents } from "../services/monthSummary";
import { monthDataOf } from "../services/widgetFigures";

/**
 * Everything the Budget and Expenses tabs need for one month. With `now`,
 * read as Today reads it (overdue income in no total, round 4 decision 2):
 * the widget and Quick add's "left today" pass it; the Spent list does not.
 */
export const useMonthData = (month: Date, now?: Date) => {
  const { transactions, recurringTransactions } = useData();
  const nowTime = now?.getTime();
  return useMemo(
    () => monthDataOf(transactions, recurringTransactions, month, nowTime === undefined ? undefined : new Date(nowTime)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transactions, recurringTransactions, month.getFullYear(), month.getMonth(), nowTime]
  );
};
